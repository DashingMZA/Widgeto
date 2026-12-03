//! Looking at the screen: taking pictures of it, and letting the user point
//! at part of it.
//!
//! The screen is frozen first and the overlay shows that picture, so nothing
//! moves under the pointer. The overlay is one plain window across every
//! monitor, in physical pixels, so mixed scaling needs no special care. It
//! comes in three kinds:
//!
//! * **text** — drag a box, for reading text
//! * **area** — drag a box, click a window, or press Enter for a whole
//!   monitor: for screenshots and recordings
//! * **colour** — a magnifier that reads the pixel under the pointer

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager};

/// Why nothing came back, as a word the page turns into a sentence.
pub type Why = &'static str;

/// An overlay is up, or something is about to be captured.
static PICKING: AtomicBool = AtomicBool::new(false);

/// True while an overlay covers the screen, so the island's watcher neither
/// takes it for a full-screen app nor opens the island underneath it.
pub fn picking() -> bool {
    PICKING.load(Ordering::SeqCst)
}

/// Held for as long as an overlay may be up.
pub struct Picking;

impl Drop for Picking {
    fn drop(&mut self) {
        PICKING.store(false, Ordering::SeqCst);
    }
}

/// `None` when an overlay is already up.
pub fn begin() -> Option<Picking> {
    (!PICKING.swap(true, Ordering::SeqCst)).then_some(Picking)
}

/// A picture as rows of BGRA bytes, top row first.
#[derive(Clone)]
pub struct Image {
    pub w: usize,
    pub h: usize,
    pub px: Vec<u8>,
}

impl Image {
    /// GDI leaves the alpha byte at zero, which would read as see-through.
    pub fn opaque(mut self) -> Self {
        self.px.chunks_exact_mut(4).for_each(|p| p[3] = 255);
        self
    }

    /// As PNG bytes. Takes the fast settings: a screenful should be saved
    /// before the user has had time to wonder where it went.
    pub fn png(&self) -> Option<Vec<u8>> {
        let mut rgb = Vec::with_capacity(self.w * self.h * 3);
        for p in self.px.chunks_exact(4) {
            rgb.extend_from_slice(&[p[2], p[1], p[0]]);
        }
        let mut out = Vec::new();
        let mut enc = png::Encoder::new(&mut out, self.w as u32, self.h as u32);
        enc.set_color(png::ColorType::Rgb);
        enc.set_depth(png::BitDepth::Eight);
        enc.set_compression(png::Compression::Fast);
        enc.set_adaptive_filter(png::AdaptiveFilterType::Adaptive);
        let mut writer = enc.write_header().ok()?;
        writer.write_image_data(&rgb).ok()?;
        writer.finish().ok()?;
        Some(out)
    }

    /// Shrunk to fit inside `max` on its longer side, averaging the pixels
    /// that fall together; as it is when it already fits.
    pub fn thumb(&self, max: usize) -> Image {
        let longest = self.w.max(self.h);
        if longest <= max || longest == 0 {
            return self.clone();
        }
        let fit = |n: usize| (n * max / longest).max(1);
        let (w, h) = (fit(self.w), fit(self.h));
        let mut px = Vec::with_capacity(w * h * 4);
        for y in 0..h {
            let (y0, y1) = (y * self.h / h, ((y + 1) * self.h / h).max(y * self.h / h + 1));
            for x in 0..w {
                let (x0, x1) = (x * self.w / w, ((x + 1) * self.w / w).max(x * self.w / w + 1));
                let mut sum = [0u32; 3];
                for sy in y0..y1 {
                    for sx in x0..x1 {
                        let at = (sy * self.w + sx) * 4;
                        for (c, s) in sum.iter_mut().enumerate() {
                            *s += self.px[at + c] as u32;
                        }
                    }
                }
                let n = ((y1 - y0) * (x1 - x0)) as u32;
                px.extend(sum.map(|s| (s / n) as u8));
                px.push(255);
            }
        }
        Image { w, h, px }
    }
}

/// A rectangle on the virtual desktop, in physical pixels.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub struct Rect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Rect {
    pub fn w(&self) -> i32 {
        self.right - self.left
    }
    pub fn h(&self) -> i32 {
        self.bottom - self.top
    }
    fn contains(&self, x: i32, y: i32) -> bool {
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }
    pub fn overlap(&self, o: &Rect) -> Rect {
        let r = Rect {
            left: self.left.max(o.left),
            top: self.top.max(o.top),
            right: self.right.min(o.right),
            bottom: self.bottom.min(o.bottom),
        };
        if r.w() > 0 && r.h() > 0 {
            r
        } else {
            Rect::default()
        }
    }
}

