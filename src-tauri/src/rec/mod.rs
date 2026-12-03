//! Recording the screen or the microphone.
//!
//! One recording at a time, on a thread of its own, from the moment it is
//! asked for until its file is finished. The state lives here rather than in a
//! page, so reloading or hiding the island loses nothing.

pub mod audio;
pub mod encode;
pub mod screen;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::library::{self, Kind};
use crate::screen::{Ask, Mode, Picked, Unseen};
use audio::{From, Mix, Source, LATENCY};
use screen::{Quality, Target};

/* ------------------------------------------------------------------- clock */

/// The recording's own time: runs while recording, stands still while paused.
/// Ticks are 100 ns, on the clock both sound and screen stamps use.
pub struct Clock(Mutex<Hands>);

#[derive(Default)]
struct Hands {
    started: Option<i64>,
    /// time spent paused so far
    lost: i64,
    paused: Option<i64>,
}

impl Clock {
    fn new() -> Self {
        Self(Mutex::new(Hands::default()))
    }

    fn hands(&self) -> std::sync::MutexGuard<'_, Hands> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn start(&self, now: i64) {
        self.hands().started = Some(now);
    }

    fn pause(&self, now: i64) {
        self.hands().paused.get_or_insert(now);
    }

    fn resume(&self, now: i64) {
        let mut h = self.hands();
        if let Some(since) = h.paused.take() {
            h.lost += now - since;
        }
    }

    /// Where in the recording something at `tick` belongs; None when it is
    /// not part of it.
    pub fn at(&self, tick: i64) -> Option<i64> {
        let h = self.hands();
        let started = h.started?;
        match h.paused {
            Some(p) if tick >= p => None,
            _ => Some(tick - started - h.lost),
        }
    }

    /// How long it is so far.
    fn elapsed(&self, now: i64) -> i64 {
        let h = self.hands();
        let Some(started) = h.started else { return 0 };
        (h.paused.unwrap_or(now) - started - h.lost).max(0)
    }
}

/// Now, in 100 ns ticks of the performance counter.
#[cfg(windows)]
fn now() -> i64 {
    use windows::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};
    let (mut count, mut freq) = (0i64, 1i64);
    unsafe {
        let _ = QueryPerformanceCounter(&mut count);
        let _ = QueryPerformanceFrequency(&mut freq);
    }
    (count as i128 * 10_000_000 / freq.max(1) as i128) as i64
}

#[cfg(not(windows))]
fn now() -> i64 {
    0
}

/* ------------------------------------------------------------------- state */

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum What {
    Screen,
    Voice,
}

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
enum State {
    Idle,
    Countdown,
    Recording,
    Paused,
    Saving,
}

/// What pages are told, whenever it changes.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    what: Option<What>,
    state: State,
    /// seconds until it starts
    left: u32,
    /// how long it is so far; pages count on from here
    elapsed_ms: u64,
    mic: bool,
    system: bool,
}

/// What a running recording shares with the rest of the app.
struct Session {
    what: What,
    clock: Arc<Clock>,
    state: Mutex<(State, u32)>,
    stop: AtomicBool,
    mic: Mutex<Option<Source>>,
    system: Mutex<Option<Source>>,
    has_mic: bool,
    has_system: bool,
    done: (Mutex<bool>, Condvar),
}

static CURRENT: Mutex<Option<Arc<Session>>> = Mutex::new(None);

