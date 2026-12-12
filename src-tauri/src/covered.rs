//! Widgets nobody can see.
//!
//! A widget lies on the desktop, under whatever is being worked in, and for
//! most of the day something covers it completely. Chromium is meant to
//! notice and stop drawing, but for these webviews it does not: under a
//! maximised window every widget stayed "visible", animating and polling for
//! nobody. So a small thread looks for itself, a few times a second, and
//! tells each widget when it is covered and when it is not.
//!
//! The page only rests: its last frame stays up, so there is nothing to
//! redraw and nothing to flicker when the window on top goes away. That also
//! means a wrong answer is harmless, and the test below can stay simple.

use std::collections::HashSet;
use std::sync::Mutex;

use tauri::{AppHandle, Emitter};

/// The page hears this with `true` when it is covered, `false` when it is not.
const EVENT: &str = "window:covered";

/// The windows last told they are covered, by label.
static COVERED: Mutex<Option<HashSet<String>>> = Mutex::new(None);

/// For a page that has only just come up, and missed being told.
#[tauri::command]
pub fn window_covered(window: tauri::Window) -> bool {
    COVERED.lock().is_ok_and(|c| c.as_ref().is_some_and(|c| c.contains(window.label())))
}

/// Remembers what `label` is now, and tells its page if that is news.
fn tell(app: &AppHandle, label: &str, covered: bool) {
    let news = match COVERED.lock() {
        Ok(mut all) => {
            let all = all.get_or_insert_default();
            if covered {
                all.insert(label.to_string())
            } else {
                all.remove(label)
            }
        }
        Err(_) => false,
    };
    if news {
        let _ = app.emit_to(label, EVENT, covered);
    }
}

pub fn watch(app: &AppHandle) {
    #[cfg(windows)]
    {
        let app = app.clone();
        let _ = std::thread::Builder::new().name("covered".into()).spawn(move || imp::run(app));
    }
    #[cfg(not(windows))]
    let _ = app;
}

/// Edges in screen pixels, `r` and `b` just past the last one.
#[derive(Clone, Copy, PartialEq, Debug)]
struct Box4 {
    l: i32,
    t: i32,
    r: i32,
    b: i32,
}

impl Box4 {
    fn meet(self, o: Box4) -> Option<Box4> {
        let m = Box4 { l: self.l.max(o.l), t: self.t.max(o.t), r: self.r.min(o.r), b: self.b.min(o.b) };
        (m.l < m.r && m.t < m.b).then_some(m)
    }

    /// What is left of this once `o` is taken out of it: up to four pieces.
    fn without(self, o: Box4, out: &mut Vec<Box4>) {
        let Some(m) = self.meet(o) else {
            out.push(self);
            return;
        };
        for p in [
            Box4 { b: m.t, ..self },
            Box4 { t: m.b, ..self },
            Box4 { l: self.l, r: m.l, t: m.t, b: m.b },
            Box4 { l: m.r, r: self.r, t: m.t, b: m.b },
        ] {
            if p.l < p.r && p.t < p.b {
                out.push(p);
            }
        }
    }
}

/// The parts of a window that still show.
struct Seen(Vec<Box4>);

impl Seen {
    /// Only what lies on a screen can be seen at all.
    fn on(screens: &[Box4], window: Box4) -> Self {
        Self(screens.iter().filter_map(|s| s.meet(window)).collect())
    }

    fn cover(&mut self, with: Box4) {
        let mut left = Vec::with_capacity(self.0.len());
        for p in &self.0 {
            p.without(with, &mut left);
        }
        self.0 = left;
    }

    fn gone(&self) -> bool {
        self.0.is_empty()
    }
}

#[cfg(windows)]
mod imp {
    use super::{tell, Box4, Seen, COVERED};
    use std::ffi::c_void;
    use std::time::Duration;