/// What was pointed at.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    /// a dragged box
    Region,
    /// a window, by its handle
    Window(isize),
    /// a whole monitor, by its handle
    Screen(isize),
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Place {
    pub rect: Rect,
    pub kind: Kind,
}

pub enum Picked {
    Place(Place, Image),
    /// one or more colours, as RGB
    Colours(Vec<[u8; 3]>),
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Text,
    Area,
    Colour,
}

/// How to ask the user to point at something.
pub struct Ask {
    pub mode: Mode,
    pub hint: String,
    pub rtl: bool,
    /// a window of ours that is never offered: the island's is far bigger
    /// than the island looks
    pub skip: isize,
}

/// The topmost thing under a point: windows come front to back, and anywhere
/// without one is the monitor itself.
fn place_at(windows: &[Place], monitors: &[Place], x: i32, y: i32) -> Option<Place> {
    windows
        .iter()
        .chain(monitors)
        .find(|p| p.rect.contains(x, y))
        .copied()
}

/// Let the user read colours off the screen: "#rrggbb" for each pixel taken,
/// in order. `None` when they back out, or an overlay is already up.
#[tauri::command]
pub async fn colour_pick(
    app: AppHandle,
    window: tauri::WebviewWindow,
    hint: String,
    rtl: bool,
    hide_island: bool,
) -> Result<Option<Vec<String>>, String> {
    let Some(guard) = begin() else {
        return Ok(None);
    };
    crate::ocr::run(window, move |skip| {
        let _guard = guard;
        let _unseen = unseen(&app, hide_island);
        Ok(match pick(&Ask { mode: Mode::Colour, hint, rtl, skip })? {
            Some(Picked::Colours(all)) => {
                Some(all.iter().map(|[r, g, b]| format!("#{r:02x}{g:02x}{b:02x}")).collect())
            }
            _ => None,
        })
    })
    .await
}

/* ------------------------------------------------------ out of the picture */

/// While one of these is held the island is left out of everything captured.
pub struct Unseen(Option<isize>);

/// How many are held: a screenshot can be taken during a recording.
static HIDDEN: std::sync::Mutex<u32> = std::sync::Mutex::new(0);

pub fn unseen(app: &AppHandle, wanted: bool) -> Unseen {
    if !wanted {
        return Unseen(None);
    }
    let window = island(app);
    let mut n = HIDDEN.lock().unwrap_or_else(|e| e.into_inner());
    *n += 1;
    if *n == 1 && native::exclude(window, true) {
        // the compositor needs a couple of frames to draw without it
        native::settle();
    }
    // the handle rather than the app: asking the app for it waits on the main
    // thread, which may be waiting for us when this is dropped
    Unseen(Some(window))
}

impl Drop for Unseen {
    fn drop(&mut self) {
        if let Some(window) = self.0 {
            let mut n = HIDDEN.lock().unwrap_or_else(|e| e.into_inner());
            *n = n.saturating_sub(1);
            if *n == 0 {
                native::exclude(window, false);
            }
        }
    }
}

/// The island's window handle, or 0.
pub fn island(app: &AppHandle) -> isize {
    app.get_webview_window("island").map(|w| crate::clip::owner_of(&w)).unwrap_or(0)
}

pub use native::{grab, monitor_under_pointer, monitors, pick};
#[cfg(windows)]
pub use native::top_down;
#[cfg(all(test, windows))]
pub use native::Surface;

/* --------------------------------------------------------------- windows */

#[cfg(windows)]
mod native {
    use super::{place_at, Ask, Image, Kind, Mode, Picked, Place, Rect, Why};

    use std::cell::{Cell, RefCell};
    use std::ffi::c_void;