fn current() -> Option<Arc<Session>> {
    CURRENT.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

impl Session {
    fn get(&self) -> (State, u32) {
        *self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn set(&self, app: &AppHandle, state: State, left: u32) {
        *self.state.lock().unwrap_or_else(|e| e.into_inner()) = (state, left);
        announce(app);
    }

    fn stopping(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }
}

fn status() -> Status {
    match current() {
        Some(s) => {
            let (state, left) = s.get();
            Status {
                what: Some(s.what),
                state,
                left,
                elapsed_ms: (s.clock.elapsed(now()) / 10_000) as u64,
                mic: s.has_mic,
                system: s.has_system,
            }
        }
        None => Status { what: None, state: State::Idle, left: 0, elapsed_ms: 0, mic: false, system: false },
    }
}

fn announce(app: &AppHandle) {
    let s = status();
    crate::tray_recording(app, s.what.is_some());
    let _ = app.emit("rec:state", s);
}

/// Whether the microphone is in use by us, which is no news to the user.
pub fn using_mic() -> bool {
    current().is_some_and(|s| s.has_mic)
}

/* ---------------------------------------------------------------- commands */

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Where {
    /// drag an area, or click a window
    Area,
    /// the monitor the pointer is on
    Screen,
}

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    M4a,
    Wav,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RecRequest {
    what: What,
    place: Where,
    fps: u32,
    quality: Quality,
    cursor: bool,
    /// record the microphone
    mic: bool,
    /// which one; None for the default
    mic_id: Option<String>,
    /// record what the PC is playing
    system: bool,
    format: Format,
    countdown: u32,
    hide_island: bool,
    folder: Option<String>,
    hint: String,
    rtl: bool,
}

/// Start one. False when the user backs out of choosing what to record.
#[tauri::command]
pub async fn rec_start(app: AppHandle, req: RecRequest) -> Result<bool, String> {
    if cfg!(not(windows)) {
        return Err("failed".into());
    }
    tauri::async_runtime::spawn_blocking(move || start(app, req))
        .await
        .map_err(|e| e.to_string())?
}

fn start(app: AppHandle, mut req: RecRequest) -> Result<bool, String> {
    req.fps = req.fps.clamp(10, 60);
    if req.what == What::Voice && !req.mic && !req.system {
        return Err("no-mic".into());
    }
    let kind = if req.what == What::Screen { Kind::Video } else { Kind::Voice };
    let folder = library::folder(&app, kind, req.folder.as_deref())?;
    if current().is_some() {
        return Err("busy".into());
    }
    let target = match req.what {
        What::Voice => None,
        What::Screen => match choose(&app, &req)? {
            Some(t) => Some(t),
            None => return Ok(false),
        },
    };

    let session = Arc::new(Session {
        what: req.what,
        clock: Arc::new(Clock::new()),
        state: Mutex::new((State::Countdown, req.countdown)),
        stop: AtomicBool::new(false),
        mic: Mutex::new(None),
        system: Mutex::new(None),
        has_mic: req.mic,
        has_system: req.system,
        done: (Mutex::new(false), Condvar::new()),
    });
    {
        let mut slot = CURRENT.lock().unwrap_or_else(|e| e.into_inner());
        // another may have been started while this one was being chosen
        if slot.is_some() {
            return Err("busy".into());
        }
        *slot = Some(session.clone());
    }
    let ours = session.clone();
    let spawned = std::thread::Builder::new().name("widgeto-recording".into()).spawn(move || {
        let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            run(&app, &session, &req, target, folder)
        }))
        .unwrap_or_else(|_| Err("failed".into()));
        drop(session.mic.lock().map(|mut m| m.take()));
        drop(session.system.lock().map(|mut m| m.take()));
        *CURRENT.lock().unwrap_or_else(|e| e.into_inner()) = None;
        announce(&app);
        match outcome {
            Ok(Some(saved)) => {
                let _ = app.emit("rec:saved", saved);
            }
            Ok(None) => {}
            Err(why) => {
                let _ = app.emit("rec:failed", why);
            }
        }
        *session.done.0.lock().unwrap_or_else(|e| e.into_inner()) = true;
        session.done.1.notify_all();
    });
    if spawned.is_err() {
        *CURRENT.lock().unwrap_or_else(|e| e.into_inner()) = None;
        drop(ours);
        return Err("failed".into());
    }
    Ok(true)
}

