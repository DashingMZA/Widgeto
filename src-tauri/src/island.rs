//! Native half of the Dynamic Island.
//!
//! The island window is fixed at the size of its largest shape and is
//! transparent everywhere else, but a transparent webview still swallows
//! clicks. So the window ignores the cursor by default, and a small watcher
//! thread polls the pointer against the shape the page reports, turning
//! cursor events back on only while the pointer is actually over the island.
//! The same thread tells the page when a full-screen app takes over, and
//! when something new lands on the clipboard.
//!
//! While a mouse button that went down somewhere else is held, the drop zone
//! the page reports (a strip along the top edge, wider than the pill) takes
//! the pointer too. That is how a file dragged up from Explorer reaches the
//! island at all: a window that ignores the cursor is no drop target either.
//! A drag that carries nothing (a window being moved, text being selected)
//! never sees the difference, because the window under the press keeps the
//! mouse for as long as the button is down.

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex, OnceLock,
};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

const LABEL: &str = "island";
/// ~25 Hz: quick enough that hovering feels immediate, cheap enough to forget.
const TICK: Duration = Duration::from_millis(40);
/// Full-screen state changes rarely; checking it once a second is plenty.
const FULLSCREEN_EVERY: u32 = 25;
/// Volume: ~6 Hz, quick enough for the pop-out to follow the keys.
const VOLUME_EVERY: u32 = 4;
/// The microphones' mute: every 200 ms.
const MIC_EVERY: u32 = 5;
/// Re-resolve the default audio device about every two seconds.
const DEVICE_EVERY: u32 = 50;
/// Mic and camera use: every two seconds.
const PRIVACY_EVERY: u32 = 50;
/// Caps Lock: every 120 ms.
const CAPS_EVERY: u32 = 3;
/// Clipboard: every 200 ms. Only a counter is read until it moves.
const CLIP_EVERY: u32 = 5;

/// The island's shape in logical pixels, relative to its window.
#[derive(Clone, Copy, serde::Deserialize)]
pub struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

impl Rect {
    fn holds(&self, x: f64, y: f64) -> bool {
        x >= self.x && x <= self.x + self.w && y >= self.y && y <= self.y + self.h
    }
}

fn shape() -> &'static Mutex<Option<Rect>> {
    static S: OnceLock<Mutex<Option<Rect>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

/// Where a file can be dropped on the workbench; `None` while it is off.
fn drop_zone() -> &'static Mutex<Option<Rect>> {
    static S: OnceLock<Mutex<Option<Rect>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

static WATCHING: AtomicBool = AtomicBool::new(false);
/// Set when a (new) island page comes up, so the watcher re-sends its state.
static RESYNC: AtomicBool = AtomicBool::new(false);
/// The page wants to hear about copies; off until it says so.
static CLIP_ON: AtomicBool = AtomicBool::new(false);

fn ensure_watcher(app: AppHandle) {
    if !WATCHING.swap(true, Ordering::SeqCst) {
        std::thread::spawn(move || watch(app));
    }
}

/// The page is up: start watching and re-send hover and full-screen state.
#[tauri::command]
pub fn island_ready(app: AppHandle) {
    RESYNC.store(true, Ordering::SeqCst);
    // a new page may sit in new webview windows: catch drops on those too
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        drops::install(&handle);
    });
    ensure_watcher(app);
}

/// The page reports where the island is, `None` while it is hidden, and
/// where a dragged file may land on its workbench.
#[tauri::command]
pub fn island_hit(app: AppHandle, rect: Option<Rect>, zone: Option<Rect>) {
    if let Ok(mut s) = shape().lock() {
        *s = rect;
    }
    if let Ok(mut z) = drop_zone().lock() {
        *z = zone;
    }
    ensure_watcher(app);
}

/// The page switches copy pop-outs on or off with its settings.
#[tauri::command]
pub fn island_clipboard(on: bool) {
    CLIP_ON.store(on, Ordering::SeqCst);
}

