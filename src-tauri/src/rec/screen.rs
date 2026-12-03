//! The moving picture: what is on a monitor or in a window, cropped, scaled
//! and turned into video frames without ever leaving the graphics card.

use crate::screen::{Kind, Place, Rect};

/// How much the encoder is given to work with, in bits per pixel.
#[derive(serde::Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Quality {
    Low,
    Medium,
    High,
}

/// H.264 goes no wider or taller than this.
const LONGEST: u32 = 4096;
/// Hardware encoders refuse very small pictures.
const SMALLEST: (u32, u32) = (160, 128);

/// The size to encode at: the picture's own, made even, shrunk if it is too
/// big and padded if it is too small.
pub fn encoded_size(w: u32, h: u32) -> (u32, u32) {
    let longest = w.max(h).max(1);
    let (w, h) = if longest > LONGEST {
        let fit = |n: u32| (n as u64 * LONGEST as u64 / longest as u64) as u32;
        (fit(w), fit(h))
    } else {
        (w, h)
    };
    ((w & !1).max(SMALLEST.0), (h & !1).max(SMALLEST.1))
}

pub fn bit_rate(w: u32, h: u32, fps: u32, q: Quality) -> u32 {
    let bpp = match q {
        Quality::Low => 0.05,
        Quality::Medium => 0.1,
        Quality::High => 0.18,
    };
    ((w as f64 * h as f64 * fps as f64 * bpp) as u32).clamp(1_500_000, 60_000_000)
}

/// Where a picture of one size goes in a frame of another: as big as fits,
/// in the middle.
fn fitted(from: (u32, u32), to: (u32, u32)) -> Rect {
    let (fw, fh) = (from.0.max(1) as f64, from.1.max(1) as f64);
    let k = (to.0 as f64 / fw).min(to.1 as f64 / fh);
    // a few pixels lost to evenness are not worth a resample or a black edge
    let snug = |v: f64, max: u32| if max as f64 - v < 4.0 { max } else { v as u32 & !1 };
    let k = if k > 1.0 { 1.0 } else { k };
    let (w, h) = (snug(fw * k, to.0), snug(fh * k, to.1));
    let (left, top) = (((to.0 - w) / 2) as i32 & !1, ((to.1 - h) / 2) as i32 & !1);
    Rect { left, top, right: left + w as i32, bottom: top + h as i32 }
}

/// A region belongs to whichever monitor holds most of it: one capture sees
/// one monitor. Returns that monitor and the part of the region on it.
pub fn on_one_monitor(region: Rect, monitors: &[Place]) -> Option<(Place, Rect)> {
    monitors
        .iter()
        .map(|m| (*m, region.overlap(&m.rect)))
        .max_by_key(|(_, r)| r.w() as i64 * r.h() as i64)
        .filter(|(_, r)| r.w() > 0)
}

/// What to record, settled before it starts.
#[derive(Clone, Copy, Debug)]
pub struct Target {
    /// the monitor or window
    pub of: Kind,
    /// the part of it, relative to its corner; None for all of it
    pub crop: Option<Rect>,
}

pub fn target_of(place: Place, monitors: &[Place]) -> Option<Target> {
    match place.kind {
        Kind::Region => {
            let (m, r) = on_one_monitor(place.rect, monitors)?;
            let crop = Rect {
                left: r.left - m.rect.left,
                top: r.top - m.rect.top,
                right: r.right - m.rect.left,
                bottom: r.bottom - m.rect.top,
            };
            Some(Target { of: m.kind, crop: Some(crop) })
        }
        of => Some(Target { of, crop: None }),
    }
}

#[cfg(windows)]
pub use native::{Camera, Frames};

#[cfg(windows)]
mod native {
    use super::{encoded_size, fitted, Kind, Rect, Target};
    use crate::rec::encode::{attributes, nv12, Video};

