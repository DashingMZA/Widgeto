//! Quick Launch and startup apps: what is installed, what each target looks
//! like, and opening it.
//!
//! Icons are handed to the webviews as data URLs. The content policy only lets
//! images come from the app itself, which is exactly why the favicons the
//! launcher used to load straight from the web never showed up — and an app's
//! icon is not on the web at all, it has to come from the shell.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::data::client;
use crate::system::{base64, image_mime};

/// Something the launcher can open: a site, a file, a folder or an app.
#[derive(Clone, Serialize, Deserialize)]
pub struct Target {
    pub name: String,
    pub url: String,
}

/// The prefix that opens an entry of the Start menu's "All apps" list. It
/// covers classic programs and Store apps alike.
const APPS_FOLDER: &str = "shell:AppsFolder\\";

/* ------------------------------------------------------------- shell thread */

// Shell items want a single-threaded apartment. Tauri's blocking pool threads
// are shared with the audio code, which joins them to the multi-threaded one,
// so every shell call goes through one thread of its own instead.

type Job = Box<dyn FnOnce() + Send>;

fn shell_thread() -> &'static Mutex<std::sync::mpsc::Sender<Job>> {
    static TX: OnceLock<Mutex<std::sync::mpsc::Sender<Job>>> = OnceLock::new();
    TX.get_or_init(|| {
        let (tx, rx) = std::sync::mpsc::channel::<Job>();
        std::thread::Builder::new()
            .name("widgeto-shell".into())
            .spawn(move || {
                init_sta();
                for job in rx {
                    job();
                }
            })
            .expect("shell thread");
        Mutex::new(tx)
    })
}

/// Runs `f` on the shell thread and waits for it, without holding up the
/// async runtime while it does.
pub(crate) async fn on_shell<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (tx, rx) = std::sync::mpsc::channel();
        shell_thread()
            .lock()
            .map_err(|_| "shell thread poisoned".to_string())?
            .send(Box::new(move || {
                let _ = tx.send(f());
            }))
            .map_err(|_| "shell thread gone".to_string())?;
        rx.recv().map_err(|_| "shell job dropped".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn init_sta() {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE};
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
    }
}

/* ----------------------------------------------------------- installed apps */

/// Every app in the Start menu's "All apps" list, sorted by name.
#[tauri::command]
pub async fn installed_apps() -> Result<Vec<Target>, String> {
    static CACHE: OnceLock<Mutex<Option<(std::time::Instant, Vec<Target>)>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(None));
    if let Some((at, list)) = cache.lock().ok().and_then(|c| c.clone()) {
        // apps come and go rarely; a minute is plenty to make reopening the
        // picker instant without missing something just installed
        if at.elapsed() < Duration::from_secs(60) {
            return Ok(list);
        }
    }
    let list = on_shell(list_apps).await??;
    if let Ok(mut c) = cache.lock() {
        *c = Some((std::time::Instant::now(), list.clone()));
    }
    Ok(list)
}

#[cfg(windows)]
fn list_apps() -> Result<Vec<Target>, String> {
    use windows::core::w;
    use windows::Win32::UI::Shell::{
        BHID_EnumItems, IEnumShellItems, IShellItem, SHCreateItemFromParsingName, SIGDN_NORMALDISPLAY,
        SIGDN_PARENTRELATIVEPARSING,
    };

    // the readme, licence and uninstaller links an installer drops next to
    // its program are not apps anyone wants to launch from here
    const NOT_APPS: [&str; 9] = [".txt", ".chm", ".pdf", ".htm", ".html", ".url", ".rtf", ".md", ".ini"];

    let mut out: Vec<Target> = Vec::new();
    unsafe {
        let folder: IShellItem =
            SHCreateItemFromParsingName(w!("shell:AppsFolder"), None).map_err(|e| e.to_string())?;
        let items: IEnumShellItems = folder
            .BindToHandler(None, &BHID_EnumItems)
            .map_err(|e| e.to_string())?;

        loop {
            let mut slot = [None];
            let mut fetched = 0u32;
            if items.Next(&mut slot, Some(&mut fetched)).is_err() || fetched == 0 {
                break;
            }
            let Some(item) = slot[0].take() else { break };
            let (Some(name), Some(id)) = (
                display_name(&item, SIGDN_NORMALDISPLAY),
                display_name(&item, SIGDN_PARENTRELATIVEPARSING),
            ) else {
                continue;
            };
            let lower_id = id.to_ascii_lowercase();
            let lower_name = name.to_lowercase();
            if NOT_APPS.iter().any(|ext| lower_id.ends_with(ext))
                || lower_id.starts_with("http://")
                || lower_id.starts_with("https://")
                || lower_name.starts_with("uninstall")
                || lower_name.contains("uninstall ")
            {
                continue;
            }
            out.push(Target { name, url: format!("{APPS_FOLDER}{id}") });
        }
    }

    out.sort_by_key(|t| t.name.to_lowercase());
    out.dedup_by(|a, b| a.url == b.url);
    Ok(out)
}