fn watch(app: AppHandle) {
    let mut ignoring: Option<bool> = None;
    let mut inside = false;
    // the primary button, and whether it went down on the island itself
    let mut held = false;
    let mut pressed_inside = false;
    // the thread of the window the button went down on: a drag starts there
    let mut pressed_on = 0u32;
    // a file drag from somewhere else is over the drop zone or the island
    let mut near = false;
    // whether the webview is off for input, so drops land on the window
    let mut shielded = false;
    let mut fullscreen: Option<bool> = None;
    let mut volume: Option<crate::audio::Volume> = None;
    let mut probe = VolumeProbe::default();
    let mut mic: Option<crate::audio::Mic> = None;
    let mut mics = MicProbe::default();
    let mut privacy: Option<Privacy> = None;
    let mut caps: Option<bool> = None;
    let mut clip = ClipWatch::default();
    let mut tick: u32 = 0;
    // the island's window, held on to for as long as it exists
    let mut open: Option<(tauri::WebviewWindow, Frame)> = None;

    loop {
        std::thread::sleep(TICK);

        if !open.as_ref().is_some_and(|(_, frame)| frame.exists()) {
            open = app.get_webview_window(LABEL).and_then(|w| Frame::of(&w).map(|frame| (w, frame)));
        }
        let Some((win, frame)) = open.as_ref() else {
            // closed from settings; start from scratch if it comes back
            ignoring = None;
            inside = false;
            near = false;
            shielded = false;
            fullscreen = None;
            volume = None;
            mic = None;
            privacy = None;
            caps = None;
            clip = ClipWatch::default();
            continue;
        };

        if RESYNC.swap(false, Ordering::SeqCst) {
            ignoring = None;
            fullscreen = None;
            volume = None;
            mic = None;
            privacy = None;
            caps = None;
            let _ = win.emit_to(LABEL, "island:hover", inside);
        }

        // while text is being picked off the screen, nothing here is hovered
        let picking = crate::screen::picking();
        let rect = shape().lock().ok().and_then(|s| *s).filter(|_| !picking);
        let zone = drop_zone().lock().ok().and_then(|z| *z).filter(|_| !picking);
        let at = frame.pointer();
        let now_inside = matches!((rect, at), (Some(r), Some((x, y))) if r.holds(x, y));

        // a drag that started somewhere else may be carrying files up here
        let down = primary_button_down();
        if down && !held {
            pressed_inside = now_inside;
            pressed_on = thread_under_cursor();
        }
        held = down;
        let dragging_in = held
            && !pressed_inside
            && matches!((zone, at), (Some(z), Some((x, y))) if z.holds(x, y));

        // Only a real drag-and-drop counts as files on their way: a window
        // being moved or text being selected must not open the workbench.
        let carrying = held
            && !pressed_inside
            && (dragging_in || now_inside)
            && (drag_and_drop_running(pressed_on) || drag_and_drop_running(0));
        if carrying != near {
            near = carrying;
            let _ = win.emit_to(LABEL, "island:drag-near", near);
        }

        if near != shielded {
            shielded = near;
            drops::shield(win, shielded);
        }

        let hittable = now_inside || dragging_in;
        if ignoring != Some(!hittable) {
            let _ = win.set_ignore_cursor_events(!hittable);
            ignoring = Some(!hittable);
        }
        if now_inside != inside {
            inside = now_inside;
            let _ = win.emit_to(LABEL, "island:hover", inside);
        }

        tick = tick.wrapping_add(1);
        // the picker covers the screen, but it is ours
        if !picking && (fullscreen.is_none() || tick % FULLSCREEN_EVERY == 0) {
            let now = fullscreen_app_in_front();
            if fullscreen != Some(now) {
                fullscreen = Some(now);
                let _ = win.emit_to(LABEL, "island:fullscreen", now);
            }
        }

        // The page decides what is news: it treats the first value it hears
        // as the baseline, so re-sending on resync never pops anything out.
        if volume.is_none() || tick % VOLUME_EVERY == 0 {
            if let Some(v) = probe.read(tick % DEVICE_EVERY == 0) {
                let changed = match volume {
                    None => true,
                    Some(old) => old.muted != v.muted || (old.level - v.level).abs() > 0.004,
                };
                if changed {
                    volume = Some(v);
                    let _ = win.emit_to(LABEL, "island:volume", v);
                }
            }
        }

        if mic.is_none() || tick % MIC_EVERY == 0 {
            let now = mics.read(tick % DEVICE_EVERY == 0);
            if mic != Some(now) {
                mic = Some(now);
                let _ = win.emit_to(LABEL, "island:mic", now);
            }
        }

        if privacy.is_none() || tick % PRIVACY_EVERY == 0 {
            let now = privacy_now();
            if privacy.as_ref() != Some(&now) {
                let _ = win.emit_to(LABEL, "island:privacy", now.clone());
                privacy = Some(now);
            }
        }

        if caps.is_none() || tick % CAPS_EVERY == 0 {
            let now = caps_lock_on();
            if caps != Some(now) {
                caps = Some(now);
                let _ = win.emit_to(LABEL, "island:caps", now);
            }
        }

        if tick % CLIP_EVERY == 0 {
            if let Some(c) = clip.poll() {
                let _ = win.emit_to(LABEL, "island:clip", c);
            }
        }
    }
}