    use std::collections::HashMap;
    use std::mem::ManuallyDrop;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    use windows::core::{factory, Interface, Result};
    use windows::Foundation::{TimeSpan, TypedEventHandler};
    use windows::Graphics::Capture::{
        Direct3D11CaptureFramePool, GraphicsCaptureAccess, GraphicsCaptureAccessKind, GraphicsCaptureItem,
        GraphicsCaptureSession,
    };
    use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
    use windows::Graphics::DirectX::DirectXPixelFormat;
    use windows::Graphics::SizeInt32;
    use windows::Win32::Foundation::{HMODULE, HWND, RECT};
    use windows::Win32::Graphics::Direct3D::{D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_UNKNOWN};
    use windows::Win32::Graphics::Direct3D11::*;
    use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_RATIONAL, DXGI_SAMPLE_DESC};
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIAdapter, IDXGIDevice, IDXGIFactory1};
    use windows::Win32::Graphics::Gdi::{MonitorFromWindow, HMONITOR, MONITOR_DEFAULTTONEAREST};
    use windows::Win32::Media::MediaFoundation::*;
    use windows::Win32::System::WinRT::Direct3D11::{
        CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess,
    };
    use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;

    /// The device on the graphics card that drives this monitor: anywhere else
    /// every frame would be copied across.
    fn device_for(monitor: HMONITOR) -> Result<ID3D11Device> {
        unsafe fn make(adapter: Option<&IDXGIAdapter>) -> Result<ID3D11Device> {
            let kind = if adapter.is_some() { D3D_DRIVER_TYPE_UNKNOWN } else { D3D_DRIVER_TYPE_HARDWARE };
            let mut device = None;
            D3D11CreateDevice(
                adapter,
                kind,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT,
                None,
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                None,
            )?;
            Ok(device.expect("device"))
        }
        unsafe {
            let dxgi: IDXGIFactory1 = CreateDXGIFactory1()?;
            let mut found = None;
            let mut i = 0;
            while let Ok(a) = dxgi.EnumAdapters(i) {
                let mut o = 0;
                while let Ok(out) = a.EnumOutputs(o) {
                    if out.GetDesc().is_ok_and(|d| d.Monitor == monitor) {
                        found = Some(a.clone());
                    }
                    o += 1;
                }
                i += 1;
            }
            let device = match &found {
                Some(a) => make(Some(a)).or_else(|_| make(None))?,
                None => make(None)?,
            };
            // Media Foundation uses it from threads of its own
            let _ = device.cast::<ID3D11Multithread>()?.SetMultithreadProtected(true);
            Ok(device)
        }
    }

    /// Follows a monitor or a window.
    pub struct Camera {
        pub device: ID3D11Device,
        context: ID3D11DeviceContext,
        winrt: IDirect3DDevice,
        pool: Direct3D11CaptureFramePool,
        session: GraphicsCaptureSession,
        item: GraphicsCaptureItem,
        size: SizeInt32,
        crop: Option<Rect>,
        /// our own copy of the newest picture, so it can be shown again when
        /// nothing on screen has changed
        latest: Option<(ID3D11Texture2D, u32, u32)>,
        /// the window was closed, or the monitor unplugged
        pub gone: Arc<AtomicBool>,
    }

    impl Camera {
        pub fn open(target: &Target, fps: u32, cursor: bool) -> Result<Self> {
            let interop = factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?;
            let (item, monitor): (GraphicsCaptureItem, HMONITOR) = unsafe {
                match target.of {
                    Kind::Window(h) => {
                        let h = HWND(h as *mut _);
                        (interop.CreateForWindow(h)?, MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST))
                    }
                    Kind::Screen(m) => {
                        let m = HMONITOR(m as *mut _);
                        (interop.CreateForMonitor(m)?, m)
                    }
                    Kind::Region => return Err(windows::Win32::Foundation::E_INVALIDARG.into()),
                }
            };
            let device = device_for(monitor)?;
            let context = unsafe { device.GetImmediateContext()? };
            let winrt: IDirect3DDevice =
                unsafe { CreateDirect3D11DeviceFromDXGIDevice(&device.cast::<IDXGIDevice>()?)? }.cast()?;
            let size = item.Size()?;
            let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(
                &winrt,
                DirectXPixelFormat::B8G8R8A8UIntNormalized,
                2,
                size,
            )?;
            let session = pool.CreateCaptureSession(&item)?;
            session.SetIsCursorCaptureEnabled(cursor)?;
            // Newer Windows only: no yellow frame around what is recorded, and
            // no more pictures than will be used.
            if let Ok(op) = GraphicsCaptureAccess::RequestAccessAsync(GraphicsCaptureAccessKind::Borderless) {
                let _ = pollster::block_on(op);
                let _ = session.SetIsBorderRequired(false);
            }
            let _ = session.SetMinUpdateInterval(TimeSpan { Duration: 10_000_000 / fps.max(1) as i64 - 10_000 });

            let gone = Arc::new(AtomicBool::new(false));
            let flag = gone.clone();
            item.Closed(&TypedEventHandler::new(move |_, _| {
                flag.store(true, Ordering::SeqCst);
                Ok(())
            }))?;
            session.StartCapture()?;
            Ok(Self { device, context, winrt, pool, session, item, size, crop: target.crop, latest: None, gone })
        }

        /// The size of what is being followed.
        pub fn picture(&self) -> (u32, u32) {
            match self.crop {
                Some(c) => (c.w() as u32, c.h() as u32),
                None => (self.size.Width.max(1) as u32, self.size.Height.max(1) as u32),
            }
        }

        /// Take the newest picture, if there is one.
        pub fn look(&mut self) -> Result<()> {
            let mut newest = None;
            while let Ok(frame) = self.pool.TryGetNextFrame() {
                newest = Some(frame);
            }
            let Some(frame) = newest else { return Ok(()) };
            let size = frame.ContentSize()?;
            let resized = size != self.size;
            if !resized {
                let access: IDirect3DDxgiInterfaceAccess = frame.Surface()?.cast()?;
                let from: ID3D11Texture2D = unsafe { access.GetInterface()? };
                self.keep(&from)?;
            }
            drop(frame);
            if resized && size.Width > 0 && size.Height > 0 {
                // a window changed size; its next picture comes at the new one
                self.size = size;
                self.pool.Recreate(&self.winrt, DirectXPixelFormat::B8G8R8A8UIntNormalized, 2, size)?;
            }
            Ok(())
        }

        fn keep(&mut self, from: &ID3D11Texture2D) -> Result<()> {
            let (w, h) = self.picture();
            if self.latest.as_ref().is_none_or(|(_, lw, lh)| (*lw, *lh) != (w, h)) {
                let desc = D3D11_TEXTURE2D_DESC {
                    Width: w,
                    Height: h,
                    MipLevels: 1,
                    ArraySize: 1,
                    Format: DXGI_FORMAT_B8G8R8A8_UNORM,
                    SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
                    Usage: D3D11_USAGE_DEFAULT,
                    BindFlags: (D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE).0 as u32,
                    ..Default::default()
                };
                let mut tex = None;
                unsafe { self.device.CreateTexture2D(&desc, None, Some(&mut tex))? };
                self.latest = tex.map(|t| (t, w, h));
            }
            let Some((to, _, _)) = &self.latest else { return Ok(()) };
            let (left, top) = self.crop.map(|c| (c.left as u32, c.top as u32)).unwrap_or((0, 0));
            let part = D3D11_BOX { left, top, front: 0, right: left + w, bottom: top + h, back: 1 };
            unsafe { self.context.CopySubresourceRegion(to, 0, 0, 0, 0, from, 0, Some(&part)) };
            Ok(())
        }
    }

    impl Drop for Camera {
        fn drop(&mut self) {
            let _ = self.session.Close();
            let _ = self.pool.Close();
            let _ = &self.item;
        }
    }

    /// Turns pictures into frames for the encoder.
    pub struct Frames {
        pub manager: IMFDXGIDeviceManager,
        pub video: Video,
        allocator: IMFVideoSampleAllocatorEx,
        vdevice: ID3D11VideoDevice,
        vcontext: ID3D11VideoContext,
        /// the converter, for pictures of this size
        converter: Option<(ID3D11VideoProcessorEnumerator, ID3D11VideoProcessor, u32, u32)>,
        outputs: HashMap<(usize, u32), ID3D11VideoProcessorOutputView>,
    }

    impl Frames {
        pub fn new(camera: &Camera, fps: u32, rate: impl Fn(u32, u32) -> u32) -> Result<Self> {
            crate::rec::encode::start()?;
            let (w, h) = camera.picture();
            let (w, h) = encoded_size(w, h);
            let video = Video { w, h, fps, rate: rate(w, h) };
            unsafe {
                let mut token = 0;
                let mut manager = None;
                MFCreateDXGIDeviceManager(&mut token, &mut manager)?;
                let manager = manager.expect("device manager");
                manager.ResetDevice(&camera.device, token)?;

                let mut raw = std::ptr::null_mut();
                MFCreateVideoSampleAllocatorEx(&IMFVideoSampleAllocatorEx::IID, &mut raw)?;
                let allocator = IMFVideoSampleAllocatorEx::from_raw(raw);
                allocator.SetDirectXManager(&manager)?;
                let attrs = attributes()?;
                attrs.SetUINT32(&MF_SA_D3D11_BINDFLAGS, (D3D11_BIND_RENDER_TARGET).0 as u32)?;
                attrs.SetUINT32(&MF_SA_D3D11_USAGE, D3D11_USAGE_DEFAULT.0 as u32)?;
                allocator.InitializeSampleAllocatorEx(4, 16, &attrs, &nv12(&video)?)?;

                Ok(Self {
                    manager,
                    video,
                    allocator,
                    vdevice: camera.device.cast()?,
                    vcontext: camera.context.cast()?,
                    converter: None,
                    outputs: HashMap::new(),
                })
            }
        }

        /// Set the converter up for pictures of this size.
        fn convert(&mut self, w: u32, h: u32) -> Result<()> {
            if self.converter.as_ref().is_some_and(|(_, _, cw, ch)| (*cw, *ch) == (w, h)) {
                return Ok(());
            }
            let rate = DXGI_RATIONAL { Numerator: self.video.fps, Denominator: 1 };
            let content = D3D11_VIDEO_PROCESSOR_CONTENT_DESC {
                InputFrameFormat: D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE,
                InputFrameRate: rate,
                InputWidth: w,
                InputHeight: h,
                OutputFrameRate: rate,
                OutputWidth: self.video.w,
                OutputHeight: self.video.h,
                Usage: D3D11_VIDEO_USAGE_PLAYBACK_NORMAL,
            };
            unsafe {
                let en = self.vdevice.CreateVideoProcessorEnumerator(&content)?;
                let p = self.vdevice.CreateVideoProcessor(&en, 0)?;
                // full-range RGB in; BT.709 studio range out
                let rgb = D3D11_VIDEO_PROCESSOR_COLOR_SPACE { _bitfield: 2 << 4 };
                let yuv = D3D11_VIDEO_PROCESSOR_COLOR_SPACE { _bitfield: 1 << 2 | 1 << 4 };
                self.vcontext.VideoProcessorSetStreamColorSpace(&p, 0, &rgb);
                self.vcontext.VideoProcessorSetOutputColorSpace(&p, &yuv);
                self.vcontext.VideoProcessorSetStreamFrameFormat(&p, 0, D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE);
                // the driver's own "improvements" would change what was on screen
                self.vcontext.VideoProcessorSetStreamAutoProcessingMode(&p, 0, false);
                let at = fitted((w, h), (self.video.w, self.video.h));
                let at = RECT { left: at.left, top: at.top, right: at.right, bottom: at.bottom };
                self.vcontext.VideoProcessorSetStreamDestRect(&p, 0, true, Some(&at));
                let black = D3D11_VIDEO_COLOR {
                    Anonymous: D3D11_VIDEO_COLOR_0 { RGBA: D3D11_VIDEO_COLOR_RGBA { R: 0.0, G: 0.0, B: 0.0, A: 1.0 } },
                };
                self.vcontext.VideoProcessorSetOutputBackgroundColor(&p, false, &black);
                self.converter = Some((en, p, w, h));
            }
            // output views belong to the enumerator they were made with
            self.outputs.clear();
            Ok(())
        }

        /// The newest picture as a frame at `time`; None when there is no
        /// picture yet, or the encoder has every frame there is in hand.
        pub fn frame(&mut self, camera: &Camera, time: i64) -> Result<Option<IMFSample>> {
            let Some((picture, w, h)) = &camera.latest else { return Ok(None) };
            let (w, h) = (*w, *h);
            self.convert(w, h)?;
            let Some((en, p, _, _)) = &self.converter else { return Ok(None) };
            unsafe {
                let sample = match self.allocator.AllocateSample() {
                    Ok(s) => s,
                    Err(e) if e.code() == MF_E_SAMPLEALLOCATOR_EMPTY => return Ok(None),
                    Err(e) => return Err(e),
                };
                let buffer = sample.GetBufferByIndex(0)?;
                // it comes marked empty, and an empty sample is refused
                buffer.SetCurrentLength(buffer.GetMaxLength()?)?;
                let buffer: IMFDXGIBuffer = buffer.cast()?;
                let mut raw = std::ptr::null_mut();
                buffer.GetResource(&ID3D11Texture2D::IID, &mut raw)?;
                let to = ID3D11Texture2D::from_raw(raw);
                let slice = buffer.GetSubresourceIndex()?;

                let key = (to.as_raw() as usize, slice);
                if !self.outputs.contains_key(&key) {
                    let mut desc = D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC {
                        ViewDimension: D3D11_VPOV_DIMENSION_TEXTURE2DARRAY,
                        ..Default::default()
                    };
                    desc.Anonymous.Texture2DArray =
                        D3D11_TEX2D_ARRAY_VPOV { MipSlice: 0, FirstArraySlice: slice, ArraySize: 1 };
                    let mut view = None;
                    self.vdevice.CreateVideoProcessorOutputView(&to, en, &desc, Some(&mut view))?;
                    self.outputs.insert(key, view.expect("output view"));
                }
                let out = &self.outputs[&key];

                let desc = D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC {
                    ViewDimension: D3D11_VPIV_DIMENSION_TEXTURE2D,
                    ..Default::default()
                };
                let mut view = None;
                self.vdevice.CreateVideoProcessorInputView(picture, en, &desc, Some(&mut view))?;
                let mut stream = D3D11_VIDEO_PROCESSOR_STREAM {
                    Enable: true.into(),
                    pInputSurface: ManuallyDrop::new(view),
                    ..Default::default()
                };
                let done = self.vcontext.VideoProcessorBlt(p, out, 0, std::slice::from_ref(&stream));
                ManuallyDrop::drop(&mut stream.pInputSurface);
                done?;

                sample.SetSampleTime(time)?;
                sample.SetSampleDuration(10_000_000 / self.video.fps as i64)?;
                Ok(Some(sample))
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(left: i32, top: i32, right: i32, bottom: i32) -> Rect {
        Rect { left, top, right, bottom }
    }

    #[test]
    fn sizes_are_even_and_fit_the_encoder() {
        assert_eq!(encoded_size(1920, 1080), (1920, 1080));
        assert_eq!(encoded_size(1001, 701), (1000, 700));
        assert_eq!(encoded_size(5120, 1440), (4096, 1152));
        assert_eq!(encoded_size(20, 20), SMALLEST);
        // a tall one is limited by its height
        assert_eq!(encoded_size(2000, 8192), (1000, 4096));
    }

    #[test]
    fn pictures_fill_the_frame_or_sit_in_the_middle() {
        assert_eq!(fitted((1001, 701), (1000, 700)), rect(0, 0, 1000, 700));
        assert_eq!(fitted((1920, 1080), (1920, 1080)), rect(0, 0, 1920, 1080));
        // a window made wider while recording is letterboxed
        let r = fitted((2000, 500), (1000, 500));
        assert_eq!((r.w(), r.h(), r.left), (1000, 250, 0));
        assert!(r.top == 124 || r.top == 126);
        // a tiny picture is padded, never blown up
        let r = fitted((20, 20), SMALLEST);
        assert_eq!((r.w(), r.h()), (20, 20));
    }

    #[test]
    fn a_region_across_monitors_keeps_to_the_one_with_most_of_it() {
        let monitors = [
            Place { rect: rect(0, 0, 1920, 1080), kind: Kind::Screen(1) },
            Place { rect: rect(1920, -200, 4480, 1240), kind: Kind::Screen(2) },
        ];
        let place = Place { rect: rect(1800, 100, 2800, 600), kind: Kind::Region };
        let t = target_of(place, &monitors).unwrap();
        assert_eq!(t.of, Kind::Screen(2));
        assert_eq!(t.crop, Some(rect(0, 300, 880, 800)));
        let off = Place { rect: rect(9000, 0, 9100, 100), kind: Kind::Region };
        assert!(target_of(off, &monitors).is_none());
    }

    #[test]
    fn better_quality_means_more_bits() {
        let at = |q| bit_rate(1920, 1080, 60, q);
        assert!(at(Quality::Low) < at(Quality::Medium) && at(Quality::Medium) < at(Quality::High));
        assert_eq!(bit_rate(100, 100, 30, Quality::Low), 1_500_000);
        assert_eq!(bit_rate(4096, 4096, 60, Quality::High), 60_000_000);
    }
}