/// What to film.
fn choose(app: &AppHandle, req: &RecRequest) -> Result<Option<Target>, String> {
    let monitors = crate::screen::monitors();
    let place = match req.place {
        Where::Screen => crate::screen::monitor_under_pointer(),
        Where::Area => {
            let Some(_guard) = crate::screen::begin() else { return Ok(None) };
            let _unseen = crate::screen::unseen(app, req.hide_island);
            let ask = Ask {
                mode: Mode::Area,
                hint: req.hint.clone(),
                rtl: req.rtl,
                skip: crate::screen::island(app),
            };
            match crate::screen::pick(&ask)? {
                Some(Picked::Place(p, _)) => Some(p),
                _ => return Ok(None),
            }
        }
    };
    place
        .and_then(|p| screen::target_of(p, &monitors))
        .map(Some)
        .ok_or_else(|| "failed".into())
}

#[tauri::command]
pub fn rec_stop() {
    if let Some(s) = current() {
        s.stop.store(true, Ordering::SeqCst);
    }
}

/// Pause it, or go on; None flips.
#[tauri::command]
pub fn rec_pause(app: AppHandle, on: Option<bool>) {
    let Some(s) = current() else { return };
    let (state, _) = s.get();
    let on = on.unwrap_or(state == State::Recording);
    match (state, on) {
        (State::Recording, true) => {
            s.clock.pause(now());
            s.set(&app, State::Paused, 0);
        }
        (State::Paused, false) => {
            s.clock.resume(now());
            s.set(&app, State::Recording, 0);
        }
        _ => {}
    }
}

#[tauri::command]
pub fn rec_status() -> Status {
    status()
}

#[derive(Serialize)]
pub struct Levels {
    mic: f32,
    system: f32,
}

/// How loud each source has been since the last call, 0 – 1.
#[tauri::command]
pub fn rec_levels() -> Levels {
    let peak = |s: &Mutex<Option<Source>>| s.lock().ok().and_then(|s| s.as_ref().map(Source::peak)).unwrap_or(0.0);
    match current() {
        Some(s) => Levels { mic: peak(&s.mic), system: peak(&s.system) },
        None => Levels { mic: 0.0, system: 0.0 },
    }
}

/// Stop and wait for the file to be finished, for when the app is about to
/// go away. Gives up after a while rather than never letting it.
pub fn finish() {
    let Some(s) = current() else { return };
    s.stop.store(true, Ordering::SeqCst);
    let done = s.done.0.lock().unwrap_or_else(|e| e.into_inner());
    let _ = s.done.1.wait_timeout_while(done, Duration::from_secs(10), |d| !*d);
}

#[tauri::command]
pub async fn rec_finish() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(finish).await.map_err(|e| e.to_string())
}

/* --------------------------------------------------------------- recording */

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Saved {
    #[serde(flatten)]
    item: library::Shown,
    /// why it ended when the user did not end it: "gone" (the window closed)
    /// or "failed" (the disk filled up, the graphics driver restarted)
    cut: Option<String>,
}