/// The island's window, for asking where the pointer is on it. Twenty-five
/// times a second is too often to go through the main thread for that, which
/// is what the window's own getters do, so this asks Windows directly.
#[cfg(windows)]
struct Frame(isize);

#[cfg(windows)]
impl Frame {
    fn of(win: &tauri::WebviewWindow) -> Option<Self> {
        win.hwnd().ok().map(|h| Self(h.0 as isize))
    }

    fn hwnd(&self) -> windows::Win32::Foundation::HWND {
        windows::Win32::Foundation::HWND(self.0 as _)
    }

    fn exists(&self) -> bool {
        unsafe { windows::Win32::UI::WindowsAndMessaging::IsWindow(Some(self.hwnd())) }.as_bool()
    }

    /// The pointer, in logical pixels from the window's top left corner.
    fn pointer(&self) -> Option<(f64, f64)> {
        use windows::Win32::Foundation::{POINT, RECT};
        use windows::Win32::UI::HiDpi::GetDpiForWindow;
        use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowRect};
        let (mut at, mut r) = (POINT::default(), RECT::default());
        let dpi = unsafe {
            GetCursorPos(&mut at).ok()?;
            GetWindowRect(self.hwnd(), &mut r).ok()?;
            GetDpiForWindow(self.hwnd())
        };
        let scale = if dpi == 0 { 1.0 } else { dpi as f64 / 96.0 };
        Some(((at.x - r.left) as f64 / scale, (at.y - r.top) as f64 / scale))
    }
}

#[cfg(not(windows))]
struct Frame(tauri::WebviewWindow);

#[cfg(not(windows))]
impl Frame {
    fn of(win: &tauri::WebviewWindow) -> Option<Self> {
        Some(Self(win.clone()))
    }

    fn exists(&self) -> bool {
        self.0.app_handle().get_webview_window(LABEL).is_some()
    }

    fn pointer(&self) -> Option<(f64, f64)> {
        let (origin, scale) = (self.0.outer_position().ok()?, self.0.scale_factor().ok()?);
        let cursor = self.0.app_handle().cursor_position().ok()?;
        Some(((cursor.x - origin.x as f64) / scale, (cursor.y - origin.y as f64) / scale))
    }
}

/// The thread behind the window under the pointer; 0 if there is none.
#[cfg(windows)]
fn thread_under_cursor() -> u32 {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowThreadProcessId, WindowFromPoint};
    let mut at = POINT::default();
    if unsafe { GetCursorPos(&mut at) }.is_err() {
        return 0;
    }
    unsafe { GetWindowThreadProcessId(WindowFromPoint(at), None) }
}

#[cfg(not(windows))]
fn thread_under_cursor() -> u32 {
    0
}

