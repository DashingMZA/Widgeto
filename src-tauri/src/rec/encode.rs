//! Writing recordings to disk: MP4 and M4A through the encoders Windows has,
//! WAV by hand.

use std::fs::File;
use std::io::{BufWriter, Seek, SeekFrom, Write};
use std::path::Path;

use super::audio::{CHANNELS, RATE};

/* --------------------------------------------------------------------- wav */

pub struct Wav {
    out: BufWriter<File>,
    bytes: u64,
}

/// What a WAV can hold: its sizes are 32-bit.
const WAV_MAX: u64 = u32::MAX as u64 - 64;

fn wav_header(bytes: u32) -> [u8; 44] {
    let block = (CHANNELS * 2) as u16;
    let mut h = [0u8; 44];
    let mut put = |at: usize, b: &[u8]| h[at..at + b.len()].copy_from_slice(b);
    put(0, b"RIFF");
    put(4, &(bytes + 36).to_le_bytes());
    put(8, b"WAVEfmt ");
    put(16, &16u32.to_le_bytes());
    put(20, &1u16.to_le_bytes());
    put(22, &(CHANNELS as u16).to_le_bytes());
    put(24, &(RATE as u32).to_le_bytes());
    put(28, &(RATE as u32 * block as u32).to_le_bytes());
    put(32, &block.to_le_bytes());
    put(34, &16u16.to_le_bytes());
    put(36, b"data");
    put(40, &bytes.to_le_bytes());
    h
}

impl Wav {
    pub fn create(path: &Path) -> std::io::Result<Self> {
        let mut out = BufWriter::new(File::create(path)?);
        out.write_all(&wav_header(0))?;
        Ok(Self { out, bytes: 0 })
    }

    pub fn write(&mut self, samples: &[i16]) -> std::io::Result<()> {
        if self.bytes + samples.len() as u64 * 2 > WAV_MAX {
            return Err(std::io::Error::other("full"));
        }
        for s in samples {
            self.out.write_all(&s.to_le_bytes())?;
        }
        self.bytes += samples.len() as u64 * 2;
        Ok(())
    }

    pub fn finish(mut self) -> std::io::Result<()> {
        self.out.seek(SeekFrom::Start(0))?;
        self.out.write_all(&wav_header(self.bytes as u32))?;
        self.out.flush()
    }
}

/* ------------------------------------------------------- media foundation */

#[cfg(windows)]
pub use native::*;

#[cfg(windows)]
mod native {
    use super::{Path, CHANNELS, RATE};
    use crate::rec::audio::ticks_in;

    use windows::core::{Result, HSTRING};
    use windows::Win32::Media::MediaFoundation::*;

    /// A picture's size and how it should be encoded.
    #[derive(Clone, Copy, Debug, PartialEq)]
    pub struct Video {
        pub w: u32,
        pub h: u32,
        pub fps: u32,
        /// bits per second
        pub rate: u32,
    }

    /// AAC at 192 kb/s, in bytes per second: the most the encoder offers.
    const AAC_BYTES: u32 = 24_000;

    /// Once per process; the matching shutdown is the process ending.
    pub fn start() -> Result<()> {
        use std::sync::OnceLock;
        static UP: OnceLock<Result<()>> = OnceLock::new();
        UP.get_or_init(|| unsafe { MFStartup(MF_VERSION, MFSTARTUP_LITE) }).clone()
    }

    fn pair(hi: u32, lo: u32) -> u64 {
        (hi as u64) << 32 | lo as u64
    }

    pub fn attributes() -> Result<IMFAttributes> {
        let mut a = None;
        unsafe { MFCreateAttributes(&mut a, 4)? };
        Ok(a.expect("attributes"))
    }