/// Counts down, records, saves. None when it was called off.
fn run(
    app: &AppHandle,
    s: &Arc<Session>,
    req: &RecRequest,
    target: Option<Target>,
    folder: PathBuf,
) -> Result<Option<Saved>, String> {
    let clock = s.clock.clone();
    for left in (1..=req.countdown.min(10)).rev() {
        s.set(app, State::Countdown, left);
        let until = Instant::now() + Duration::from_secs(1);
        while Instant::now() < until {
            if s.stopping() {
                return Ok(None);
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    let _unseen: Unseen = crate::screen::unseen(app, req.hide_island && req.what == What::Screen);

    // a missing microphone stops a voice recording; a screen recording is
    // still worth having without its sound
    if req.mic {
        match Source::open(From::Mic, req.mic_id.clone(), clock.clone()) {
            Ok(src) => *s.mic.lock().unwrap_or_else(|e| e.into_inner()) = Some(src),
            Err(()) if req.what == What::Voice && !req.system => return Err("no-mic".into()),
            Err(()) => {}
        }
    }
    if req.system {
        if let Ok(src) = Source::open(From::System, None, clock.clone()) {
            *s.system.lock().unwrap_or_else(|e| e.into_inner()) = Some(src);
        }
    }
    let mix = {
        let mic = s.mic.lock().unwrap_or_else(|e| e.into_inner());
        let system = s.system.lock().unwrap_or_else(|e| e.into_inner());
        let all: Vec<&Source> = [mic.as_ref(), system.as_ref()].into_iter().flatten().collect();
        (!all.is_empty()).then(|| Mix::new(&all))
    };

    match (req.what, target) {
        (What::Voice, _) => {
            let mix = mix.ok_or("no-mic")?;
            voice(app, s, req, mix, folder).map(Some)
        }
        (What::Screen, Some(target)) => film(app, s, req, target, mix, folder).map(Some),
        _ => Err("failed".into()),
    }
}

/// How long to let the last packets arrive before the end is written.
const TAIL: Duration = Duration::from_millis(160);

fn seconds(frames: u64) -> f64 {
    frames as f64 / audio::RATE as f64
}

#[cfg(windows)]
enum Out {
    Wav(encode::Wav),
    M4a(encode::Writer),
}

#[cfg(windows)]
fn voice(app: &AppHandle, s: &Session, req: &RecRequest, mut mix: Mix, folder: PathBuf) -> Result<Saved, String> {
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };

    let ext = if req.format == Format::Wav { "wav" } else { "m4a" };
    let path = library::fresh(&folder, "Voice", ext);
    let mut out = match req.format {
        Format::Wav => encode::Wav::create(&path).map(Out::Wav).map_err(|_| "folder")?,
        Format::M4a => encode::Writer::create(&path, None, true, None, false).map(Out::M4a).map_err(|_| "folder")?,
    };
    let clock = s.clock.clone();
    clock.start(now());
    s.set(app, State::Recording, 0);

    let mut write = |out: &mut Out, to: u64| -> Result<(), ()> {
        let Some((from, samples)) = mix.pull(to) else { return Ok(()) };
        match out {
            Out::Wav(w) => w.write(&samples).map_err(drop),
            Out::M4a(w) => w.sound(from, &samples).map_err(drop),
        }
    };
    let mut cut = None;
    while !s.stopping() {
        std::thread::sleep(Duration::from_millis(50));
        let heard = audio::frames_in(clock.elapsed(now())).saturating_sub(LATENCY);
        if write(&mut out, heard).is_err() {
            cut = Some("failed".to_string());
            break;
        }
    }
    let end = audio::frames_in(clock.elapsed(now()));
    s.set(app, State::Saving, 0);
    if cut.is_none() {
        std::thread::sleep(TAIL);
        let _ = write(&mut out, end);
    }
    let closed = match out {
        Out::Wav(w) => w.finish().map_err(drop),
        Out::M4a(w) => w.finish().map_err(drop),
    };
    if closed.is_err() || end == 0 {
        let _ = std::fs::remove_file(&path);
        return Err("failed".into());
    }
    Ok(Saved { item: library::add(app, Kind::Voice, &path, (0, 0), seconds(end)), cut })
}

#[cfg(windows)]
fn film(
    app: &AppHandle,
    s: &Session,
    req: &RecRequest,
    target: Target,
    mix: Option<Mix>,
    folder: PathBuf,
) -> Result<Saved, String> {
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };

    let path = library::fresh(&folder, "Recording", "mp4");
    let clock = s.clock.clone();
    let outcome = roll(&path, &clock, req, &target, mix, &s.stop, || s.set(app, State::Recording, 0), || {
        s.set(app, State::Saving, 0)
    });
    match outcome {
        Ok(Rolled { size, secs, cut }) => {
            Ok(Saved { item: library::add(app, Kind::Video, &path, size, secs), cut: cut.map(str::to_string) })
        }
        Err(why) => {
            let _ = std::fs::remove_file(&path);
            Err(why.into())
        }
    }
}

#[cfg(windows)]
struct Rolled {
    size: (u32, u32),
    secs: f64,
    cut: Option<&'static str>,
}

/// Films `target` into `path` until `stop`.
#[cfg(windows)]
#[allow(clippy::too_many_arguments)]
fn roll(
    path: &std::path::Path,
    clock: &Clock,
    req: &RecRequest,
    target: &Target,
    mut mix: Option<Mix>,
    stop: &AtomicBool,
    rolling: impl FnOnce(),
    saving: impl FnOnce(),
) -> Result<Rolled, &'static str> {
    use encode::Writer;

    let mut camera = screen::Camera::open(target, req.fps, req.cursor).map_err(|_| "failed")?;
    let quality = req.quality;
    let mut frames = screen::Frames::new(&camera, req.fps, |w, h| screen::bit_rate(w, h, req.fps, quality))
        .map_err(|_| "failed")?;

    // the first picture usually comes within a frame or two; a window that
    // draws nothing would otherwise start the file with nothing in it
    let until = Instant::now() + Duration::from_secs(2);
    let first = loop {
        camera.look().map_err(|_| "failed")?;
        if let Some(f) = frames.frame(&camera, 0).map_err(|_| "failed")? {
            break f;
        }
        if Instant::now() > until || stop.load(Ordering::SeqCst) {
            return Err("failed");
        }
        std::thread::sleep(Duration::from_millis(5));
    };

    // The first frame is what shows whether an encoder really works, so it is
    // written before anything counts as recording.
    let open = |hardware: bool| -> windows::core::Result<Writer> {
        let w = Writer::create(path, Some(&frames.video), mix.is_some(), Some(&frames.manager), hardware)?;
        w.frame(&first)?;
        Ok(w)
    };
    let writer = open(true).or_else(|_| open(false)).map_err(|_| "failed")?;
    drop(first);

    clock.start(now());
    rolling();

    let step = Duration::from_secs_f64(1.0 / req.fps as f64);
    let mut due = Instant::now() + step;
    let mut last = 0i64;
    let mut cut = None;
    let mut sound = |to: u64| -> windows::core::Result<()> {
        match mix.as_mut().and_then(|m| m.pull(to)) {
            Some((from, samples)) => writer.sound(from, &samples),
            None => Ok(()),
        }
    };
    while !stop.load(Ordering::SeqCst) {
        let wait = due.saturating_duration_since(Instant::now());
        if !wait.is_zero() {
            std::thread::sleep(wait);
        }
        // after a hiccup, go on from now instead of rushing to catch up
        due = (due + step).max(Instant::now());

        if camera.gone.load(Ordering::SeqCst) {
            cut = Some("gone");
            break;
        }
        // paused: keep looking, so the picture is fresh on the way back
        let t = now();
        let done = camera.look().and_then(|()| {
            if let Some(t) = clock.at(t).filter(|&t| t > last) {
                if let Some(f) = frames.frame(&camera, t)? {
                    writer.frame(&f)?;
                    last = t;
                }
            }
            sound(audio::frames_in(clock.elapsed(now())).saturating_sub(LATENCY))
        });
        if done.is_err() {
            cut = Some("failed");
            break;
        }
    }
    let end = clock.elapsed(now());
    saving();
    if cut != Some("failed") {
        std::thread::sleep(TAIL);
        let _ = sound(audio::frames_in(end));
    }
    writer.finish().map_err(|_| "failed")?;
    Ok(Rolled { size: (frames.video.w, frames.video.h), secs: end as f64 / 1e7, cut })
}