/// Whether `thread` (the foreground one for 0) is in the middle of a
/// drag-and-drop. While one runs, that thread's mouse is held by OLE's own
/// hidden window, the same in Explorer, browsers and everything else that
/// drags files.
#[cfg(windows)]
fn drag_and_drop_running(thread: u32) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{GetClassNameW, GetGUIThreadInfo, GUITHREADINFO};
    let mut info = GUITHREADINFO { cbSize: size_of::<GUITHREADINFO>() as u32, ..Default::default() };
    if unsafe { GetGUIThreadInfo(thread, &mut info) }.is_err() || info.hwndCapture.is_invalid() {
        return false;
    }
    let mut name = [0u16; 64];
    let n = unsafe { GetClassNameW(info.hwndCapture, &mut name) } as usize;
    String::from_utf16_lossy(&name[..n]) == "CLIPBRDWNDCLASS"
}

#[cfg(not(windows))]
fn drag_and_drop_running(_thread: u32) -> bool {
    false
}

/// Files dragged over the island, as its drop target saw them.
#[derive(Clone, serde::Serialize)]
struct FileDrag {
    kind: &'static str,
    paths: Vec<String>,
}

/// The island's own drop target. The webview's, which Tauri installs, never
/// hears a drag that comes in through a window that was click-through until a
/// moment ago, so the island registers its own on every window of its own
/// that the drag can land on, and tells the page what it sees.
#[cfg(windows)]
mod drops {
    use std::cell::Cell;

    use tauri::{AppHandle, Emitter, Manager};
    use windows::core::{implement, Ref, Result, BOOL};
    use windows::Win32::Foundation::{HWND, LPARAM, POINTL};
    use windows::Win32::System::Com::{IDataObject, DVASPECT_CONTENT, FORMATETC, TYMED_HGLOBAL};
    use windows::Win32::System::Ole::{
        IDropTarget, IDropTarget_Impl, RegisterDragDrop, ReleaseStgMedium, RevokeDragDrop, CF_HDROP, DROPEFFECT,
        DROPEFFECT_COPY, DROPEFFECT_NONE,
    };
    use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
    use windows::Win32::System::Threading::GetCurrentProcessId;
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
    use windows::Win32::UI::WindowsAndMessaging::{EnumChildWindows, GetWindowThreadProcessId};

    use super::{FileDrag, LABEL};

    #[implement(IDropTarget)]
    struct Target {
        app: AppHandle,
        /// whether what is being dragged has files in it
        files: Cell<bool>,
    }

    impl Target {
        fn tell(&self, kind: &'static str, paths: Vec<String>) {
            let _ = self.app.emit_to(LABEL, "island:files", FileDrag { kind, paths });
        }
    }

    fn paths_in(data: Ref<'_, IDataObject>) -> Vec<String> {
        let Some(data) = data.as_ref() else { return Vec::new() };
        let format = FORMATETC {
            cfFormat: CF_HDROP.0,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: TYMED_HGLOBAL.0 as u32,
        };
        let Ok(mut medium) = (unsafe { data.GetData(&format) }) else { return Vec::new() };
        let mut out = Vec::new();
        unsafe {
            let drop = HDROP(medium.u.hGlobal.0);
            for i in 0..DragQueryFileW(drop, u32::MAX, None) {
                let len = DragQueryFileW(drop, i, None) as usize;
                let mut buf = vec![0u16; len + 1];
                DragQueryFileW(drop, i, Some(&mut buf));
                out.push(String::from_utf16_lossy(&buf[..len]));
            }
            ReleaseStgMedium(&mut medium);
        }
        out
    }

    fn effect(files: bool) -> DROPEFFECT {
        if files { DROPEFFECT_COPY } else { DROPEFFECT_NONE }
    }

    impl IDropTarget_Impl for Target_Impl {
        fn DragEnter(&self, data: Ref<'_, IDataObject>, _: MODIFIERKEYS_FLAGS, _: &POINTL, out: *mut DROPEFFECT) -> Result<()> {
            let paths = paths_in(data);
            self.files.set(!paths.is_empty());
            unsafe { *out = effect(!paths.is_empty()) };
            if !paths.is_empty() {
                self.tell("enter", paths);
            }
            Ok(())
        }

        fn DragOver(&self, _: MODIFIERKEYS_FLAGS, _: &POINTL, out: *mut DROPEFFECT) -> Result<()> {
            unsafe { *out = effect(self.files.get()) };
            Ok(())
        }

        fn DragLeave(&self) -> Result<()> {
            if self.files.replace(false) {
                self.tell("leave", Vec::new());
            }
            Ok(())
        }