    use windows::core::{w, BOOL, HSTRING, PCWSTR};
    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Dwm::{
        DwmFlush, DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
    };
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetKeyState, ReleaseCapture, SetCapture, VK_DOWN, VK_ESCAPE, VK_LEFT, VK_RETURN, VK_RIGHT, VK_SHIFT, VK_UP,
    };
    use windows::Win32::UI::WindowsAndMessaging::*;

    impl From<RECT> for Rect {
        fn from(r: RECT) -> Self {
            Rect { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
        }
    }

    impl From<Rect> for RECT {
        fn from(r: Rect) -> Self {
            RECT { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
        }
    }

    /* ---------------------------------------------------- leaving us out */

    pub fn exclude(window: isize, on: bool) -> bool {
        let how = if on { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE };
        window != 0 && unsafe { SetWindowDisplayAffinity(HWND(window as *mut c_void), how) }.is_ok()
    }

    pub fn settle() {
        for _ in 0..3 {
            let _ = unsafe { DwmFlush() };
        }
    }

    /* ------------------------------------------------- what is out there */

    /// Every monitor, the main one first.
    pub fn monitors() -> Vec<Place> {
        unsafe extern "system" fn each(m: HMONITOR, _: HDC, r: *mut RECT, out: LPARAM) -> BOOL {
            let out = &mut *(out.0 as *mut Vec<Place>);
            out.push(Place { rect: (*r).into(), kind: Kind::Screen(m.0 as isize) });
            true.into()
        }
        let mut out: Vec<Place> = Vec::new();
        unsafe {
            let _ = EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut out as *mut _ as isize));
        }
        out.sort_by_key(|p| (p.rect.left != 0 || p.rect.top != 0) as u8);
        out
    }

    pub fn monitor_under_pointer() -> Option<Place> {
        let mut p = POINT::default();
        let _ = unsafe { GetCursorPos(&mut p) };
        let all = monitors();
        all.iter().find(|m| m.rect.contains(p.x, p.y)).or(all.first()).copied()
    }

    /// The windows a person would say are open, front to back.
    fn open_windows(skip: isize) -> Vec<Place> {
        struct Scan {
            out: Vec<Place>,
            skip: isize,
        }
        unsafe extern "system" fn each(hwnd: HWND, scan: LPARAM) -> BOOL {
            let scan = &mut *(scan.0 as *mut Scan);
            if hwnd.0 as isize == scan.skip || !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
                return true.into();
            }
            // click-through overlays cover everything and are never meant
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
            if ex & WS_EX_TRANSPARENT.0 != 0 || GetWindowTextLengthW(hwnd) == 0 {
                return true.into();
            }
            // windows of other virtual desktops, and suspended Store apps
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut c_void, 4);
            if cloaked != 0 {
                return true.into();
            }
            let mut class = [0u16; 32];
            let len = GetClassNameW(hwnd, &mut class) as usize;
            if matches!(String::from_utf16_lossy(&class[..len]).as_str(), "Progman" | "WorkerW") {
                return true.into();
            }
            // without the invisible resize border
            let mut r = RECT::default();
            let size = size_of::<RECT>() as u32;
            if DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut _ as *mut c_void, size).is_err()
                && GetWindowRect(hwnd, &mut r).is_err()
            {
                return true.into();
            }
            let rect = Rect::from(r);
            if rect.w() > 8 && rect.h() > 8 {
                scan.out.push(Place { rect, kind: Kind::Window(hwnd.0 as isize) });
            }
            true.into()
        }
        let mut scan = Scan { out: Vec::new(), skip };
        unsafe {
            let _ = EnumWindows(Some(each), LPARAM(&mut scan as *mut _ as isize));
        }
        scan.out
    }

    fn virtual_screen() -> Rect {
        unsafe {
            let (x, y) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN));
            let (w, h) = (GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN));
            Rect { left: x, top: y, right: x + w, bottom: y + h }
        }
    }

    /* ----------------------------------------------------------- pictures */

    pub fn top_down(w: i32, h: i32) -> BITMAPINFO {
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

        /// What is on the screen there, right now.
        fn of_screen(r: Rect) -> Option<Self> {
            let s = Self::new(r.w(), r.h())?;
            unsafe {
                let screen = GetDC(None);
                let ok = BitBlt(s.dc, 0, 0, s.w, s.h, Some(screen), r.left, r.top, SRCCOPY | CAPTUREBLT);
                ReleaseDC(None, screen);
                ok.ok()?;
            }
            Some(s)
        }

        fn pixels(&self) -> &[u8] {
            unsafe {
                let _ = GdiFlush();
                std::slice::from_raw_parts(self.bits, self.w as usize * self.h as usize * 4)
            }
        }

        fn pixels_mut(&mut self) -> &mut [u8] {
            unsafe {
                let _ = GdiFlush();
                std::slice::from_raw_parts_mut(self.bits, self.w as usize * self.h as usize * 4)
            }
        }

        pub fn crop(&self, r: RECT) -> Image {
            let stride = self.w as usize * 4;
            let (left, right) = (r.left as usize * 4, r.right as usize * 4);
            let mut px = Vec::with_capacity((r.bottom - r.top) as usize * (right - left));
            for row in self.pixels().chunks_exact(stride).take(r.bottom as usize).skip(r.top as usize) {
                px.extend_from_slice(&row[left..right]);
            }
            Image { w: (r.right - r.left) as usize, h: (r.bottom - r.top) as usize, px }
        }

        fn rgb_at(&self, x: i32, y: i32) -> [u8; 3] {
            let (x, y) = (x.clamp(0, self.w - 1), y.clamp(0, self.h - 1));
            let at = (y as usize * self.w as usize + x as usize) * 4;
            let p = &self.pixels()[at..at + 3];
            [p[2], p[1], p[0]]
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

    /// A picture of part of the screen.
    pub fn grab(r: Rect) -> Result<Image, Why> {
        let r = r.overlap(&virtual_screen());
        if r.w() <= 0 || r.h() <= 0 {
            return Err("failed");
        }
        let s = Surface::of_screen(r).ok_or("failed")?;
        Ok(s.crop(RECT { left: 0, top: 0, right: r.w(), bottom: r.h() }).opaque())
    }

    /* ------------------------------------------------------------ overlay */

    /// The overlay's state, reached from the window procedure. Everything in
    /// it is relative to the overlay's own corner.
    struct Overlay {
        mode: Mode,
        shot: Surface,
        /// what is shown around the selection; a colour is read off the
        /// screen as it is
        dim: Option<Surface>,
        windows: Vec<Place>,
        monitors: Vec<Place>,
        /// where the drag began, and where the pointer is now
        from: Cell<Option<POINT>>,
        to: Cell<POINT>,
        /// what a click would take
        hover: Cell<Option<Place>>,
        /// what was taken
        picked: Cell<Option<Place>>,
        colours: RefCell<Vec<[u8; 3]>>,
        closing: Cell<bool>,
        /// closed because another app was brought to the front
        left: Cell<bool>,
        hint: Vec<u16>,
        hint_gone: Cell<bool>,
        rtl: bool,
        /// the monitor the pointer was on, which shows the hint
        home: RECT,
        dpi: i32,
    }

    /// Anything smaller was a click, not a selection.
    const MIN_DRAG: i32 = 6;
    /// The selection's outline sits just outside it.
    const EDGE: i32 = 2;
    /// Pixels across the magnifier; odd, so one is in the middle.
    const LENS: i32 = 11;

    impl Overlay {
        fn px(&self, v: i32) -> i32 {
            v * self.dpi / 96
        }

        /// The box being dragged, however small.
        fn drag(&self) -> Option<Rect> {
            let (a, b) = (self.from.get()?, self.to.get());
            let clamp = |v: i32, max: i32| v.clamp(0, max);
            Some(Rect {
                left: clamp(a.x.min(b.x), self.shot.w),
                top: clamp(a.y.min(b.y), self.shot.h),
                right: clamp(a.x.max(b.x), self.shot.w),
                bottom: clamp(a.y.max(b.y), self.shot.h),
            })
        }

        fn dragged(&self) -> Option<Rect> {
            self.drag().filter(|r| r.w() >= MIN_DRAG && r.h() >= MIN_DRAG)
        }

        /// What is drawn as selected.
        fn selection(&self) -> Option<Rect> {
            match self.mode {
                Mode::Text => self.drag(),
                Mode::Area => {
                    let whole = Rect { left: 0, top: 0, right: self.shot.w, bottom: self.shot.h };
                    self.dragged().or(self.hover.get().map(|p| p.rect.overlap(&whole)))
                }
                Mode::Colour => None,
            }
        }

        fn close(&self, hwnd: HWND) {
            if !self.closing.replace(true) {
                let _ = unsafe { DestroyWindow(hwnd) };
            }
        }

        fn take(&self, hwnd: HWND, place: Place) {
            self.picked.set(Some(place));
            self.close(hwnd);
        }

        /// Repaint what changes when the pointer or the selection does.
        fn touch(&self, hwnd: HWND) {
            let r = match self.mode {
                Mode::Colour => Some(self.loupe()),
                _ => self.selection().map(|r| grown(r.into(), EDGE + 1)),
            };
            if let Some(r) = r {
                let _ = unsafe { InvalidateRect(Some(hwnd), Some(&r), false) };
            }
        }

        /// Make a change, repainting how it looked before and after.
        fn change(&self, hwnd: HWND, f: impl FnOnce()) {
            let before = self.selection();
            if self.mode == Mode::Colour {
                self.touch(hwnd);
                f();
                self.touch(hwnd);
                return;
            }
            let old = before.map(|r| grown(r.into(), EDGE + 1));
            f();
            // hovering across the same window changes nothing
            if self.selection() != before {
                if let Some(r) = old {
                    let _ = unsafe { InvalidateRect(Some(hwnd), Some(&r), false) };
                }
                self.touch(hwnd);
            }
        }

        fn touch_hint(&self, hwnd: HWND) {
            let _ = unsafe { InvalidateRect(Some(hwnd), Some(&self.home), false) };
        }

        fn drop_hint(&self, hwnd: HWND) {
            if !self.hint_gone.replace(true) {
                self.touch_hint(hwnd);
            }
        }

        fn show_hint(&self, hwnd: HWND) {
            if self.hint_gone.replace(false) {
                self.touch_hint(hwnd);
            }
        }

        fn hover_at(&self, p: POINT) -> Option<Place> {
            (self.mode == Mode::Area).then(|| place_at(&self.windows, &self.monitors, p.x, p.y))?
        }

        fn colour_here(&self) -> [u8; 3] {
            let p = self.to.get();
            self.shot.rgb_at(p.x, p.y)
        }

        fn take_colour(&self, hwnd: HWND, more: bool) {
            self.colours.borrow_mut().push(self.colour_here());
            if more {
                self.drop_hint(hwnd);
            } else {
                self.close(hwnd);
            }
        }

        /// Where the magnifier is drawn: beside the pointer, on whichever side
        /// keeps it on the pointer's own monitor.
        fn loupe(&self) -> RECT {
            let p = self.to.get();
            let lens = LENS * self.px(12);
            let (w, h) = (lens + EDGE * 2, lens + EDGE * 2 + self.px(36));
            let gap = self.px(22);
            let on = self
                .monitors
                .iter()
                .find(|m| m.rect.contains(p.x, p.y))
                .map(|m| m.rect)
                .unwrap_or(Rect { left: 0, top: 0, right: self.shot.w, bottom: self.shot.h });
            let left = if p.x + gap + w <= on.right { p.x + gap } else { p.x - gap - w };
            let top = if p.y + gap + h <= on.bottom { p.y + gap } else { p.y - gap - h };
            RECT { left, top, right: left + w, bottom: top + h }
        }

        /// Drawn straight to the window unless something sits on top of
        /// something else; then it is put together first, so it cannot flicker.
        unsafe fn paint(&self, hwnd: HWND) {
            let mut ps = PAINTSTRUCT::default();
            let dc = BeginPaint(hwnd, &mut ps);
            let r = ps.rcPaint;
            let layered = self.mode == Mode::Colour || (self.mode == Mode::Area && !self.hint_gone.get());
            let (w, h) = (r.right - r.left, r.bottom - r.top);
            match (layered && w > 0 && h > 0).then(|| Surface::new(w, h)).flatten() {
                Some(back) => {
                    let _ = SetViewportOrgEx(back.dc, -r.left, -r.top, None);
                    self.draw(back.dc, r);
                    let _ = SetViewportOrgEx(back.dc, 0, 0, None);
                    let _ = BitBlt(dc, r.left, r.top, w, h, Some(back.dc), 0, 0, SRCCOPY);
                }
                None => self.draw(dc, r),
            }
            let _ = EndPaint(hwnd, &ps);
        }

        unsafe fn draw(&self, dc: HDC, dirty: RECT) {
            let blit = |src: &Surface, r: RECT| {
                let _ = BitBlt(
                    dc, r.left, r.top, r.right - r.left, r.bottom - r.top,
                    Some(src.dc), r.left, r.top, SRCCOPY,
                );
            };
            let around = self.dim.as_ref().unwrap_or(&self.shot);
            match self.selection() {
                Some(sel) => {
                    let sel = RECT::from(sel);
                    let edge = grown(sel, EDGE);
                    let saved = SaveDC(dc);
                    ExcludeClipRect(dc, edge.left, edge.top, edge.right, edge.bottom);
                    blit(around, dirty);
                    let _ = RestoreDC(dc, saved);
                    blit(&self.shot, sel);
                    let white = HBRUSH(GetStockObject(WHITE_BRUSH).0);
                    for i in 1..=EDGE {
                        FrameRect(dc, &grown(sel, i), white);
                    }
                }
                None => blit(around, dirty),
            }
            if !self.hint_gone.get() {
                self.paint_hint(dc);
            }
            if self.mode == Mode::Colour {
                self.paint_loupe(dc);
            }
        }

        unsafe fn font(&self, size: i32, face: PCWSTR) -> HFONT {
            CreateFontW(
                -self.px(size), 0, 0, 0, FW_SEMIBOLD.0 as i32, 0, 0, 0,
                DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY,
                FF_DONTCARE.0 as u32, face,
            )
        }

        /// The instruction, in a pill near the top of the pointer's monitor.
        unsafe fn paint_hint(&self, dc: HDC) {
            let px = |v: i32| self.px(v);
            let font = self.font(15, w!("Segoe UI"));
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

        /// The pixels around the pointer, enlarged, over the colour's code.
        unsafe fn paint_loupe(&self, dc: HDC) {
            let all = self.loupe();
            let (cell, p) = (self.px(12), self.to.get());
            let lens = LENS * cell;
            let (x, y) = (all.left + EDGE, all.top + EDGE);

            let ground = CreateSolidBrush(COLORREF(0x0014_1414));
            FillRect(dc, &all, ground);
            let _ = DeleteObject(ground.into());
            SetStretchBltMode(dc, COLORONCOLOR);
            let _ = StretchBlt(
                dc, x, y, lens, lens,
                Some(self.shot.dc), p.x - LENS / 2, p.y - LENS / 2, LENS, LENS,
                SRCCOPY,
            );
            let white = HBRUSH(GetStockObject(WHITE_BRUSH).0);
            let black = HBRUSH(GetStockObject(BLACK_BRUSH).0);
            let mid = RECT {
                left: x + (LENS / 2) * cell,
                top: y + (LENS / 2) * cell,
                right: x + (LENS / 2 + 1) * cell,
                bottom: y + (LENS / 2 + 1) * cell,
            };
            // one of the two shows against any colour
            FrameRect(dc, &grown(mid, 1), black);
            FrameRect(dc, &mid, white);
            for i in 0..EDGE {
                FrameRect(dc, &grown(all, -i), white);
            }

            let [r, g, b] = self.colour_here();
            let bar = RECT { left: x, top: y + lens, right: x + lens, bottom: all.bottom - EDGE };
            let side = bar.bottom - bar.top - self.px(14);
            let chip = RECT {
                left: bar.left + self.px(9),
                top: bar.top + self.px(7),
                right: bar.left + self.px(9) + side,
                bottom: bar.top + self.px(7) + side,
            };
            let colour = CreateSolidBrush(COLORREF(r as u32 | (g as u32) << 8 | (b as u32) << 16));
            FillRect(dc, &chip, colour);
            FrameRect(dc, &chip, white);
            let _ = DeleteObject(colour.into());

            let font = self.font(14, w!("Consolas"));
            let old = SelectObject(dc, font.into());
            SetBkMode(dc, TRANSPARENT);
            SetTextColor(dc, COLORREF(0x00ff_ffff));
            let mut text: Vec<u16> = format!("#{r:02X}{g:02X}{b:02X}").encode_utf16().collect();
            let mut at = RECT { left: chip.right + self.px(9), ..bar };
            DrawTextW(dc, &mut text, &mut at, DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX);
            SelectObject(dc, old);
            let _ = DeleteObject(font.into());
        }
    }

    fn grown(r: RECT, by: i32) -> RECT {
        RECT { left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by }
    }

    fn point(lp: LPARAM) -> POINT {
        POINT { x: lp.0 as i16 as i32, y: (lp.0 >> 16) as i16 as i32 }
    }

    fn shifted(p: Place, dx: i32, dy: i32) -> Place {
        let r = p.rect;
        Place {
            rect: Rect { left: r.left + dx, top: r.top + dy, right: r.right + dx, bottom: r.bottom + dy },
            ..p
        }
    }

    fn shift_down() -> bool {
        unsafe { GetKeyState(VK_SHIFT.0 as i32) < 0 }
    }

    const CLASS: PCWSTR = w!("WidgetoTextPicker");

    /// Freeze the screen and let the user point at part of it. `None` when
    /// they back out.
    pub fn pick(ask: &Ask) -> Result<Option<Picked>, Why> {
        unsafe {
            let all = virtual_screen();
            let (x, y, w, h) = (all.left, all.top, all.w(), all.h());
            // read before the overlay is there to be one of them
            let windows = if ask.mode == Mode::Area { open_windows(ask.skip) } else { Vec::new() };
            let shot = Surface::of_screen(all).ok_or("failed")?;
            let dim = if ask.mode == Mode::Colour {
                None
            } else {
                let mut dim = Surface::new(w, h).ok_or("failed")?;
                for (to, from) in dim.pixels_mut().iter_mut().zip(shot.pixels().iter()) {
                    *to = (*from as u16 * 9 / 20) as u8;
                }
                Some(dim)
            };

            let mut cursor = POINT::default();
            let _ = GetCursorPos(&mut cursor);
            let monitor = MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
            let _ = GetMonitorInfoW(monitor, &mut info);
            let (mut dpi, mut dpi_y) = (96u32, 96u32);
            let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
            let m = info.rcMonitor;
            let here = POINT { x: cursor.x - x, y: cursor.y - y };

            let local = |p: &Place| shifted(*p, -x, -y);
            let windows: Vec<Place> = windows.iter().map(local).collect();
            let monitors: Vec<Place> = monitors().iter().map(local).collect();
            let hover =
                if ask.mode == Mode::Area { place_at(&windows, &monitors, here.x, here.y) } else { None };

            let overlay = Overlay {
                mode: ask.mode,
                shot,
                dim,
                windows,
                monitors,
                from: Cell::new(None),
                to: Cell::new(here),
                hover: Cell::new(hover),
                picked: Cell::new(None),
                colours: RefCell::new(Vec::new()),
                closing: Cell::new(false),
                left: Cell::new(false),
                hint: HSTRING::from(ask.hint.as_str()).to_vec(),
                hint_gone: Cell::new(false),
                rtl: ask.rtl,
                home: RECT { left: m.left - x, top: m.top - y, right: m.right - x, bottom: m.bottom - y },
                dpi: dpi as i32,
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

            let colours = overlay.colours.take();
            if !colours.is_empty() {
                return Ok(Some(Picked::Colours(colours)));
            }
            let whole = Rect { left: 0, top: 0, right: w, bottom: h };
            Ok(overlay.picked.get().and_then(|p| {
                let r = p.rect.overlap(&whole);
                // a window can be open entirely off every screen
                (r.w() > 0).then(|| Picked::Place(shifted(p, x, y), overlay.shot.crop(r.into()).opaque()))
            }))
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
        let colour = overlay.mode == Mode::Colour;

        match msg {
            WM_PAINT => overlay.paint(hwnd),
            WM_ERASEBKGND => return LRESULT(1),
            WM_LBUTTONDOWN if colour => {
                overlay.to.set(point(lp));
                overlay.take_colour(hwnd, shift_down());
            }
            WM_LBUTTONDOWN => {
                overlay.change(hwnd, || {
                    overlay.from.set(Some(point(lp)));
                    overlay.to.set(point(lp));
                });
                SetCapture(hwnd);
                overlay.drop_hint(hwnd);
            }
            WM_MOUSEMOVE if colour => overlay.change(hwnd, || overlay.to.set(point(lp))),
            WM_MOUSEMOVE => {
                // the window under the pointer only matters until a drag starts
                let p = point(lp);
                let hover =
                    if overlay.from.get().is_some() { overlay.hover.get() } else { overlay.hover_at(p) };
                overlay.change(hwnd, || {
                    overlay.to.set(p);
                    overlay.hover.set(hover);
                });
            }
            WM_LBUTTONUP if overlay.from.get().is_some() => {
                overlay.to.set(point(lp));
                let dragged = overlay.dragged();
                overlay.change(hwnd, || overlay.from.set(None));
                let _ = ReleaseCapture();
                match (dragged, overlay.hover.get()) {
                    (Some(rect), _) => overlay.take(hwnd, Place { rect, kind: Kind::Region }),
                    (None, Some(place)) => overlay.take(hwnd, place),
                    _ => overlay.show_hint(hwnd),
                }
            }
            // the drag was taken away from us: start over
            WM_CAPTURECHANGED => {
                if overlay.from.take().is_some() {
                    overlay.hint_gone.set(false);
                    let _ = InvalidateRect(Some(hwnd), None, false);
                }
            }
            WM_RBUTTONUP | WM_DISPLAYCHANGE => overlay.close(hwnd),
            WM_KEYDOWN if wp.0 == VK_ESCAPE.0 as usize => overlay.close(hwnd),
            WM_KEYDOWN if wp.0 == VK_RETURN.0 as usize => {
                let p = overlay.to.get();
                match overlay.mode {
                    Mode::Colour => overlay.take_colour(hwnd, shift_down()),
                    Mode::Area => {
                        if let Some(m) = place_at(&[], &overlay.monitors, p.x, p.y) {
                            overlay.take(hwnd, m);
                        }
                    }
                    Mode::Text => {}
                }
            }
            // a pixel at a time, or ten with Shift
            WM_KEYDOWN if colour => {
                let step = if shift_down() { 10 } else { 1 };
                let (dx, dy) = match wp.0 as u16 {
                    k if k == VK_LEFT.0 => (-step, 0),
                    k if k == VK_RIGHT.0 => (step, 0),
                    k if k == VK_UP.0 => (0, -step),
                    k if k == VK_DOWN.0 => (0, step),
                    _ => (0, 0),
                };
                let mut p = POINT::default();
                if (dx, dy) != (0, 0) && GetCursorPos(&mut p).is_ok() {
                    let _ = SetCursorPos(p.x + dx, p.y + dy);
                }
            }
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
    use super::{Ask, Image, Picked, Place, Rect, Why};

    pub fn exclude(_window: isize, _on: bool) -> bool {
        false
    }
    pub fn settle() {}
    pub fn monitors() -> Vec<Place> {
        Vec::new()
    }
    pub fn monitor_under_pointer() -> Option<Place> {
        None
    }
    pub fn grab(_r: Rect) -> Result<Image, Why> {
        Err("failed")
    }
    pub fn pick(_ask: &Ask) -> Result<Option<Picked>, Why> {
        Err("failed")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(left: i32, top: i32, right: i32, bottom: i32) -> Rect {
        Rect { left, top, right, bottom }
    }

    #[test]
    fn the_frontmost_window_wins_and_the_desktop_is_its_monitor() {
        let windows = [
            Place { rect: rect(100, 100, 300, 300), kind: Kind::Window(1) },
            Place { rect: rect(0, 0, 800, 600), kind: Kind::Window(2) },
        ];
        // a second monitor up and to the left, so its coordinates are negative
        let monitors = [
            Place { rect: rect(0, 0, 1920, 1080), kind: Kind::Screen(10) },
            Place { rect: rect(-2560, -400, 0, 1040), kind: Kind::Screen(11) },
        ];
        let at = |x, y| place_at(&windows, &monitors, x, y).map(|p| p.kind);
        assert_eq!(at(150, 150), Some(Kind::Window(1)));
        assert_eq!(at(50, 50), Some(Kind::Window(2)));
        assert_eq!(at(1900, 1000), Some(Kind::Screen(10)));
        assert_eq!(at(-1, -400), Some(Kind::Screen(11)));
        assert_eq!(at(-1, 1040), None);
    }

    #[test]
    fn rects_that_miss_each_other_overlap_in_nothing() {
        assert_eq!(rect(0, 0, 10, 10).overlap(&rect(5, 5, 20, 20)), rect(5, 5, 10, 10));
        assert_eq!(rect(0, 0, 10, 10).overlap(&rect(10, 0, 20, 10)), Rect::default());
    }

    #[test]
    fn thumbnails_keep_their_shape_and_colour() {
        let big = Image { w: 400, h: 100, px: [10, 20, 30, 255].repeat(400 * 100) };
        let t = big.thumb(100);
        assert_eq!((t.w, t.h), (100, 25));
        assert!(t.px.chunks_exact(4).all(|p| p == [10, 20, 30, 255]));
        assert_eq!(big.thumb(500).w, 400);
    }

    #[test]
    fn pictures_survive_png() {
        // BGRA in, RGB out
        let img = Image { w: 2, h: 1, px: vec![1, 2, 3, 255, 4, 5, 6, 255] };
        let bytes = img.png().unwrap();
        let mut reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().unwrap();
        let mut buf = vec![0; reader.output_buffer_size()];
        reader.next_frame(&mut buf).unwrap();
        assert_eq!(buf, [3, 2, 1, 6, 5, 4]);
    }
}
