//! Text from the screen, for the island.
//!
//! Two ways in, both read by the recogniser built into Windows, so nothing
//! leaves the PC:
//!
//! * **an area** — the screen is frozen and dimmed, and a box is dragged over
//!   the text. The overlay is one plain window across every monitor, in
//!   physical pixels, so mixed scaling needs no special care.
//! * **a copied image** — whatever picture is on the clipboard.
//!
//! Either way the text ends up on the clipboard and the page gets a preview.

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};

/// The overlay is up.
static PICKING: AtomicBool = AtomicBool::new(false);
/// The clipboard's change counter right after we wrote to it: the watcher
/// skips that one, because the page announces the text itself.
static OWN_COPY: AtomicU32 = AtomicU32::new(0);

/// True while the overlay covers the screen, so the island's watcher neither
/// takes it for a full-screen app nor opens the island underneath it.
pub fn picking() -> bool {
    PICKING.load(Ordering::SeqCst)
}

/// Whether this clipboard change is the text we just put there.
pub fn is_own_copy(sequence: u32) -> bool {
    OWN_COPY.load(Ordering::SeqCst) == sequence
}

/// What was read, described for a pop-out. The text itself is on the clipboard.
#[derive(serde::Serialize)]
pub struct Found {
    /// one line of it
    preview: String,
    /// characters in all of it
    count: u32,
}

/// Why nothing was read, as a word the page turns into a sentence:
/// "empty", "no-image", "no-language" or "failed".
type Why = &'static str;

/// Let the user drag a box over some text and copy it. `None` when they back
/// out, or when the overlay is already up.
#[tauri::command]
pub async fn ocr_pick(
    window: tauri::WebviewWindow,
    hint: String,
    rtl: bool,
    accent: String,
) -> Result<Option<Found>, String> {
    if PICKING.swap(true, Ordering::SeqCst) {
        return Ok(None);
    }
    struct Done;
    impl Drop for Done {
        fn drop(&mut self) {
            PICKING.store(false, Ordering::SeqCst);
        }
    }
    run(window, move |owner| {
        let picked = {
            let _done = Done;
            native::pick(&hint, rtl, &accent)?
        };
        picked.map(|image| native::read_and_copy(&image, owner)).transpose()
    })
    .await
}

/// Copy the text out of the image on the clipboard.
#[tauri::command]
pub async fn ocr_clipboard(window: tauri::WebviewWindow) -> Result<Found, String> {
    run(window, |owner| {
        let image = native::clipboard_image().ok_or("no-image")?;
        native::read_and_copy(&image, owner)
    })
    .await
}

/// Runs `f` off the async threads: it blocks on the user, then on WinRT.
/// It is handed the island's window, which owns what goes on the clipboard.
async fn run<T: Send + 'static>(
    window: tauri::WebviewWindow,
    f: impl FnOnce(isize) -> Result<T, Why> + Send + 'static,
) -> Result<T, String> {
    #[cfg(windows)]
    let owner = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    #[cfg(not(windows))]
    let owner = {
        let _ = window;
        0
    };
    tauri::async_runtime::spawn_blocking(move || f(owner))
        .await
        .unwrap_or(Err("failed"))
        .map_err(str::to_string)
}

/// A picture as rows of BGRA bytes, top row first.
struct Image {
    w: usize,
    h: usize,
    px: Vec<u8>,
}

impl Image {
    /// Room added around a tight crop: the recogniser misses text that touches
    /// the edge, and refuses very small pictures outright.
    const MARGIN: usize = 24;