        fn Drop(&self, data: Ref<'_, IDataObject>, _: MODIFIERKEYS_FLAGS, _: &POINTL, out: *mut DROPEFFECT) -> Result<()> {
            self.files.set(false);
            let paths = paths_in(data);
            unsafe { *out = effect(!paths.is_empty()) };
            self.tell(if paths.is_empty() { "leave" } else { "drop" }, paths);
            Ok(())
        }
    }

    /// While files are carried over the island, its webview is switched off
    /// for input. The webview's own windows live in the browser process and
    /// turn external drops away, and a drag is offered to the first window
    /// under the pointer that takes drops; a disabled window is passed over,
    /// so the drag reaches the island's own window and the target on it.
    pub fn shield(win: &tauri::WebviewWindow, on: bool) {
        use windows::Win32::UI::Input::KeyboardAndMouse::EnableWindow;
        use windows::Win32::UI::WindowsAndMessaging::{GetWindow, GW_CHILD, GW_HWNDNEXT};
        let Ok(top) = win.hwnd().map(|h| HWND(h.0 as _)) else { return };
        let me = unsafe { GetCurrentProcessId() };
        let mut child = unsafe { GetWindow(top, GW_CHILD) }.ok();
        while let Some(h) = child {
            let mut pid = 0;
            unsafe { GetWindowThreadProcessId(h, Some(&mut pid)) };
            if pid == me {
                let _ = unsafe { EnableWindow(h, !on) };
            }
            child = unsafe { GetWindow(h, GW_HWNDNEXT) }.ok();
        }
    }

    /// Put the island's drop target on its window and on every child window
    /// this process owns. Runs on the window's own thread, where OLE lives.
    pub fn install(app: &AppHandle) {
        let Some(win) = app.get_webview_window(LABEL) else { return };
        // Tauri's window handle comes from its own copy of the windows crate
        let Ok(top) = win.hwnd().map(|h| HWND(h.0 as _)) else { return };
        let target: IDropTarget = Target { app: app.clone(), files: Cell::new(false) }.into();
        let mut windows = vec![top];
        unsafe extern "system" fn collect(h: HWND, list: LPARAM) -> BOOL {
            unsafe { (*(list.0 as *mut Vec<HWND>)).push(h) };
            true.into()
        }
        unsafe {
            let _ = EnumChildWindows(Some(top), Some(collect), LPARAM(&mut windows as *mut _ as isize));
        }
        let me = unsafe { GetCurrentProcessId() };
        for h in windows {
            let mut pid = 0;
            unsafe { GetWindowThreadProcessId(h, Some(&mut pid)) };
            if pid != me {
                continue;
            }
            unsafe {
                let _ = RevokeDragDrop(h);
                let _ = RegisterDragDrop(h, &target);
            }
        }
    }
}

#[cfg(not(windows))]
mod drops {
    pub fn install(_app: &tauri::AppHandle) {}
    pub fn shield(_win: &tauri::WebviewWindow, _on: bool) {}
}

/// The button that clicks, whichever physical one that is on this mouse.
#[cfg(windows)]
fn primary_button_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SWAPBUTTON};
    // GetAsyncKeyState reads the physical buttons
    let key = if unsafe { GetSystemMetrics(SM_SWAPBUTTON) } != 0 { VK_RBUTTON } else { VK_LBUTTON };
    (unsafe { GetAsyncKeyState(key.0 as i32) } as u16 & 0x8000) != 0
}

#[cfg(not(windows))]
fn primary_button_down() -> bool {
    false
}

/// Windows' own "do not disturb" signal: a full-screen app, a Direct3D game or
/// presentation mode. The same check the shell uses before showing a toast.
#[cfg(windows)]
fn fullscreen_app_in_front() -> bool {
    use windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE,
        QUNS_RUNNING_D3D_FULL_SCREEN,
    };
    #[allow(unused_unsafe)]
    let state = unsafe { SHQueryUserNotificationState() };
    matches!(state, Ok(s) if s == QUNS_BUSY || s == QUNS_RUNNING_D3D_FULL_SCREEN || s == QUNS_PRESENTATION_MODE)
}

