//! Screenshots and recordings: where they are saved, and the short list of
//! recent ones.
//!
//! Pages only ever name an item by its id. A path never comes back from a
//! page, so nothing here can be pointed at a file Widgeto did not make.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

/// How many the list remembers; the files themselves are never removed.
const KEEP: usize = 50;

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Shot,
    Video,
    Voice,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: u32,
    pub kind: Kind,
    pub name: String,
    path: PathBuf,
    /// Unix milliseconds
    at: u64,
    bytes: u64,
    /// pixels; 0 for sound
    w: u32,
    h: u32,
    /// seconds; 0 for a picture
    secs: f64,
}

/// What a page is told about one: everything but where it is.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    id: u32,
    kind: Kind,
    name: String,
    at: u64,
    bytes: u64,
    w: u32,
    h: u32,
    secs: f64,
}

impl From<&Item> for Shown {
    fn from(i: &Item) -> Self {
        Shown {
            id: i.id,
            kind: i.kind,
            name: i.name.clone(),
            at: i.at,
            bytes: i.bytes,
            w: i.w,
            h: i.h,
            secs: i.secs,
        }
    }
}

/* ------------------------------------------------------------------ store */

fn items() -> &'static Mutex<Option<Vec<Item>>> {
    static L: OnceLock<Mutex<Option<Vec<Item>>>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(None))
}

fn store_path(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join("captures.json"))
}

/// Runs `f` on the list, reading it from disk the first time, and writes it
/// back when `f` says it changed something.
fn with<T>(app: &AppHandle, f: impl FnOnce(&mut Vec<Item>) -> (T, bool)) -> T {
    let mut guard = items().lock().unwrap_or_else(|e| e.into_inner());
    let list = guard.get_or_insert_with(|| {
        store_path(app)
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    });
    let (out, changed) = f(list);
    if changed {
        if let (Some(path), Ok(body)) = (store_path(app), serde_json::to_string(list)) {
            let _ = std::fs::write(path, body);
        }
    }
    out
}

/// The library changed: every page showing it reads it again.
fn announce(app: &AppHandle) {
    let _ = app.emit("library:changed", ());
}

/// The last id handed out. An id is never given twice while the app runs, so
/// a pop-out or an editor still holding a deleted one cannot reach a new file.
static LAST_ID: AtomicU32 = AtomicU32::new(0);

pub fn add(app: &AppHandle, kind: Kind, path: &Path, size: (u32, u32), secs: f64) -> Shown {
    let item = with(app, |list| {
        let highest = list.iter().map(|i| i.id).max().unwrap_or(0);
        let id = LAST_ID.fetch_max(highest, Ordering::SeqCst).max(highest) + 1;
        LAST_ID.store(id, Ordering::SeqCst);
        let item = Item {
            id,
            kind,
            name: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
            path: path.to_path_buf(),
            at: SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
            bytes: std::fs::metadata(path).map(|m| m.len()).unwrap_or(0),
            w: size.0,
            h: size.1,
            secs,
        };
        list.insert(0, item.clone());
        list.truncate(KEEP);
        (item, true)
    });
    announce(app);
    Shown::from(&item)
}

/// Where an item is, if it is ours and still there.
pub fn path_of(app: &AppHandle, id: u32) -> Option<PathBuf> {
    find(app, id).map(|i| i.path)
}

/// Where a screenshot is: the annotator works on pictures and nothing else.
pub fn shot_path_of(app: &AppHandle, id: u32) -> Option<PathBuf> {
    find(app, id).filter(|i| i.kind == Kind::Shot).map(|i| i.path)
}

fn find(app: &AppHandle, id: u32) -> Option<Item> {
    with(app, |list| (list.iter().find(|i| i.id == id).cloned(), false)).filter(|i| i.path.is_file())
}

/// The file behind an item was written again.
pub fn refresh(app: &AppHandle, id: u32, size: (u32, u32)) {
    with(app, |list| {
        if let Some(i) = list.iter_mut().find(|i| i.id == id) {
            i.bytes = std::fs::metadata(&i.path).map(|m| m.len()).unwrap_or(i.bytes);
            (i.w, i.h) = size;
        }
        ((), true)
    });
    announce(app);
}

/* ------------------------------------------------------------------ naming */

/// The folder to save into: the one that was chosen, or Widgeto's own under
/// Pictures, Videos or Music. Made if it is not there yet.
pub fn folder(app: &AppHandle, kind: Kind, chosen: Option<&str>) -> Result<PathBuf, String> {
    let dir = where_to(app, kind, chosen)?;
    std::fs::create_dir_all(&dir).map_err(|_| "folder".to_string())?;
    Ok(dir)
}