    /// Ready for the recogniser: padded with its own corner colour, enlarged
    /// when there is room (screen text is smaller than it likes), or shrunk to
    /// the largest size it takes.
    fn prepared(&self, limit: usize) -> Image {
        let (pw, ph) = (self.w + Self::MARGIN * 2, self.h + Self::MARGIN * 2);
        let mut px = self.px[..4].repeat(pw * ph);
        for y in 0..self.h {
            let from = y * self.w * 4;
            let to = ((y + Self::MARGIN) * pw + Self::MARGIN) * 4;
            px[to..to + self.w * 4].copy_from_slice(&self.px[from..from + self.w * 4]);
        }
        let padded = Image { w: pw, h: ph, px };

        let longest = pw.max(ph);
        let mut out = if longest * 2 <= limit.min(4000) {
            padded.resized(pw * 2, ph * 2)
        } else if longest > limit {
            let k = limit as f64 / longest as f64;
            let fit = |n: usize| ((n as f64 * k) as usize).clamp(1, limit);
            padded.resized(fit(pw), fit(ph))
        } else {
            padded
        };
        // GDI leaves the alpha byte at zero, which would read as see-through
        out.px.chunks_exact_mut(4).for_each(|p| p[3] = 255);
        out
    }

    /// Bilinear.
    fn resized(&self, w: usize, h: usize) -> Image {
        let mut px = Vec::with_capacity(w * h * 4);
        // the source pixel either side of `i`, and how far between them
        let span = |i: usize, from: usize, to: usize| {
            let at = ((i as f32 + 0.5) * from as f32 / to as f32 - 0.5).clamp(0.0, (from - 1) as f32);
            let a = at as usize;
            (a, (a + 1).min(from - 1), at - a as f32)
        };
        let columns: Vec<_> = (0..w).map(|x| span(x, self.w, w)).collect();
        for y in 0..h {
            let (y0, y1, fy) = span(y, self.h, h);
            for &(x0, x1, fx) in &columns {
                for c in 0..4 {
                    let at = |x: usize, y: usize| self.px[(y * self.w + x) * 4 + c] as f32;
                    let top = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * fx;
                    let low = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * fx;
                    px.push((top + (low - top) * fy).round() as u8);
                }
            }
        }
        Image { w, h, px }
    }
}

/* --------------------------------------------------------------- windows */

#[cfg(windows)]
mod native {
    use super::{Found, Image, Ordering, Why, OWN_COPY};