#[cfg(windows)]
unsafe fn display_name(
    item: &windows::Win32::UI::Shell::IShellItem,
    kind: windows::Win32::UI::Shell::SIGDN,
) -> Option<String> {
    use windows::Win32::System::Com::CoTaskMemFree;
    unsafe {
        let p = item.GetDisplayName(kind).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const _));
        s.filter(|s| !s.trim().is_empty())
    }
}

#[cfg(not(windows))]
fn list_apps() -> Result<Vec<Target>, String> {
    Ok(Vec::new())
}

/* -------------------------------------------------------------------- icons */

/// Icons kept for the session, misses included so a dead link is asked once.
fn icons() -> &'static Mutex<HashMap<String, Option<String>>> {
    static ICONS: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    ICONS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// A target's icon as a data URL: the site's favicon, or the icon Windows
/// shows for the app, file or folder. None when there is nothing better than
/// the launcher's own glyph.
#[tauri::command]
pub async fn launch_icon(target: String) -> Result<Option<String>, String> {
    let t = target.trim().to_string();
    if t.is_empty() {
        return Ok(None);
    }
    if let Some(hit) = icons().lock().ok().and_then(|m| m.get(&t).cloned()) {
        return Ok(hit);
    }

    let icon = if let Some(host) = web_host(&t) {
        favicon(&host).await
    } else if is_shell_target(&t) {
        let path = t.clone();
        on_shell(move || shell_icon(&path, 64)).await.ok().flatten()
    } else {
        None
    };

    if let Ok(mut m) = icons().lock() {
        if m.len() >= 500 {
            m.clear();
        }
        m.insert(t, icon.clone());
    }
    Ok(icon)
}

fn web_host(t: &str) -> Option<String> {
    let rest = t
        .strip_prefix("https://")
        .or_else(|| t.strip_prefix("http://"))?;
    let host = rest.split(['/', '?', '#']).next()?.rsplit('@').next()?;
    let host = host.split(':').next()?.to_ascii_lowercase();
    (!host.is_empty()).then_some(host)
}

/// Apps, files and folders — anything the shell can give an icon for.
fn is_shell_target(t: &str) -> bool {
    // `get`, since the prefix's length can land inside a letter of another script
    let is_app = t
        .get(..APPS_FOLDER.len())
        .is_some_and(|p| p.eq_ignore_ascii_case(APPS_FOLDER));
    if is_app && t.len() > APPS_FOLDER.len() {
        return true;
    }
    let p = std::path::Path::new(t);
    p.is_absolute() && p.exists()
}

async fn favicon(host: &str) -> Option<String> {
    /// an icon is a few kilobytes; anything past this is not one
    const MAX: usize = 256 * 1024;
    let sources = [
        format!("https://www.google.com/s2/favicons?sz=64&domain={host}"),
        format!("https://icons.duckduckgo.com/ip3/{host}.ico"),
    ];
    for url in sources {
        let Ok(res) = client().get(&url).timeout(Duration::from_secs(6)).send().await else {
            continue;
        };
        // Google answers an unknown site with its generic globe and a 404,
        // which is worse than the launcher's own glyph
        if !res.status().is_success() {
            continue;
        }
        let declared = res
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_ascii_lowercase();
        let Ok(bytes) = res.bytes().await else { continue };
        if bytes.is_empty() || bytes.len() > MAX {
            continue;
        }
        if let Some(mime) = image_mime(&bytes, &declared) {
            return Some(format!("data:{mime};base64,{}", base64(&bytes)));
        }
    }
    None
}