    use tauri::{AppHandle, Manager};
    use windows::core::BOOL;
    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
    use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR};
    use windows::Win32::System::Threading::GetCurrentProcessId;
    use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_NOT_PRESENT};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetForegroundWindow, GetLayeredWindowAttributes, GetWindowLongPtrW, GetWindowRect,
        GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, GWL_EXSTYLE, GWL_STYLE,
        LAYERED_WINDOW_ATTRIBUTES_FLAGS, LWA_ALPHA, LWA_COLORKEY, WS_CAPTION, WS_EX_LAYERED, WS_EX_TRANSPARENT,
        WS_THICKFRAME,
    };

    /// Quick enough that a widget coming back into view moves again before
    /// anybody looks at it.
    const TICK: Duration = Duration::from_millis(250);
    /// Which widgets there are, the screens, and whether anyone is at the
    /// computer: once a second.
    const LIST_EVERY: u32 = 4;
    /// Covered for this many looks in a row before a widget is told, so one
    /// that a window only passes over never stops.
    const SETTLED: u8 = 3;

    struct Window {
        label: String,
        hwnd: HWND,
        looks: u8,
    }

    pub fn run(app: AppHandle) {
        let own = unsafe { GetCurrentProcessId() };
        let mut windows: Vec<Window> = Vec::new();
        let mut screens: Vec<Box4> = Vec::new();
        let mut away = false;
        let mut tick = 0u32;
        loop {
            std::thread::sleep(TICK);
            if tick % LIST_EVERY == 0 || windows.iter().any(|w| !unsafe { IsWindow(Some(w.hwnd)) }.as_bool()) {
                refresh(&app, &mut windows);
                screens = monitors();
                away = matches!(unsafe { SHQueryUserNotificationState() }, Ok(s) if s == QUNS_NOT_PRESENT);
            }
            tick = tick.wrapping_add(1);

            if away {
                // locked, or a screen saver: the island is out of sight too
                for w in &windows {
                    tell(&app, &w.label, true);
                }
                continue;
            }

            // top to bottom, so everything met before a widget is over it
            let mut seen: Vec<Option<Seen>> = windows
                .iter()
                .map(|w| widget(&w.label).then(|| bounds(w.hwnd)).flatten().map(|b| Seen::on(&screens, b)))
                .collect();
            let mut left = seen.iter().flatten().count();
            let front = unsafe { GetForegroundWindow() };
            for hwnd in if left > 0 { stack() } else { Vec::new() } {
                if left == 0 {
                    break;
                }
                if let Some(i) = windows.iter().position(|w| w.hwnd == hwnd) {
                    if let Some(s) = seen[i].take() {
                        left -= 1;
                        let hidden = s.gone();
                        let w = &mut windows[i];
                        w.looks = if hidden { w.looks.saturating_add(1) } else { 0 };
                        if !hidden || w.looks >= SETTLED {
                            tell(&app, &w.label, hidden);
                        }
                    }
                    continue;
                }
                if let Some(b) = solid(hwnd, own, hwnd == front, &screens) {
                    seen.iter_mut().flatten().for_each(|s| s.cover(b));
                }
            }
            // the island only ever rests while nobody is there
            for w in windows.iter().filter(|w| !widget(&w.label)) {
                tell(&app, &w.label, false);
            }
        }
    }

    fn widget(label: &str) -> bool {
        label.starts_with("w-")
    }

    /// The widgets and the island, as they are now. A handle is only asked
    /// for once: asking goes through the main thread.
    fn refresh(app: &AppHandle, windows: &mut Vec<Window>) {
        let open = app.webview_windows();
        windows.retain(|w| open.contains_key(&w.label) && unsafe { IsWindow(Some(w.hwnd)) }.as_bool());
        for (label, win) in &open {
            if !(widget(label) || label == "island") || windows.iter().any(|w| &w.label == label) {
                continue;
            }
            if let Ok(h) = win.hwnd() {
                windows.push(Window { label: label.clone(), hwnd: HWND(h.0 as _), looks: 0 });
            }
        }
        // a widget that comes back starts out in view
        if let Ok(mut all) = COVERED.lock() {
            if let Some(all) = all.as_mut() {
                all.retain(|l| windows.iter().any(|w| &w.label == l));
            }
        }
    }

    unsafe extern "system" fn each_window(hwnd: HWND, out: LPARAM) -> BOOL {
        (*(out.0 as *mut Vec<HWND>)).push(hwnd);
        true.into()
    }

    /// Every window, topmost first.
    fn stack() -> Vec<HWND> {
        let mut all: Vec<HWND> = Vec::with_capacity(512);
        let _ = unsafe { EnumWindows(Some(each_window), LPARAM(&mut all as *mut _ as isize)) };
        all
    }

    unsafe extern "system" fn each_monitor(_: HMONITOR, _: HDC, at: *mut RECT, out: LPARAM) -> BOOL {
        (*(out.0 as *mut Vec<Box4>)).push(Box4::from(*at));
        true.into()
    }

    fn monitors() -> Vec<Box4> {
        let mut all: Vec<Box4> = Vec::new();
        let _ = unsafe { EnumDisplayMonitors(None, None, Some(each_monitor), LPARAM(&mut all as *mut _ as isize)) };
        all
    }

    impl From<RECT> for Box4 {
        fn from(r: RECT) -> Self {
            Self { l: r.left, t: r.top, r: r.right, b: r.bottom }
        }
    }

    fn bounds(hwnd: HWND) -> Option<Box4> {
        let mut r = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut r) }.ok()?;
        Some(r.into())
    }

    /// Where a window hides what is under it: nowhere, unless it is an
    /// ordinary window, with a frame and nothing see-through about it, or it
    /// fills a whole screen and is the one in use (a game, a film).
    fn solid(hwnd: HWND, own: u32, in_front: bool, screens: &[Box4]) -> Option<Box4> {
        unsafe {
            if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
                return None;
            }
            let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
            let framed = style & WS_CAPTION.0 == WS_CAPTION.0 || style & WS_THICKFRAME.0 != 0;
            if !framed && !in_front {
                return None;
            }
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
            if ex & WS_EX_TRANSPARENT.0 != 0 {
                return None;
            }
            if ex & WS_EX_LAYERED.0 != 0 {
                let (mut key, mut alpha, mut flags) = (COLORREF(0), 255u8, LAYERED_WINDOW_ATTRIBUTES_FLAGS(0));
                // fails for a window that paints its own transparency
                GetLayeredWindowAttributes(hwnd, Some(&mut key), Some(&mut alpha), Some(&mut flags)).ok()?;
                if flags.contains(LWA_COLORKEY) || (flags.contains(LWA_ALPHA) && alpha < 255) {
                    return None;
                }
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == own {
                return None;
            }
            // a window on another virtual desktop, or a suspended store app
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut c_void, 4);
            if cloaked != 0 {
                return None;
            }
            // without the invisible border a window is resized by
            let mut r = RECT::default();
            let at = DwmGetWindowAttribute(
                hwnd,
                DWMWA_EXTENDED_FRAME_BOUNDS,
                &mut r as *mut _ as *mut c_void,
                size_of::<RECT>() as u32,
            );
            let b = if at.is_ok() { r.into() } else { bounds(hwnd)? };
            (framed || screens.iter().any(|s| b.meet(*s) == Some(*s))).then_some(b)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn at(l: i32, t: i32, r: i32, b: i32) -> Box4 {
        Box4 { l, t, r, b }
    }
    const SCREEN: Box4 = at(0, 0, 1920, 1080);

    #[test]
    fn one_window_over_all_of_it() {
        let mut s = Seen::on(&[SCREEN], at(100, 100, 300, 300));
        assert!(!s.gone());
        s.cover(at(0, 0, 1920, 1040));
        assert!(s.gone());
    }

    #[test]
    fn two_windows_side_by_side() {
        let mut s = Seen::on(&[SCREEN], at(100, 100, 300, 300));
        s.cover(at(0, 0, 200, 1080));
        assert!(!s.gone());
        s.cover(at(200, 0, 1920, 1080));
        assert!(s.gone());
    }

    #[test]
    fn a_hole_in_the_middle_still_shows() {
        let mut s = Seen::on(&[SCREEN], at(100, 100, 300, 300));
        for b in [at(0, 0, 1920, 190), at(0, 210, 1920, 1080), at(0, 0, 190, 1080), at(210, 0, 1920, 1080)] {
            s.cover(b);
        }
        assert_eq!(s.0, vec![at(190, 190, 210, 210)]);
    }

    #[test]
    fn the_part_off_screen_does_not_count() {
        let mut s = Seen::on(&[SCREEN], at(1800, 100, 2100, 300));
        s.cover(at(1700, 0, 1920, 1080));
        assert!(s.gone());
    }

    #[test]
    fn it_counts_on_the_screen_next_door() {
        let mut s = Seen::on(&[SCREEN, at(1920, 0, 3840, 1080)], at(1800, 100, 2100, 300));
        s.cover(SCREEN);
        assert!(!s.gone());
    }
}