    use std::cell::Cell;
    use std::ffi::c_void;

    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;
    use windows::Win32::Foundation::{
        GlobalFree, COLORREF, HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM,
    };
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardSequenceNumber, OpenClipboard,
        SetClipboardData,
    };
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows::Win32::UI::Input::KeyboardAndMouse::{ReleaseCapture, SetCapture, VK_ESCAPE};
    use windows::Win32::UI::WindowsAndMessaging::*;

    /* -------------------------------------------------------- recognising */

    pub fn read_and_copy(image: &Image, owner: isize) -> Result<Found, Why> {
        let text = recognise(image)?;
        if text.is_empty() {
            return Err("empty");
        }
        copy(&text, owner).ok_or("failed")?;
        Ok(Found {
            preview: crate::island::one_line(&text, 90),
            count: text.chars().count() as u32,
        })
    }

    pub fn recognise(image: &Image) -> Result<String, Why> {
        if image.w == 0 || image.h == 0 {
            return Err("empty");
        }
        let engine = OcrEngine::TryCreateFromUserProfileLanguages().or_else(|_| {
            // none of the user's languages has a recogniser; any will do
            let all = OcrEngine::AvailableRecognizerLanguages()?;
            OcrEngine::TryCreateFromLanguage(&all.GetAt(0)?)
        });
        let engine = engine.map_err(|_| "no-language")?;
        let limit = OcrEngine::MaxImageDimension().unwrap_or(2600) as usize;
        let ready = image.prepared(limit);

        // Chinese and Japanese come back as one "word" per character
        let spaced = !engine
            .RecognizerLanguage()
            .and_then(|l| l.LanguageTag())
            .map(|t| t.to_string_lossy())
            .is_ok_and(|t| t.starts_with("zh") || t.starts_with("ja"));

        let lines = || -> windows::core::Result<Vec<String>> {
            let writer = DataWriter::new()?;
            writer.WriteBytes(&ready.px)?;
            let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
                &writer.DetachBuffer()?,
                BitmapPixelFormat::Bgra8,
                ready.w as i32,
                ready.h as i32,
            )?;
            let result = pollster::block_on(engine.RecognizeAsync(&bitmap)?)?;
            let mut out = Vec::new();
            for line in result.Lines()? {
                let mut words = Vec::new();
                for word in line.Words()? {
                    words.push(word.Text()?.to_string_lossy());
                }
                out.push(words.join(if spaced { " " } else { "" }));
            }
            Ok(out)
        };
        let lines = lines().map_err(|_| "failed")?;
        Ok(lines.join("\r\n").trim().to_string())
    }

    /* ---------------------------------------------------------- clipboard */

    /// Opens the clipboard, closing it again however the scope ends. Whoever
    /// copied last may still be holding it, so it is tried a few times.
    struct Clipboard;

    impl Clipboard {
        fn open(owner: Option<HWND>) -> Option<Self> {
            for _ in 0..8 {
                if unsafe { OpenClipboard(owner) }.is_ok() {
                    return Some(Self);
                }
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
            None
        }
    }

    impl Drop for Clipboard {
        fn drop(&mut self) {
            let _ = unsafe { CloseClipboard() };
        }
    }

    fn copy(text: &str, owner: isize) -> Option<()> {
        const CF_UNICODETEXT: u32 = 13;
        let wide: Vec<u16> = text.encode_utf16().chain([0]).collect();
        unsafe {
            let open = Clipboard::open((owner != 0).then_some(HWND(owner as *mut c_void)))?;
            EmptyClipboard().ok()?;
            let mem: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, wide.len() * 2).ok()?;
            let to = GlobalLock(mem) as *mut u16;
            if to.is_null() {
                let _ = GlobalFree(Some(mem));
                return None;
            }
            std::ptr::copy_nonoverlapping(wide.as_ptr(), to, wide.len());
            let _ = GlobalUnlock(mem);
            // from here the clipboard owns the memory, unless it was refused
            if SetClipboardData(CF_UNICODETEXT, Some(HANDLE(mem.0))).is_err() {
                let _ = GlobalFree(Some(mem));
                return None;
            }
            drop(open);
            OWN_COPY.store(GetClipboardSequenceNumber(), Ordering::SeqCst);
        }
        Some(())
    }

    /// The picture on the clipboard. Windows offers every bitmap format as
    /// CF_BITMAP, so this is the only one to read.
    pub fn clipboard_image() -> Option<Image> {
        const CF_BITMAP: u32 = 2;
        unsafe {
            let _open = Clipboard::open(None)?;
            let handle = HBITMAP(GetClipboardData(CF_BITMAP).ok()?.0);
            let mut info = BITMAP::default();
            let size = size_of::<BITMAP>() as i32;
            if GetObjectW(handle.into(), size, Some(&mut info as *mut _ as *mut c_void)) == 0 {
                return None;
            }
            let (w, h) = (info.bmWidth, info.bmHeight.abs());
            if w <= 0 || h <= 0 {
                return None;
            }
            let mut px = vec![0u8; w as usize * h as usize * 4];
            let mut header = top_down(w, h);
            let dc = GetDC(None);
            let rows = GetDIBits(
                dc,
                handle,
                0,
                h as u32,
                Some(px.as_mut_ptr() as *mut c_void),
                &mut header,
                DIB_RGB_COLORS,
            );
            ReleaseDC(None, dc);
            (rows == h).then_some(Image { w: w as usize, h: h as usize, px })
        }
    }

    fn top_down(w: i32, h: i32) -> BITMAPINFO {
        BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        }
    }

    /* ------------------------------------------------------------ picking */

    /// A bitmap we can both draw with and read the pixels of.
    pub struct Surface {
        pub dc: HDC,
        bitmap: HBITMAP,
        before: HGDIOBJ,
        bits: *mut u8,
        w: i32,
        h: i32,
    }

    impl Surface {
        pub fn new(w: i32, h: i32) -> Option<Self> {
            unsafe {
                let dc = CreateCompatibleDC(None);
                let mut bits: *mut c_void = std::ptr::null_mut();
                let Ok(bitmap) = CreateDIBSection(None, &top_down(w, h), DIB_RGB_COLORS, &mut bits, None, 0)
                else {
                    let _ = DeleteDC(dc);
                    return None;
                };
                let before = SelectObject(dc, bitmap.into());
                Some(Self { dc, bitmap, before, bits: bits as *mut u8, w, h })
            }
        }

        fn pixels(&mut self) -> &mut [u8] {
            unsafe {
                let _ = GdiFlush();
                std::slice::from_raw_parts_mut(self.bits, self.w as usize * self.h as usize * 4)
            }
        }

        pub fn crop(&mut self, r: RECT) -> Image {
            let stride = self.w as usize * 4;
            let (left, right) = (r.left as usize * 4, r.right as usize * 4);
            let mut px = Vec::new();
            for row in self.pixels().chunks_exact(stride).take(r.bottom as usize).skip(r.top as usize) {
                px.extend_from_slice(&row[left..right]);
            }
            Image { w: (r.right - r.left) as usize, h: (r.bottom - r.top) as usize, px }
        }
    }

    impl Drop for Surface {
        fn drop(&mut self) {
            unsafe {
                SelectObject(self.dc, self.before);
                let _ = DeleteObject(self.bitmap.into());
                let _ = DeleteDC(self.dc);
            }
        }
    }

    /// The overlay's state, reached from the window procedure.
    struct Overlay {
        shot: Surface,
        dim: Surface,
        /// where the drag began, and where it is now
        from: Cell<Option<POINT>>,
        to: Cell<POINT>,
        /// the finished selection
        picked: Cell<Option<RECT>>,
        closing: Cell<bool>,
        /// closed because another app was brought to the front
        left: Cell<bool>,
        hint: Vec<u16>,
        rtl: bool,
        /// the monitor the pointer was on, which shows the hint
        home: RECT,
        dpi: i32,
        /// what the selection is outlined in
        accent: COLORREF,
    }

    /// Anything smaller was a click, not a selection.
    const MIN_DRAG: i32 = 6;

    impl Overlay {
        fn selection(&self) -> Option<RECT> {
            let (a, b) = (self.from.get()?, self.to.get());
            let clamp = |v: i32, max: i32| v.clamp(0, max);
            Some(RECT {
                left: clamp(a.x.min(b.x), self.shot.w),
                top: clamp(a.y.min(b.y), self.shot.h),
                right: clamp(a.x.max(b.x), self.shot.w),
                bottom: clamp(a.y.max(b.y), self.shot.h),
            })
        }

        fn close(&self, hwnd: HWND) {
            if !self.closing.replace(true) {
                let _ = unsafe { DestroyWindow(hwnd) };
            }
        }

        /// How thick the outline is: a hairline, on any display. It sits just
        /// outside the selection.
        fn edge(&self) -> i32 {
            (self.dpi / 96).max(1)
        }

        /// Repaint what changes when the selection does.
        fn touch(&self, hwnd: HWND) {
            if let Some(r) = self.selection() {
                let r = grown(r, self.edge() + 1);
                let _ = unsafe { InvalidateRect(Some(hwnd), Some(&r), false) };
            }
        }

        fn touch_hint(&self, hwnd: HWND) {
            let _ = unsafe { InvalidateRect(Some(hwnd), Some(&self.home), false) };
        }

        /// Nothing is drawn over anything else, so there is nothing to flicker.
        unsafe fn paint(&self, hwnd: HWND) {
            let mut ps = PAINTSTRUCT::default();
            let dc = BeginPaint(hwnd, &mut ps);
            let blit = |src: &Surface, r: RECT| {
                let _ = BitBlt(
                    dc, r.left, r.top, r.right - r.left, r.bottom - r.top,
                    Some(src.dc), r.left, r.top, SRCCOPY,
                );
            };
            match self.selection() {
                Some(sel) => {
                    let edge = grown(sel, self.edge());
                    let saved = SaveDC(dc);
                    ExcludeClipRect(dc, edge.left, edge.top, edge.right, edge.bottom);
                    blit(&self.dim, ps.rcPaint);
                    let _ = RestoreDC(dc, saved);
                    blit(&self.shot, sel);
                    let line = CreateSolidBrush(self.accent);
                    for i in 1..=self.edge() {
                        FrameRect(dc, &grown(sel, i), line);
                    }
                    let _ = DeleteObject(line.into());
                }
                None => {
                    blit(&self.dim, ps.rcPaint);
                    self.paint_hint(dc);
                }
            }
            let _ = EndPaint(hwnd, &ps);
        }

        /// The instruction, in a pill near the top of the pointer's monitor.
        unsafe fn paint_hint(&self, dc: HDC) {
            let px = |v: i32| v * self.dpi / 96;
            let font = CreateFontW(
                -px(15), 0, 0, 0, FW_SEMIBOLD.0 as i32, 0, 0, 0,
                DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY,
                FF_DONTCARE.0 as u32, w!("Segoe UI"),
            );
            let old_font = SelectObject(dc, font.into());
            let flags = DT_SINGLELINE | DT_NOPREFIX | if self.rtl { DT_RTLREADING } else { DRAW_TEXT_FORMAT(0) };
            let mut text = self.hint.clone();
            let mut size = RECT::default();
            DrawTextW(dc, &mut text, &mut size, flags | DT_CALCRECT);

            let (w, h) = (size.right + px(36), size.bottom + px(20));
            let left = (self.home.left + self.home.right - w) / 2;
            let top = self.home.top + px(72);
            let mut pill = RECT { left, top, right: left + w, bottom: top + h };
            let fill = CreateSolidBrush(COLORREF(0x0014_1414));
            let old_brush = SelectObject(dc, fill.into());
            let old_pen = SelectObject(dc, GetStockObject(NULL_PEN));
            let _ = RoundRect(dc, pill.left, pill.top, pill.right, pill.bottom, h, h);
            SetBkMode(dc, TRANSPARENT);
            SetTextColor(dc, COLORREF(0x00ff_ffff));
            DrawTextW(dc, &mut text, &mut pill, flags | DT_CENTER | DT_VCENTER);

            SelectObject(dc, old_pen);
            SelectObject(dc, old_brush);
            SelectObject(dc, old_font);
            let _ = DeleteObject(fill.into());
            let _ = DeleteObject(font.into());
        }
    }

    fn grown(r: RECT, by: i32) -> RECT {
        RECT { left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by }
    }

    fn point(lp: LPARAM) -> POINT {
        POINT { x: lp.0 as i16 as i32, y: (lp.0 >> 16) as i16 as i32 }
    }

    const CLASS: PCWSTR = w!("WidgetoTextPicker");

    /// "#a78bfa" as Windows spells it; white if it is anything else.
    pub fn colour(hex: &str) -> COLORREF {
        let rgb = hex
            .strip_prefix('#')
            .filter(|h| h.len() == 6)
            .and_then(|h| u32::from_str_radix(h, 16).ok())
            .unwrap_or(0x00ff_ffff);
        COLORREF((rgb & 0xff) << 16 | rgb & 0xff00 | rgb >> 16)
    }

    /// Freeze the screen and let the user drag a box over part of it.
    pub fn pick(hint: &str, rtl: bool, accent: &str) -> Result<Option<Image>, Why> {
        unsafe {
            let (x, y) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN));
            let (w, h) = (GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN));
            let mut shot = Surface::new(w, h).ok_or("failed")?;
            let mut dim = Surface::new(w, h).ok_or("failed")?;

            let screen = GetDC(None);
            let grabbed = BitBlt(shot.dc, 0, 0, w, h, Some(screen), x, y, SRCCOPY | CAPTUREBLT);
            ReleaseDC(None, screen);
            grabbed.map_err(|_| "failed")?;
            for (to, from) in dim.pixels().iter_mut().zip(shot.pixels().iter()) {
                *to = (*from as u16 * 9 / 20) as u8;
            }

            let mut cursor = POINT::default();
            let _ = GetCursorPos(&mut cursor);
            let monitor = MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
            let _ = GetMonitorInfoW(monitor, &mut info);
            let (mut dpi, mut dpi_y) = (96u32, 96u32);
            let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
            let m = info.rcMonitor;

            let mut overlay = Overlay {
                shot,
                dim,
                from: Cell::new(None),
                to: Cell::new(POINT::default()),
                picked: Cell::new(None),
                closing: Cell::new(false),
                left: Cell::new(false),
                hint: HSTRING::from(hint).to_vec(),
                rtl,
                home: RECT { left: m.left - x, top: m.top - y, right: m.right - x, bottom: m.bottom - y },
                dpi: dpi as i32,
                accent: colour(accent),
            };

            let module = GetModuleHandleW(None).map_err(|_| "failed")?.into();
            // a second registration fails because the first one still stands
            RegisterClassW(&WNDCLASSW {
                lpfnWndProc: Some(on_message),
                hInstance: module,
                hCursor: LoadCursorW(None, IDC_CROSS).unwrap_or_default(),
                lpszClassName: CLASS,
                ..Default::default()
            });

            let before = GetForegroundWindow();
            let hwnd = CreateWindowExW(
                WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
                CLASS,
                w!("Widgeto"),
                WS_POPUP,
                x, y, w, h,
                None,
                None,
                Some(module),
                Some(&overlay as *const Overlay as *const c_void),
            )
            .map_err(|_| "failed")?;
            let _ = ShowWindow(hwnd, SW_SHOW);
            // Esc needs the keyboard; a click takes it if this is refused
            let _ = SetForegroundWindow(hwnd);

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
                DispatchMessageW(&msg);
            }
            // hand the keyboard back to whatever was being used, unless the
            // user has already moved on to something else
            if !before.is_invalid() && !overlay.left.get() {
                let _ = SetForegroundWindow(before);
            }

            Ok(overlay.picked.get().map(|r| overlay.shot.crop(r)))
        }
    }

    unsafe extern "system" fn on_message(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
        if msg == WM_NCCREATE {
            let create = &*(lp.0 as *const CREATESTRUCTW);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, create.lpCreateParams as isize);
            return DefWindowProcW(hwnd, msg, wp, lp);
        }
        let overlay = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const Overlay;
        if overlay.is_null() {
            return DefWindowProcW(hwnd, msg, wp, lp);
        }
        let overlay = &*overlay;

        match msg {
            WM_PAINT => overlay.paint(hwnd),
            WM_ERASEBKGND => return LRESULT(1),
            WM_LBUTTONDOWN => {
                overlay.from.set(Some(point(lp)));
                overlay.to.set(point(lp));
                SetCapture(hwnd);
                overlay.touch_hint(hwnd);
            }
            WM_MOUSEMOVE if overlay.from.get().is_some() => {
                overlay.touch(hwnd);
                overlay.to.set(point(lp));
                overlay.touch(hwnd);
            }
            WM_LBUTTONUP if overlay.from.get().is_some() => {
                overlay.touch(hwnd);
                overlay.to.set(point(lp));
                let sel = overlay.selection();
                overlay.from.set(None);
                let _ = ReleaseCapture();
                match sel {
                    Some(r) if r.right - r.left >= MIN_DRAG && r.bottom - r.top >= MIN_DRAG => {
                        overlay.picked.set(Some(r));
                        overlay.close(hwnd);
                    }
                    _ => overlay.touch_hint(hwnd),
                }
            }
            // the drag was taken away from us: start over
            WM_CAPTURECHANGED => {
                if overlay.from.take().is_some() {
                    let _ = InvalidateRect(Some(hwnd), None, false);
                }
            }
            WM_RBUTTONUP | WM_DISPLAYCHANGE => overlay.close(hwnd),
            WM_KEYDOWN if wp.0 == VK_ESCAPE.0 as usize => overlay.close(hwnd),
            // switched to another app
            WM_ACTIVATE if wp.0 & 0xffff == WA_INACTIVE as usize => {
                // closing the window sends this too
                if !overlay.closing.get() {
                    overlay.left.set(true);
                }
                overlay.close(hwnd);
            }
            // letting go of the hotkey's Alt must not open a window menu
            WM_SYSKEYDOWN | WM_SYSKEYUP => {}
            // the frozen picture stays at the size it was taken
            WM_DPICHANGED => {}
            WM_DESTROY => PostQuitMessage(0),
            _ => return DefWindowProcW(hwnd, msg, wp, lp),
        }
        LRESULT(0)
    }
}