/// The shell's own icon for an app, file or folder, as a PNG data URL.
#[cfg(windows)]
fn shell_icon(target: &str, size: i32) -> Option<String> {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::DeleteObject;
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK, SIIGBF_ICONONLY,
    };

    unsafe {
        let factory: IShellItemImageFactory =
            SHCreateItemFromParsingName(&HSTRING::from(target), None).ok()?;
        let bmp = factory
            .GetImage(SIZE { cx: size, cy: size }, SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK)
            .ok()?;
        let png = bitmap_to_png(bmp);
        let _ = DeleteObject(bmp.into());
        png.map(|bytes| format!("data:image/png;base64,{}", base64(&bytes)))
    }
}

#[cfg(not(windows))]
fn shell_icon(_target: &str, _size: i32) -> Option<String> {
    None
}

/// Reads a 32-bit shell bitmap out as straight-alpha RGBA and encodes it.
#[cfg(windows)]
unsafe fn bitmap_to_png(bmp: windows::Win32::Graphics::Gdi::HBITMAP) -> Option<Vec<u8>> {
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, GetDIBits, GetObjectW, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        DIB_RGB_COLORS,
    };

    unsafe {
        let mut info = BITMAP::default();
        if GetObjectW(bmp.into(), size_of::<BITMAP>() as i32, Some(&mut info as *mut _ as *mut _)) == 0 {
            return None;
        }
        let (w, h) = (info.bmWidth, info.bmHeight.abs());
        if w <= 0 || h <= 0 || w > 512 || h > 512 {
            return None;
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                // negative: rows top to bottom, the order PNG wants them in
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut px = vec![0u8; (w * h * 4) as usize];
        let dc = CreateCompatibleDC(None);
        let lines = GetDIBits(dc, bmp, 0, h as u32, Some(px.as_mut_ptr().cast()), &mut bmi, DIB_RGB_COLORS);
        let _ = DeleteDC(dc);
        if lines == 0 {
            return None;
        }

        // An icon without an alpha channel comes back with every alpha at 0,
        // which would encode as fully transparent; those are opaque.
        let has_alpha = px.chunks_exact(4).any(|p| p[3] != 0);
        for p in px.chunks_exact_mut(4) {
            let (b, g, r, a) = (p[0], p[1], p[2], if has_alpha { p[3] } else { 255 });
            // the shell hands back premultiplied colour
            let un = |c: u8| -> u8 {
                if !has_alpha || a == 0 || a == 255 {
                    c
                } else {
                    ((c as u32 * 255 + a as u32 / 2) / a as u32).min(255) as u8
                }
            };
            p[0] = un(r);
            p[1] = un(g);
            p[2] = un(b);
            p[3] = a;
        }

        let mut out = Vec::new();
        {
            let mut enc = png::Encoder::new(&mut out, w as u32, h as u32);
            enc.set_color(png::ColorType::Rgba);
            enc.set_depth(png::BitDepth::Eight);
            let mut writer = enc.write_header().ok()?;
            writer.write_image_data(&px).ok()?;
        }
        Some(out)
    }
}

/* ------------------------------------------------------------------ opening */