/// Where that folder is, without making it.
fn where_to(app: &AppHandle, kind: Kind, chosen: Option<&str>) -> Result<PathBuf, String> {
    let dir = match chosen.map(str::trim).filter(|s| !s.is_empty()) {
        Some(dir) => PathBuf::from(dir),
        None => {
            let base = match kind {
                Kind::Shot => app.path().picture_dir(),
                Kind::Video => app.path().video_dir(),
                Kind::Voice => app.path().audio_dir(),
            };
            base.map_err(|e| e.to_string())?.join("Widgeto")
        }
    };
    if !dir.is_absolute() {
        return Err("folder".into());
    }
    Ok(dir)
}

/// A name nothing in `dir` has yet: "Screenshot 2026-01-31 154502.png", then
/// the same with (2), (3) and so on.
pub fn fresh(dir: &Path, what: &str, ext: &str) -> PathBuf {
    let stamp = local_stamp();
    numbered(dir, &format!("{what} {stamp}"), ext)
}

fn numbered(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let mut path = dir.join(format!("{stem}.{ext}"));
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem} ({n}).{ext}"));
        n += 1;
    }
    path
}

#[cfg(windows)]
fn local_stamp() -> String {
    let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    format!(
        "{:04}-{:02}-{:02} {:02}{:02}{:02}",
        t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond
    )
}

#[cfg(not(windows))]
fn local_stamp() -> String {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0).to_string()
}

/// What can be a file's name: what was typed, without the characters Windows
/// refuses, or `None` when nothing is left.
fn clean_name(typed: &str) -> Option<String> {
    let name: String = typed
        .chars()
        .filter(|c| !c.is_control() && !r#"<>:"/\|?*"#.contains(*c))
        .take(120)
        .collect();
    let name = name.trim().trim_end_matches('.').trim_end().to_string();
    // names Windows keeps for devices, with or without an extension
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    let device = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.ends_with(|c: char| c.is_ascii_digit()));
    (!name.is_empty() && !device).then_some(name)
}

/* ---------------------------------------------------------------- commands */

async fn off_main<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/// The recent ones, newest first, without any whose file is gone.
#[tauri::command]
pub async fn library_list(app: AppHandle) -> Result<Vec<Shown>, String> {
    off_main(move || {
        Ok(with(&app, |list| {
            let before = list.len();
            list.retain(|i| i.path.is_file());
            (list.iter().map(Shown::from).collect(), list.len() != before)
        }))
    })
    .await
}

/// Open it in whatever app Windows opens such a file with.
#[tauri::command]
pub async fn library_open(app: AppHandle, id: u32) -> Result<(), String> {
    let path = path_of(&app, id).ok_or("gone")?;
    crate::apps::launch(path.to_string_lossy().into_owned()).await
}

/// Show it in its folder.
#[tauri::command]
pub async fn library_reveal(app: AppHandle, id: u32) -> Result<(), String> {
    let path = path_of(&app, id).ok_or("gone")?;
    crate::apps::on_shell(move || native::reveal(&path)).await?
}

/// Put it on the clipboard: a picture as a picture, anything else as a file.
#[tauri::command]
pub async fn library_copy(app: AppHandle, window: tauri::WebviewWindow, id: u32) -> Result<(), String> {
    let item = find(&app, id).ok_or("gone")?;
    let owner = crate::clip::owner_of(&window);
    off_main(move || {
        let done = if item.kind == Kind::Shot {
            std::fs::read(&item.path)
                .ok()
                .and_then(|png| crate::shot::decode(&png).map(|image| (png, image)))
                .and_then(|(png, image)| crate::clip::picture(&image, &png, owner))
        } else {
            crate::clip::file(&item.path, owner)
        };
        done.ok_or_else(|| "failed".into())
    })
    .await
}

/// Give it another name, keeping its extension.
#[tauri::command]
pub async fn library_rename(app: AppHandle, id: u32, name: String) -> Result<Shown, String> {
    off_main(move || {
        let item = find(&app, id).ok_or("gone")?;
        let ext = item.path.extension().map(|e| e.to_string_lossy().into_owned()).unwrap_or_default();
        let typed = name.strip_suffix(&format!(".{ext}")).unwrap_or(&name);
        let stem = clean_name(typed).ok_or("name")?;
        let dir = item.path.parent().ok_or("gone")?;
        let wanted = dir.join(format!("{stem}.{ext}"));
        if wanted != item.path {
            let to = numbered(dir, &stem, &ext);
            std::fs::rename(&item.path, &to).map_err(|_| "failed".to_string())?;
            let shown = with(&app, |list| {
                let found = list.iter_mut().find(|i| i.id == id).map(|i| {
                    i.name = to.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                    i.path = to.clone();
                    Shown::from(&*i)
                });
                (found, true)
            });
            announce(&app);
            return shown.ok_or_else(|| "gone".into());
        }
        Ok(Shown::from(&item))
    })
    .await
}