#[cfg(not(windows))]
mod native {
    use super::{Found, Image, Why};

    pub fn read_and_copy(_image: &Image, _owner: isize) -> Result<Found, Why> {
        Err("no-language")
    }
    pub fn clipboard_image() -> Option<Image> {
        None
    }
    pub fn pick(_hint: &str, _rtl: bool) -> Result<Option<Image>, Why> {
        Err("no-language")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn flat(w: usize, h: usize) -> Image {
        Image { w, h, px: [10, 20, 30, 0].repeat(w * h) }
    }

    #[test]
    fn small_crops_are_padded_and_enlarged() {
        let out = flat(100, 20).prepared(10_000);
        assert_eq!((out.w, out.h), (2 * (100 + 48), 2 * (20 + 48)));
        assert_eq!(out.px.len(), out.w * out.h * 4);
        // the padding matches the picture, and nothing is see-through
        assert!(out.px.chunks_exact(4).all(|p| p == [10, 20, 30, 255]));
    }

    #[test]
    fn huge_crops_fit_the_limit() {
        let out = flat(3000, 10).prepared(1000);
        assert_eq!(out.w, 1000);
        assert_eq!(out.px.len(), out.w * out.h * 4);
    }

    #[cfg(windows)]
    #[test]
    fn the_accent_is_turned_into_a_windows_colour() {
        assert_eq!(native::colour("#a78bfa").0, 0x00fa_8ba7);
        assert_eq!(native::colour("tomato").0, 0x00ff_ffff);
    }

    /// Needs an English recogniser, so it only runs when asked for.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn reads_screen_sized_text() {
        use windows::core::w;
        use windows::Win32::Foundation::{COLORREF, RECT};
        use windows::Win32::Graphics::Gdi::*;

        let mut s = native::Surface::new(420, 60).unwrap();
        unsafe {
            let font = CreateFontW(
                -13, 0, 0, 0, 400, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS,
                CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, 0, w!("Segoe UI"),
            );
            SelectObject(s.dc, font.into());
            SetBkColor(s.dc, COLORREF(0x0020_2020));
            SetTextColor(s.dc, COLORREF(0x00e6_e6e6));
            let fill = CreateSolidBrush(COLORREF(0x0020_2020));
            FillRect(s.dc, &RECT { left: 0, top: 0, right: 420, bottom: 60 }, fill);
            let line: Vec<u16> = "Invoice 4821 was paid on Tuesday morning".encode_utf16().collect();
            let _ = TextOutW(s.dc, 2, 2, &line);
            let line: Vec<u16> = "Meet at the corner cafe at 6:30".encode_utf16().collect();
            let _ = TextOutW(s.dc, 2, 24, &line);
        }
        let text = native::recognise(&s.crop(RECT { left: 0, top: 0, right: 420, bottom: 60 })).unwrap();
        assert_eq!(text, "Invoice 4821 was paid on Tuesday morning\r\nMeet at the corner cafe at 6:30");
    }
}
