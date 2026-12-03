//! Sound for recordings: the microphone, and whatever the PC is playing.
//!
//! Each source is read on its own thread and laid out on the recording's own
//! timeline by when it was heard, so the two stay together and a source that
//! goes quiet (a loopback sends nothing at all during silence) or drops out (a
//! microphone unplugged) is simply silent for that stretch.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use super::Clock;

/// Every source is asked for this, and Windows converts whatever it has.
pub const RATE: u64 = 48_000;
pub const CHANNELS: usize = 2;
/// Sound is written this far behind the moment, so a packet that comes late
/// still has its place.
pub const LATENCY: u64 = RATE * 15 / 100;
/// Packets within this of where the last one ended join it: their stamps
/// jitter, and closing every gap would click.
const SLACK: i64 = RATE as i64 / 20;

/* ------------------------------------------------------------------ lanes */

/// One source laid out on the timeline, in frames.
#[derive(Default)]
struct Lane {
    /// where the first kept frame sits
    start: u64,
    /// interleaved
    samples: VecDeque<f32>,
}

impl Lane {
    fn end(&self) -> u64 {
        self.start + (self.samples.len() / CHANNELS) as u64
    }

    /// A packet heard at frame `at`.
    fn push(&mut self, at: i64, packet: &[f32]) {
        let gap = at - self.end() as i64;
        let mut packet = packet;
        if gap > SLACK {
            self.samples.extend(std::iter::repeat_n(0.0, gap as usize * CHANNELS));
        } else if gap < -SLACK {
            // already written past there
            let skip = ((-gap) as usize * CHANNELS).min(packet.len());
            packet = &packet[skip..];
        }
        self.samples.extend(packet);
    }

    /// Add frames `from..from + out.len() / CHANNELS` to `out` and let go of
    /// everything before their end.
    fn take(&mut self, from: u64, out: &mut [f32]) {
        let frames = (out.len() / CHANNELS) as u64;
        while self.start < from && !self.samples.is_empty() {
            let drop = ((from - self.start) as usize).min(self.samples.len() / CHANNELS);
            self.samples.drain(..drop * CHANNELS);
            self.start += drop as u64;
        }
        if self.samples.is_empty() {
            self.start = self.start.max(from + frames);
            return;
        }
        let lead = (self.start - from) as usize * CHANNELS;
        if lead >= out.len() {
            return;
        }
        let n = self.samples.len().min(out.len() - lead);
        for (to, s) in out[lead..lead + n].iter_mut().zip(self.samples.drain(..n)) {
            *to += s;
        }
        self.start += (n / CHANNELS) as u64;
        if self.samples.is_empty() {
            self.start = self.start.max(from + frames);
        }
    }
}

/// Louder than full scale is bent back into it rather than cut off.
fn limit(x: f32) -> f32 {
    const KNEE: f32 = 0.8;
    let a = x.abs();
    if a <= KNEE {
        x
    } else {
        x.signum() * (KNEE + (1.0 - KNEE) * ((a - KNEE) / (1.0 - KNEE)).tanh())
    }
}

/* ------------------------------------------------------------------ sources */

#[derive(Clone, Copy, PartialEq)]
pub enum From {
    Mic,
    System,
}

/// What a source shares with its thread.
struct Shared {
    lane: Mutex<Lane>,
    /// the loudest sample since it was last asked, as f32 bits
    peak: AtomicU32,
    stop: AtomicBool,
}