/// Move it to the Recycle Bin.
#[tauri::command]
pub async fn library_trash(app: AppHandle, id: u32) -> Result<(), String> {
    let path = path_of(&app, id).ok_or("gone")?;
    crate::apps::on_shell(move || native::trash(&path)).await??;
    with(&app, |list| {
        list.retain(|i| i.id != id);
        ((), true)
    });
    announce(&app);
    Ok(())
}

/// The folder captures of a kind go to, for showing in settings. Looking does
/// not make it: that waits for the first capture.
#[tauri::command]
pub async fn library_folder(app: AppHandle, kind: Kind, chosen: Option<String>) -> Result<String, String> {
    off_main(move || where_to(&app, kind, chosen.as_deref()).map(|d| d.to_string_lossy().into_owned())).await
}

/// Open that folder.
#[tauri::command]
pub async fn library_open_folder(app: AppHandle, kind: Kind, chosen: Option<String>) -> Result<(), String> {
    let dir = folder(&app, kind, chosen.as_deref())?;
    crate::apps::launch(dir.to_string_lossy().into_owned()).await
}

#[cfg(windows)]
mod native {
    use std::path::Path;

    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::UI::Shell::Common::ITEMIDLIST;
    use windows::Win32::UI::Shell::{
        ILCreateFromPathW, ILFree, SHFileOperationW, SHOpenFolderAndSelectItems, FOF_ALLOWUNDO, FOF_NOCONFIRMATION,
        FOF_NOERRORUI, FOF_SILENT, FO_DELETE, SHFILEOPSTRUCTW,
    };

    pub fn reveal(path: &Path) -> Result<(), String> {
        unsafe {
            let id: *mut ITEMIDLIST = ILCreateFromPathW(&HSTRING::from(path.as_os_str()));
            if id.is_null() {
                return Err("gone".into());
            }
            let out = SHOpenFolderAndSelectItems(id, None, 0);
            ILFree(Some(id));
            out.map_err(|e| e.message())
        }
    }

    pub fn trash(path: &Path) -> Result<(), String> {
        // a list of paths, so it ends in an empty one
        let from: Vec<u16> = path.to_string_lossy().encode_utf16().chain([0, 0]).collect();
        let mut op = SHFILEOPSTRUCTW {
            wFunc: FO_DELETE,
            pFrom: PCWSTR(from.as_ptr()),
            fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT).0 as u16,
            ..Default::default()
        };
        let code = unsafe { SHFileOperationW(&mut op) };
        if code == 0 && !op.fAnyOperationsAborted.as_bool() {
            Ok(())
        } else {
            Err("failed".into())
        }
    }
}

#[cfg(not(windows))]
mod native {
    use std::path::Path;

    pub fn reveal(_path: &Path) -> Result<(), String> {
        Err("failed".into())
    }
    pub fn trash(_path: &Path) -> Result<(), String> {
        Err("failed".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn taken_names_get_a_number() {
        let dir = std::env::temp_dir().join(format!("widgeto-names-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(numbered(&dir, "Take", "wav"), dir.join("Take.wav"));
        std::fs::write(dir.join("Take.wav"), "").unwrap();
        std::fs::write(dir.join("Take (2).wav"), "").unwrap();
        assert_eq!(numbered(&dir, "Take", "wav"), dir.join("Take (3).wav"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn typed_names_become_safe_ones() {
        assert_eq!(clean_name("  Team call: part 1/2?  ").as_deref(), Some("Team call part 12"));
        assert_eq!(clean_name("..\\..\\evil").as_deref(), Some("....evil"));
        assert_eq!(clean_name("جلسه‌ی تیم").as_deref(), Some("جلسه‌ی تیم"));
        assert_eq!(clean_name("trailing..."), Some("trailing".into()));
        for bad in ["", "  ", "???", "nul", "COM1", "lpt9.txt"] {
            assert_eq!(clean_name(bad), None, "{bad:?}");
        }
    }
}