#[cfg(not(windows))]
fn fullscreen_app_in_front() -> bool {
    false
}

/* ------------------------------------------------- what is using the mic */

/// Which apps are using the microphone and the camera right now, by name.
#[derive(serde::Serialize, Clone, PartialEq, Default)]
struct Privacy {
    mic: Vec<String>,
    camera: Vec<String>,
}

/// Windows records every app's use of the mic and camera under
/// CapabilityAccessManager: an app whose last use has a start time but no
/// stop time is using it now. Same source as the taskbar's privacy icon.
#[cfg(windows)]
fn privacy_now() -> Privacy {
    let mut mic = in_use("microphone");
    // our own recording is no news
    if crate::rec::using_mic() {
        let own = std::env::current_exe().ok();
        let own = own.as_deref().and_then(|p| p.file_stem()).map(|s| s.to_string_lossy().into_owned());
        mic.retain(|a| Some(a.as_str()) != own.as_deref());
    }
    Privacy {
        mic,
        camera: in_use("webcam"),
    }
}

#[cfg(not(windows))]
fn privacy_now() -> Privacy {
    Privacy::default()
}

#[cfg(windows)]
fn in_use(capability: &str) -> Vec<String> {
    use windows::Win32::System::Registry::HKEY_CURRENT_USER;
    let base = format!(
        r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\{capability}"
    );
    let mut out = Vec::new();
    scan(HKEY_CURRENT_USER, &base, &mut out);
    out.sort();
    out.dedup();
    out
}

#[cfg(windows)]
fn scan(root: windows::Win32::System::Registry::HKEY, path: &str, out: &mut Vec<String>) {
    use windows::core::{HSTRING, PWSTR};
    use windows::Win32::System::Registry::{RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, HKEY, KEY_READ};

    let mut key = HKEY::default();
    unsafe {
        if RegOpenKeyExW(root, &HSTRING::from(path), Some(0), KEY_READ, &mut key).is_err() {
            return;
        }
        let mut i = 0u32;
        loop {
            let mut name = [0u16; 512];
            let mut len = name.len() as u32;
            let r = RegEnumKeyExW(key, i, Some(PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None);
            if r.is_err() {
                break;
            }
            i += 1;
            let sub = String::from_utf16_lossy(&name[..len as usize]);
            let full = format!(r"{path}\{sub}");
            if sub == "NonPackaged" {
                scan(root, &full, out);
                continue;
            }
            let start = qword(root, &full, "LastUsedTimeStart").unwrap_or(0);
            let stop = qword(root, &full, "LastUsedTimeStop").unwrap_or(1);
            if start > 0 && stop == 0 {
                out.push(app_name(&sub));
            }
        }
        let _ = RegCloseKey(key);
    }
}

#[cfg(windows)]
fn qword(root: windows::Win32::System::Registry::HKEY, path: &str, value: &str) -> Option<u64> {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{RegGetValueW, RRF_RT_REG_QWORD};
    let mut data: u64 = 0;
    let mut size = std::mem::size_of::<u64>() as u32;
    let r = unsafe {
        RegGetValueW(
            root,
            &HSTRING::from(path),
            &HSTRING::from(value),
            RRF_RT_REG_QWORD,
            None,
            Some(&mut data as *mut u64 as *mut core::ffi::c_void),
            Some(&mut size),
        )
    };
    if r.is_err() {
        return None;
    }
    Some(data)
}

/// "C:#Program Files#Zoom#bin#Zoom.exe" -> "Zoom";
/// "Microsoft.WindowsCamera_8wekyb3d8bbwe" -> "WindowsCamera".
#[cfg(windows)]
fn app_name(key: &str) -> String {
    let last = key.rsplit('#').next().unwrap_or(key);
    let last = last
        .strip_suffix(".exe")
        .or_else(|| last.strip_suffix(".EXE"))
        .unwrap_or(last);
    let last = last.split('_').next().unwrap_or(last);
    last.rsplit('.').next().unwrap_or(last).to_string()
}

/* ------------------------------------------------------------- caps lock */

#[cfg(windows)]
fn caps_lock_on() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, VK_CAPITAL};
    unsafe { GetKeyState(VK_CAPITAL.0 as i32) & 1 != 0 }
}