/// Opens a URL, a file, a folder, an installed app or an executable.
#[tauri::command]
pub async fn launch(target: String) -> Result<(), String> {
    let t = target.trim().to_string();
    if t.is_empty() {
        return Err("nothing to launch".into());
    }
    // its own short-lived thread rather than the shell thread, so a launch
    // never waits behind a picker full of icons
    tauri::async_runtime::spawn_blocking(move || {
        init_sta();
        open(&t)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Hands the target to the shell, which knows what to do with every kind:
/// a web link, a document, a folder, an `shell:AppsFolder\…` entry, an
/// `app://` protocol or a bare command on the PATH.
#[cfg(windows)]
fn open(target: &str) -> Result<(), String> {
    use windows::core::{w, HSTRING};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let r = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(target), None, None, SW_SHOWNORMAL) };
    // anything at or below 32 is an error code
    if r.0 as isize > 32 {
        return Ok(());
    }

    // `start` resolves a few things ShellExecute will not, such as an app
    // alias; it is the fallback rather than the first try because cmd reads
    // `&` and `^` in a target as its own syntax
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    std::process::Command::new("cmd")
        .args(["/C", "start", "", target])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(not(windows))]
fn open(target: &str) -> Result<(), String> {
    let opener = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    std::process::Command::new(opener)
        .arg(target)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/* ------------------------------------------------------------- startup apps */

/// The list the settings screen keeps, mirrored to disk so the login launch
/// can start it without waiting for any webview to load.
#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartupList {
    apps: Vec<Target>,
    /// pause between one app and the next, in seconds
    gap_sec: f64,
}

fn startup_list_path() -> Option<std::path::PathBuf> {
    crate::early_prefs_path().map(|p| p.with_file_name("startup-apps.json"))
}

/// Mirror of the startup apps, written whenever the list changes.
#[tauri::command]
pub fn set_startup_apps(apps: Vec<Target>, gap_sec: f64) -> Result<(), String> {
    let path = startup_list_path().ok_or("no config dir")?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let body = serde_json::to_string(&StartupList { apps, gap_sec }).map_err(|e| e.to_string())?;
    std::fs::write(path, body).map_err(|e| e.to_string())
}

/// Opens the startup apps now, in order — the settings screen's "Try it".
#[tauri::command]
pub fn run_startup_apps_now() {
    start_sequence(Duration::ZERO);
}

/// Called once when Windows launched us at login.
pub fn run_startup_apps_at_login() {
    // give Explorer and the tray a moment to come up first; programs started
    // the instant the desktop appears tend to open behind it or not at all
    start_sequence(Duration::from_secs(3));
}

fn start_sequence(first_wait: Duration) {
    let Some(list) = startup_list_path()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str::<StartupList>(&s).ok())
    else {
        return;
    };
    if list.apps.is_empty() {
        return;
    }
    let gap = Duration::from_secs_f64(list.gap_sec.clamp(0.0, 120.0));
    let _ = std::thread::Builder::new()
        .name("widgeto-startup-apps".into())
        .spawn(move || {
            init_sta();
            std::thread::sleep(first_wait);
            for (i, app) in list.apps.iter().enumerate() {
                if i > 0 {
                    std::thread::sleep(gap);
                }
                let _ = open(app.url.trim());
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn web_host_strips_scheme_path_port_and_credentials() {
        assert_eq!(web_host("https://mail.google.com/u/0/").as_deref(), Some("mail.google.com"));
        assert_eq!(web_host("http://user@Example.com:8080?q=1").as_deref(), Some("example.com"));
        assert_eq!(web_host(r"C:\Apps\tool.exe"), None);
        assert_eq!(web_host(r"shell:AppsFolder\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App"), None);
    }

    #[test]
    fn a_path_in_another_script_is_not_cut_mid_letter() {
        assert!(is_shell_target(&format!("{APPS_FOLDER}Some.App")));
        for pad in 0..4 {
            let path = format!("{}{}", "x".repeat(pad), "پوشه من ".repeat(6));
            assert!(!is_shell_target(&path));
        }
    }

    #[tokio::test]
    #[ignore = "reads this machine's Start menu"]
    async fn lists_installed_apps_with_icons() {
        let apps = installed_apps().await.expect("apps");
        println!("{} apps, e.g. {:?}", apps.len(), apps.iter().take(5).map(|a| &a.name).collect::<Vec<_>>());
        assert!(!apps.is_empty());
        assert!(apps.iter().all(|a| a.url.starts_with(APPS_FOLDER)));

        let mut with_icon = 0;
        for a in apps.iter().take(15) {
            let icon = launch_icon(a.url.clone()).await.expect("icon");
            if let Some(i) = &icon {
                assert!(i.starts_with("data:image/png;base64,iVBOR"));
                with_icon += 1;
            }
        }
        println!("{with_icon}/15 have an icon");
        assert!(with_icon > 10);
    }

    #[tokio::test]
    #[ignore = "needs network"]
    async fn fetches_a_favicon() {
        let icon = launch_icon("https://github.com".into()).await.expect("icon");
        assert!(icon.is_some_and(|i| i.starts_with("data:image/")));
    }
}