pub struct Source {
    shared: Arc<Shared>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl Source {
    /// Start listening. Fails only when there is nothing to listen to at all;
    /// later trouble is waited out in silence.
    pub fn open(from: From, device: Option<String>, clock: Arc<Clock>) -> Result<Self, ()> {
        let shared = Arc::new(Shared {
            lane: Mutex::new(Lane::default()),
            peak: AtomicU32::new(0),
            stop: AtomicBool::new(false),
        });
        let (ready, opened) = std::sync::mpsc::channel();
        let theirs = shared.clone();
        let thread = std::thread::Builder::new()
            .name("widgeto-sound".into())
            .spawn(move || native::listen(from, device, &clock, &theirs, ready))
            .map_err(|_| ())?;
        match opened.recv_timeout(std::time::Duration::from_secs(4)) {
            Ok(true) => Ok(Self { shared, thread: Some(thread) }),
            _ => {
                shared.stop.store(true, Ordering::SeqCst);
                Err(())
            }
        }
    }

    /// The loudest it has been since the last look, 0 – 1.
    pub fn peak(&self) -> f32 {
        f32::from_bits(self.shared.peak.swap(0, Ordering::Relaxed)).min(1.0)
    }
}

impl Drop for Source {
    fn drop(&mut self) {
        self.shared.stop.store(true, Ordering::SeqCst);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

/// The sources together, read off in order.
pub struct Mix {
    sources: Vec<Arc<Shared>>,
    /// the next frame to hand out
    at: u64,
}

impl Mix {
    pub fn new(sources: &[&Source]) -> Self {
        Self { sources: sources.iter().map(|s| s.shared.clone()).collect(), at: 0 }
    }

    /// Everything up to frame `to`, and the frame it starts at.
    pub fn pull(&mut self, to: u64) -> Option<(u64, Vec<i16>)> {
        let frames = to.checked_sub(self.at).filter(|&n| n > 0)? as usize;
        let mut sum = vec![0f32; frames * CHANNELS];
        for s in &self.sources {
            if let Ok(mut lane) = s.lane.lock() {
                lane.take(self.at, &mut sum);
            }
        }
        let from = self.at;
        self.at = to;
        Some((from, sum.into_iter().map(|x| (limit(x) * i16::MAX as f32) as i16).collect()))
    }
}

/// 100 ns units to frames.
pub fn frames_in(ticks: i64) -> u64 {
    (ticks.max(0) as u64 * RATE) / 10_000_000
}

/// Frames to 100 ns units.
pub fn ticks_in(frames: u64) -> i64 {
    (frames * 10_000_000 / RATE) as i64
}

/* ------------------------------------------------------------------ windows */

#[cfg(windows)]
mod native {
    use super::{Clock, From, Ordering, Shared, CHANNELS, RATE};
    use crate::audio::native::id_of;
    use std::sync::mpsc::Sender;
    use std::time::{Duration, Instant};

    use windows::core::HSTRING;
    use windows::Win32::Media::Audio::{
        eCapture, eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, AUDCLNT_STREAMFLAGS_LOOPBACK,
        AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, WAVEFORMATEX,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};

    /// IEEE float samples.
    const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;
    /// Half a second of room, in 100 ns units: plenty for a busy moment.
    const BUFFER: i64 = 5_000_000;
    const POLL: Duration = Duration::from_millis(10);
    /// How often a change of default device, or a lost one, is looked into.
    const RECHECK: Duration = Duration::from_secs(1);

    struct Open {
        client: IAudioClient,
        capture: IAudioCaptureClient,
        id: String,
    }

    impl Drop for Open {
        fn drop(&mut self) {
            let _ = unsafe { self.client.Stop() };
        }
    }

    fn find(from: From, wanted: Option<&str>) -> windows::core::Result<IMMDevice> {
        unsafe {
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            if let Some(id) = wanted {
                if let Ok(d) = devices.GetDevice(&HSTRING::from(id)) {
                    return Ok(d);
                }
            }
            devices.GetDefaultAudioEndpoint(if from == From::Mic { eCapture } else { eRender }, eConsole)
        }
    }

    fn open(from: From, wanted: Option<&str>) -> windows::core::Result<Open> {
        unsafe {
            let device = find(from, wanted)?;
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
            let block = (CHANNELS * size_of::<f32>()) as u16;
            let format = WAVEFORMATEX {
                wFormatTag: WAVE_FORMAT_IEEE_FLOAT,
                nChannels: CHANNELS as u16,
                nSamplesPerSec: RATE as u32,
                nAvgBytesPerSec: RATE as u32 * block as u32,
                nBlockAlign: block,
                wBitsPerSample: 32,
                cbSize: 0,
            };
            let mut flags = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
            if from == From::System {
                flags |= AUDCLNT_STREAMFLAGS_LOOPBACK;
            }
            client.Initialize(AUDCLNT_SHAREMODE_SHARED, flags, BUFFER, 0, &format, None)?;
            let capture: IAudioCaptureClient = client.GetService()?;
            client.Start()?;
            Ok(Open { id: id_of(&device), client, capture })
        }
    }

    /// Reads whatever has arrived.
    fn drain(o: &Open, clock: &Clock, shared: &Shared) -> windows::core::Result<()> {
        unsafe {
            while o.capture.GetNextPacketSize()? > 0 {
                let mut data = std::ptr::null_mut();
                let (mut frames, mut flags, mut heard) = (0u32, 0u32, 0u64);
                o.capture.GetBuffer(&mut data, &mut frames, &mut flags, None, Some(&mut heard))?;
                let n = frames as usize * CHANNELS;
                let silent = flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0;
                let quiet;
                let packet: &[f32] = if silent || data.is_null() {
                    quiet = vec![0f32; n];
                    &quiet
                } else {
                    std::slice::from_raw_parts(data as *const f32, n)
                };
                let peak = packet.iter().fold(0f32, |m, s| m.max(s.abs()));
                if peak > f32::from_bits(shared.peak.load(Ordering::Relaxed)) {
                    shared.peak.store(peak.to_bits(), Ordering::Relaxed);
                }
                // nothing is kept while paused
                if let Some(t) = clock.at(heard as i64) {
                    if let Ok(mut lane) = shared.lane.lock() {
                        lane.push(t * RATE as i64 / 10_000_000, packet);
                    }
                }
                o.capture.ReleaseBuffer(frames)?;
            }
            Ok(())
        }
    }

    pub fn listen(from: From, wanted: Option<String>, clock: &Clock, shared: &Shared, ready: Sender<bool>) {
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let mut now = open(from, wanted.as_deref()).ok();
        let _ = ready.send(now.is_some());
        if now.is_none() {
            return;
        }
        let mut checked = Instant::now();
        while !shared.stop.load(Ordering::SeqCst) {
            std::thread::sleep(POLL);
            if let Some(o) = &now {
                if drain(o, clock, shared).is_err() {
                    now = None;
                }
            }
            if checked.elapsed() < RECHECK {
                continue;
            }
            checked = Instant::now();
            // unplugged, or Windows moved on to another device
            let moved = match &now {
                None => true,
                Some(o) => find(from, wanted.as_deref()).is_ok_and(|d| id_of(&d) != o.id),
            };
            if moved {
                if let Ok(o) = open(from, wanted.as_deref()) {
                    now = Some(o);
                }
            }
        }
    }
}

#[cfg(not(windows))]
mod native {
    use super::{Clock, From, Shared};

    pub fn listen(_f: From, _d: Option<String>, _c: &Clock, _s: &Shared, ready: std::sync::mpsc::Sender<bool>) {
        let _ = ready.send(false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(frames: usize, v: f32) -> Vec<f32> {
        vec![v; frames * CHANNELS]
    }

    #[test]
    fn jitter_joins_and_real_gaps_are_silent() {
        let mut lane = Lane::default();
        lane.push(0, &tone(480, 0.5));
        // 2 ms late: the same stream
        lane.push(576, &tone(480, 0.5));
        assert_eq!(lane.end(), 960);
        // a tenth of a second of nothing
        lane.push(960 + 4800, &tone(480, 0.25));
        assert_eq!(lane.end(), 960 + 4800 + 480);
        let mut out = vec![0.0; lane.end() as usize * CHANNELS];
        lane.take(0, &mut out);
        assert_eq!(out[0], 0.5);
        assert_eq!(out[1000 * CHANNELS], 0.0);
        assert_eq!(out[(960 + 4800) * CHANNELS], 0.25);
    }

    #[test]
    fn two_sources_start_at_different_times_and_stay_in_place() {
        let mut a = Lane::default();
        let mut b = Lane::default();
        a.push(0, &tone(9600, 0.2));
        b.push(4800, &tone(4800, 0.3));
        let mut out = vec![0.0; 4800 * CHANNELS];
        a.take(0, &mut out);
        b.take(0, &mut out);
        assert!(out.iter().all(|&x| x == 0.2));
        let mut out = vec![0.0; 4800 * CHANNELS];
        a.take(4800, &mut out);
        b.take(4800, &mut out);
        assert!(out.iter().all(|&x| (x - 0.5).abs() < 1e-6));
    }

    #[test]
    fn what_comes_after_its_place_was_written_is_dropped() {
        let mut lane = Lane::default();
        let mut out = vec![0.0; 9600 * CHANNELS];
        lane.take(0, &mut out);
        assert_eq!(lane.end(), 9600);
        lane.push(0, &tone(9600, 1.0));
        assert_eq!(lane.end(), 9600);
        lane.push(9600, &tone(100, 1.0));
        assert_eq!(lane.end(), 9700);
    }

    #[test]
    fn an_empty_stretch_is_silence_of_the_right_length() {
        let shared = Arc::new(Shared {
            lane: Mutex::new(Lane::default()),
            peak: AtomicU32::new(0),
            stop: AtomicBool::new(false),
        });
        let mut mix = Mix { sources: vec![shared], at: 0 };
        let (from, out) = mix.pull(480).unwrap();
        assert_eq!((from, out.len()), (0, 480 * CHANNELS));
        assert!(out.iter().all(|&s| s == 0));
        assert!(mix.pull(480).is_none());
    }

    #[test]
    fn loud_mixes_bend_instead_of_clipping() {
        assert_eq!(limit(0.5), 0.5);
        assert!(limit(1.2) < 1.0 && limit(1.2) > limit(1.0));
        assert!(limit(-9.0) >= -1.0);
    }

    #[test]
    fn frames_and_ticks_agree() {
        assert_eq!(frames_in(10_000_000), RATE);
        assert_eq!(ticks_in(RATE / 2), 5_000_000);
    }
}