#[cfg(not(windows))]
fn caps_lock_on() -> bool {
    false
}

/* ------------------------------------------------------------- clipboard */

/// What was just copied, described for a pop-out.
#[derive(serde::Serialize, Clone)]
struct Clip {
    /// "text", "link", "image", "files" or "hidden" (marked private, or nothing we can show)
    kind: &'static str,
    /// a one-line preview of the text, or the first file's name
    text: Option<String>,
    /// characters of text, or how many files
    count: u32,
    /// an image's size in pixels
    width: u32,
    height: u32,
}

/// Watches the clipboard's change counter. A copy can bump it more than once
/// (emptied, then filled), so a change is only reported once the counter has
/// held still for a beat. The first reading is the baseline, so nothing that
/// was copied before the island came up ever pops out.
#[derive(Default)]
struct ClipWatch {
    seen: Option<u32>,
    pending: Option<u32>,
}

impl ClipWatch {
    fn poll(&mut self) -> Option<Clip> {
        if !CLIP_ON.load(Ordering::SeqCst) {
            *self = Self::default();
            return None;
        }
        let seq = clip_sequence();
        match self.seen {
            None => {
                self.seen = Some(seq);
                None
            }
            Some(s) if s == seq => {
                self.pending = None;
                None
            }
            Some(_) if self.pending == Some(seq) => {
                self.seen = Some(seq);
                self.pending = None;
                // text read off the screen announces itself
                if crate::clip::is_own_copy(seq) {
                    return None;
                }
                describe_clip()
            }
            Some(_) => {
                self.pending = Some(seq);
                None
            }
        }
    }
}

#[cfg(windows)]
fn clip_sequence() -> u32 {
    unsafe { windows::Win32::System::DataExchange::GetClipboardSequenceNumber() }
}

#[cfg(not(windows))]
fn clip_sequence() -> u32 {
    0
}

/// One line of at most `max` characters, whitespace squeezed.
#[cfg(windows)]
pub(crate) fn one_line(s: &str, max: usize) -> String {
    let flat = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() > max {
        let mut out: String = flat.chars().take(max - 1).collect();
        out.push('…');
        out
    } else {
        flat
    }
}

#[cfg(windows)]
fn describe_clip() -> Option<Clip> {
    use windows::core::w;
    use windows::Win32::System::DataExchange::{
        CountClipboardFormats, IsClipboardFormatAvailable, RegisterClipboardFormatW,
    };

    const CF_BITMAP: u32 = 2;
    const CF_DIB: u32 = 8;
    const CF_UNICODETEXT: u32 = 13;
    const CF_HDROP: u32 = 15;
    const CF_DIBV5: u32 = 17;

    let has = |f: u32| f != 0 && unsafe { IsClipboardFormatAvailable(f) }.is_ok();
    let clip = |kind, text, count, width, height| Clip { kind, text, count, width, height };

    // emptied, not copied
    if unsafe { CountClipboardFormats() } == 0 {
        return None;
    }

    // Password managers mark what they copy so clipboard watchers leave it
    // alone: say that something was copied, never what.
    let private = unsafe {
        [
            RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing")),
            RegisterClipboardFormatW(w!("Clipboard Viewer Ignore")),
            RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory")),
        ]
    };
    if private.iter().any(|&f| has(f)) {
        return Some(clip("hidden", None, 0, 0, 0));
    }

    if has(CF_HDROP) {
        if let Some((count, first)) = with_clipboard(|| dropped_files(CF_HDROP)).flatten() {
            return Some(clip("files", Some(first), count, 0, 0));
        }
    }
    if has(CF_UNICODETEXT) {
        if let Some(t) = crate::ai::clip::read() {
            let trimmed = t.trim();
            let link = !trimmed.contains(char::is_whitespace)
                && (trimmed.starts_with("http://") || trimmed.starts_with("https://"));
            return Some(clip(
                if link { "link" } else { "text" },
                Some(one_line(trimmed, 90)),
                trimmed.chars().count() as u32,
                0,
                0,
            ));
        }
    }
    if has(CF_DIB) || has(CF_DIBV5) || has(CF_BITMAP) {
        let (w, h) = with_clipboard(|| dib_size(CF_DIB)).flatten().unwrap_or((0, 0));
        return Some(clip("image", None, 0, w, h));
    }
    Some(clip("hidden", None, 0, 0, 0))
}