#[cfg(not(windows))]
fn voice(_a: &AppHandle, _s: &Session, _r: &RecRequest, _m: Mix, _f: PathBuf) -> Result<Saved, String> {
    Err("failed".into())
}

#[cfg(not(windows))]
fn film(
    _a: &AppHandle,
    _s: &Session,
    _r: &RecRequest,
    _t: Target,
    _m: Option<Mix>,
    _f: PathBuf,
) -> Result<Saved, String> {
    Err("failed".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_clock_stands_still_while_paused() {
        let c = Clock::new();
        assert_eq!(c.at(50), None);
        c.start(100);
        assert_eq!(c.at(150), Some(50));
        c.pause(200);
        c.pause(250);
        assert_eq!(c.elapsed(900), 100);
        // heard just before the pause, delivered after it
        assert_eq!(c.at(190), Some(90));
        assert_eq!(c.at(300), None);
        c.resume(500);
        assert_eq!(c.at(510), Some(110));
        assert_eq!(c.elapsed(600), 200);
    }

    #[cfg(windows)]
    fn request(what: What) -> RecRequest {
        RecRequest {
            what,
            place: Where::Screen,
            fps: 60,
            quality: Quality::Medium,
            cursor: true,
            mic: true,
            mic_id: None,
            system: true,
            format: Format::M4a,
            countdown: 0,
            hide_island: false,
            folder: None,
            hint: String::new(),
            rtl: false,
        }
    }

    /// Films the real screen for two seconds and reads the file back.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn films_the_screen() {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let monitors = crate::screen::monitors();
        let whole = screen::target_of(monitors[0], &monitors).unwrap();
        let region = crate::screen::Place {
            rect: crate::screen::Rect { left: 100, top: 100, right: 741, bottom: 581 },
            kind: crate::screen::Kind::Region,
        };
        let part = screen::target_of(region, &monitors).unwrap();
        for (name, target, want) in [
            ("whole", whole, (monitors[0].rect.w() as u32, monitors[0].rect.h() as u32)),
            ("part", part, (640, 480)),
        ] {
            let path = std::env::temp_dir().join(format!("widgeto-{name}-{}.mp4", std::process::id()));
            let clock = Arc::new(Clock::new());
            let mic = Source::open(From::Mic, None, clock.clone()).ok();
            let system = Source::open(From::System, None, clock.clone()).ok();
            let all: Vec<&Source> = [mic.as_ref(), system.as_ref()].into_iter().flatten().collect();
            let mix = (!all.is_empty()).then(|| Mix::new(&all));
            let stop = Arc::new(AtomicBool::new(false));
            let flag = stop.clone();
            let timer = std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(2500));
                flag.store(true, Ordering::SeqCst);
            });
            let out = roll(&path, &clock, &request(What::Screen), &target, mix, &stop, || {}, || {});
            timer.join().unwrap();
            let out = out.unwrap_or_else(|e| panic!("{name}: {e}"));
            let p = encode::probe(&path).unwrap();
            println!(
                "{name}: {:?} {:.2}s audio {} {} KB (said {:.2}s)",
                p.video, p.secs, p.audio, std::fs::metadata(&path).unwrap().len() / 1024, out.secs
            );
            std::fs::remove_file(&path).unwrap();
            assert_eq!(p.video, Some(want));
            assert_eq!(p.audio, !all.is_empty());
            assert!((p.secs - out.secs).abs() < 0.3, "{} vs {}", p.secs, out.secs);
            assert!(out.cut.is_none());
        }
    }

    /// Listens for a second and reads both kinds of file back.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn records_sound() {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let clock = Arc::new(Clock::new());
        let mic = Source::open(From::Mic, None, clock.clone()).expect("a microphone");
        let system = Source::open(From::System, None, clock.clone()).expect("an output");
        let mut mix = Mix::new(&[&mic, &system]);
        clock.start(now());
        std::thread::sleep(Duration::from_millis(1300));
        let (from, samples) = mix.pull(audio::RATE).unwrap();
        println!("mic peak {:.4}, system peak {:.4}", mic.peak(), system.peak());
        assert_eq!((from, samples.len()), (0, audio::RATE as usize * audio::CHANNELS));

        let m4a = std::env::temp_dir().join(format!("widgeto-{}.m4a", std::process::id()));
        let w = encode::Writer::create(&m4a, None, true, None, false).unwrap();
        w.sound(0, &samples).unwrap();
        w.finish().unwrap();
        let p = encode::probe(&m4a).unwrap();
        std::fs::remove_file(&m4a).unwrap();
        println!("m4a {:.2}s", p.secs);
        assert!(p.audio && p.video.is_none() && (p.secs - 1.0).abs() < 0.2);
    }
}