    /// How a screenful of video is described to the encoder and to whatever
    /// plays it back: BT.709, studio range.
    fn describe(t: &IMFMediaType, v: &Video) -> Result<()> {
        unsafe {
            t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
            t.SetUINT64(&MF_MT_FRAME_SIZE, pair(v.w, v.h))?;
            t.SetUINT64(&MF_MT_FRAME_RATE, pair(v.fps, 1))?;
            t.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pair(1, 1))?;
            t.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
            t.SetUINT32(&MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709.0 as u32)?;
            t.SetUINT32(&MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT709.0 as u32)?;
            t.SetUINT32(&MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_709.0 as u32)?;
            t.SetUINT32(&MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235.0 as u32)
        }
    }

    pub fn nv12(v: &Video) -> Result<IMFMediaType> {
        unsafe {
            let t = MFCreateMediaType()?;
            describe(&t, v)?;
            t.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_NV12)?;
            Ok(t)
        }
    }

    pub struct Writer {
        writer: IMFSinkWriter,
        video: Option<u32>,
        audio: Option<u32>,
    }

    // used from one thread at a time, in the multithreaded apartment
    unsafe impl Send for Writer {}

    impl Writer {
        /// `gpu` hands frames straight to a hardware encoder; `hardware` off
        /// falls back to the one that runs on the CPU.
        pub fn create(
            path: &Path,
            video: Option<&Video>,
            audio: bool,
            gpu: Option<&IMFDXGIDeviceManager>,
            hardware: bool,
        ) -> Result<Self> {
            start()?;
            unsafe {
                let attrs = attributes()?;
                attrs.SetGUID(&MF_TRANSCODE_CONTAINERTYPE, &MFTranscodeContainerType_MPEG4)?;
                attrs.SetUINT32(&MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, hardware as u32)?;
                if let Some(gpu) = gpu {
                    attrs.SetUnknown(&MF_SINK_WRITER_D3D_MANAGER, gpu)?;
                }
                let writer = MFCreateSinkWriterFromURL(&HSTRING::from(path.as_os_str()), None, &attrs)?;

                let video = match video {
                    Some(v) => {
                        let out = MFCreateMediaType()?;
                        describe(&out, v)?;
                        out.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_H264)?;
                        out.SetUINT32(&MF_MT_AVG_BITRATE, v.rate)?;
                        out.SetUINT32(&MF_MT_MPEG2_PROFILE, eAVEncH264VProfile_High.0 as u32)?;
                        // a point to seek to every two seconds
                        out.SetUINT32(&MF_MT_MAX_KEYFRAME_SPACING, v.fps * 2)?;
                        let stream = writer.AddStream(&out)?;
                        writer.SetInputMediaType(stream, &nv12(v)?, None)?;
                        Some(stream)
                    }
                    None => None,
                };
                let audio = if audio {
                    let out = MFCreateMediaType()?;
                    out.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
                    out.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_AAC)?;
                    out.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
                    out.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, RATE as u32)?;
                    out.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, CHANNELS as u32)?;
                    out.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, AAC_BYTES)?;
                    let stream = writer.AddStream(&out)?;

                    let block = CHANNELS as u32 * 2;
                    let pcm = MFCreateMediaType()?;
                    pcm.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
                    pcm.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM)?;
                    pcm.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
                    pcm.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, RATE as u32)?;
                    pcm.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, CHANNELS as u32)?;
                    pcm.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, block)?;
                    pcm.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, RATE as u32 * block)?;
                    writer.SetInputMediaType(stream, &pcm, None)?;
                    Some(stream)
                } else {
                    None
                };
                writer.BeginWriting()?;
                Ok(Self { writer, video, audio })
            }
        }

        pub fn frame(&self, sample: &IMFSample) -> Result<()> {
            match self.video {
                Some(stream) => unsafe { self.writer.WriteSample(stream, sample) },
                None => Ok(()),
            }
        }

        /// Sound starting at frame `from`.
        pub fn sound(&self, from: u64, samples: &[i16]) -> Result<()> {
            let Some(stream) = self.audio else { return Ok(()) };
            unsafe {
                let bytes = std::mem::size_of_val(samples) as u32;
                let buffer = MFCreateMemoryBuffer(bytes)?;
                let mut to = std::ptr::null_mut();
                buffer.Lock(&mut to, None, None)?;
                std::ptr::copy_nonoverlapping(samples.as_ptr() as *const u8, to, bytes as usize);
                buffer.Unlock()?;
                buffer.SetCurrentLength(bytes)?;
                let sample = MFCreateSample()?;
                sample.AddBuffer(&buffer)?;
                sample.SetSampleTime(ticks_in(from))?;
                sample.SetSampleDuration(ticks_in((samples.len() / CHANNELS) as u64))?;
                self.writer.WriteSample(stream, &sample)
            }
        }

        pub fn finish(self) -> Result<()> {
            unsafe { self.writer.Finalize() }
        }
    }

    /// What is in a finished file, for the tests.
    #[cfg(test)]
    pub struct Probe {
        pub secs: f64,
        pub video: Option<(u32, u32)>,
        pub audio: bool,
    }

    #[cfg(test)]
    pub fn probe(path: &Path) -> Result<Probe> {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        start()?;
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let reader = MFCreateSourceReaderFromURL(&HSTRING::from(path.as_os_str()), None)?;
            let all = MF_SOURCE_READER_MEDIASOURCE.0 as u32;
            let length = reader.GetPresentationAttribute(all, &MF_PD_DURATION)?;
            let ticks = u64::try_from(&length).unwrap_or(0);
            let mut out = Probe { secs: ticks as f64 / 1e7, video: None, audio: false };
            let mut i = 0;
            while let Ok(t) = reader.GetNativeMediaType(i, 0) {
                let major = t.GetGUID(&MF_MT_MAJOR_TYPE)?;
                if major == MFMediaType_Video {
                    let size = t.GetUINT64(&MF_MT_FRAME_SIZE)?;
                    out.video = Some(((size >> 32) as u32, size as u32));
                } else if major == MFMediaType_Audio {
                    out.audio = true;
                }
                i += 1;
            }
            Ok(out)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wav_header_says_what_follows() {
        let path = std::env::temp_dir().join(format!("widgeto-{}.wav", std::process::id()));
        let mut w = Wav::create(&path).unwrap();
        w.write(&[1, -1, 2, -2]).unwrap();
        w.finish().unwrap();
        let b = std::fs::read(&path).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(&b[0..4], b"RIFF");
        assert_eq!(u32::from_le_bytes(b[4..8].try_into().unwrap()) as usize, b.len() - 8);
        assert_eq!(u32::from_le_bytes(b[24..28].try_into().unwrap()), 48_000);
        assert_eq!(u32::from_le_bytes(b[40..44].try_into().unwrap()), 8);
        assert_eq!(&b[44..], [1, 0, 255, 255, 2, 0, 254, 255]);
    }
}