#[cfg(not(windows))]
fn describe_clip() -> Option<Clip> {
    None
}

/// Run `f` with the clipboard open. The app that just copied may still be
/// holding it, so try a few times before giving up.
#[cfg(windows)]
fn with_clipboard<T>(f: impl FnOnce() -> T) -> Option<T> {
    use windows::Win32::System::DataExchange::{CloseClipboard, OpenClipboard};
    for _ in 0..5 {
        if unsafe { OpenClipboard(None) }.is_ok() {
            let out = f();
            let _ = unsafe { CloseClipboard() };
            return Some(out);
        }
        std::thread::sleep(Duration::from_millis(15));
    }
    None
}

/// How many files were copied, and the first one's name.
#[cfg(windows)]
fn dropped_files(format: u32) -> Option<(u32, String)> {
    use windows::Win32::System::DataExchange::GetClipboardData;
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
    unsafe {
        let h = GetClipboardData(format).ok()?;
        let drop = HDROP(h.0);
        let count = DragQueryFileW(drop, u32::MAX, None);
        if count == 0 {
            return None;
        }
        let mut buf = [0u16; 1024];
        let len = DragQueryFileW(drop, 0, Some(&mut buf)) as usize;
        let path = String::from_utf16_lossy(&buf[..len.min(buf.len())]);
        let name = path.rsplit(['\\', '/']).next().unwrap_or(&path).to_string();
        Some((count, name))
    }
}

/// An image's width and height, from its bitmap header.
#[cfg(windows)]
fn dib_size(format: u32) -> Option<(u32, u32)> {
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::DataExchange::GetClipboardData;
    use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};
    unsafe {
        let h = GetClipboardData(format).ok()?;
        let g = HGLOBAL(h.0);
        let p = GlobalLock(g) as *const u8;
        if p.is_null() {
            return None;
        }
        // BITMAPINFOHEADER: biWidth at 4, biHeight at 8 (negative when top-down)
        let w = std::ptr::read_unaligned(p.add(4) as *const i32);
        let h = std::ptr::read_unaligned(p.add(8) as *const i32);
        let _ = GlobalUnlock(g);
        Some((w.unsigned_abs(), h.unsigned_abs()))
    }
}

/* ---------------------------------------------------------------- volume */

/// Keeps one volume handle on the watcher thread, re-resolved now and then so
/// a change of default device (headphones plugged in) is picked up.
#[derive(Default)]
struct VolumeProbe {
    #[cfg(windows)]
    ep: Option<windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume>,
}

impl VolumeProbe {
    fn read(&mut self, refresh: bool) -> Option<crate::audio::Volume> {
        #[cfg(windows)]
        {
            if refresh || self.ep.is_none() {
                self.ep = crate::audio::native::endpoint().ok();
            }
            let v = crate::audio::native::read(self.ep.as_ref()?);
            if v.is_err() {
                self.ep = None;
            }
            v.ok()
        }
        #[cfg(not(windows))]
        {
            let _ = refresh;
            None
        }
    }
}

/// The microphones' volume handles, listed again now and then so one that is
/// plugged in or out is noticed.
#[derive(Default)]
struct MicProbe {
    #[cfg(windows)]
    mics: Option<crate::audio::native::Mics>,
}

impl MicProbe {
    fn read(&mut self, refresh: bool) -> crate::audio::Mic {
        #[cfg(windows)]
        {
            use crate::audio::native;
            if refresh || self.mics.is_none() {
                if let Ok(now) = native::mics() {
                    if let Some(known) = &self.mics {
                        native::mute_newcomers(known, &now);
                    }
                    self.mics = Some(now);
                }
            }
            self.mics.as_deref().map(native::mic_state).unwrap_or_default()
        }
        #[cfg(not(windows))]
        {
            let _ = refresh;
            Default::default()
        }
    }
}
