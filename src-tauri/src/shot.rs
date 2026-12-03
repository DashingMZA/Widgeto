//! Screenshots: taken, put on the clipboard and saved, then handed to the
//! annotator if the user wants to draw on one.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::AppHandle;

use crate::library::{self, Kind, Shown};
use crate::screen::{self, Ask, Image, Mode, Picked, Why};

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum What {
    /// drag an area, or click a window
    Area,
    /// the monitor the pointer is on
    Screen,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShotRequest {
    what: What,
    /// seconds to wait first, for menus and hover states
    delay: u32,
    /// leave the island out of the picture
    hide_island: bool,
    /// where to save; None for the usual place
    folder: Option<String>,
    hint: String,
    rtl: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Taken {
    #[serde(flatten)]
    item: Shown,
    /// a small picture of it, as a data URL
    thumb: String,
    /// whether it also made it onto the clipboard
    copied: bool,
}

/// Take one. `None` when the user backs out, or an overlay is already up.
#[tauri::command]
pub async fn shot_take(
    app: AppHandle,
    window: tauri::WebviewWindow,
    req: ShotRequest,
) -> Result<Option<Taken>, String> {
    crate::ocr::run(window, move |owner| {
        if req.delay > 0 {
            std::thread::sleep(Duration::from_secs(req.delay.min(30) as u64));
        }
        let Some(guard) = screen::begin() else {
            return Ok(None);
        };
        let Some(image) = take(&app, &req)? else {
            return Ok(None);
        };
        drop(guard);
        let png = image.png().ok_or("failed")?;
        // even if the file cannot be written the picture is not lost
        let copied = crate::clip::picture(&image, &png, owner).is_some();
        let dir = library::folder(&app, Kind::Shot, req.folder.as_deref()).map_err(|_| "folder")?;
        let path = library::fresh(&dir, "Screenshot", "png");
        std::fs::write(&path, &png).map_err(|_| "folder")?;
        let item = library::add(&app, Kind::Shot, &path, (image.w as u32, image.h as u32), 0.0);
        let thumb = image.thumb(160).png().map(|p| data_url(&p)).unwrap_or_default();
        Ok(Some(Taken { item, thumb, copied }))
    })
    .await
}

fn take(app: &AppHandle, req: &ShotRequest) -> Result<Option<Image>, Why> {
    let _unseen = screen::unseen(app, req.hide_island);
    match req.what {
        What::Screen => {
            let m = screen::monitor_under_pointer().ok_or("failed")?;
            screen::grab(m.rect).map(Some)
        }
        What::Area => {
            let ask = Ask {
                mode: Mode::Area,
                hint: req.hint.clone(),
                rtl: req.rtl,
                skip: screen::island(app),
            };
            Ok(match screen::pick(&ask)? {
                Some(Picked::Place(_, image)) => Some(image),
                _ => None,
            })
        }
    }
}

fn data_url(png: &[u8]) -> String {
    format!("data:image/png;base64,{}", crate::system::base64(png))
}

/// PNG bytes back into a picture.
pub fn decode(bytes: &[u8]) -> Option<Image> {
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    // one kind of pixel to deal with: 8-bit, no palette
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().ok()?;
    let mut buf = vec![0; reader.output_buffer_size()];
    let info = reader.next_frame(&mut buf).ok()?;
    let step = info.color_type.samples();
    let mut px = Vec::with_capacity(info.width as usize * info.height as usize * 4);
    for p in buf[..info.buffer_size()].chunks_exact(step) {
        match step {
            1 | 2 => px.extend([p[0], p[0], p[0], 255]),
            _ => px.extend([p[2], p[1], p[0], 255]),
        }
    }
    Some(Image { w: info.width as usize, h: info.height as usize, px })
}

/// A small picture of a saved one, as a data URL.
#[tauri::command]
pub async fn shot_thumb(app: AppHandle, id: u32) -> Result<String, String> {
    let path = library::shot_path_of(&app, id).ok_or("gone")?;
    tauri::async_runtime::spawn_blocking(move || {
        let png = std::fs::read(path).map_err(|_| "gone")?;
        let image = decode(&png).ok_or("failed")?;
        Ok(image.thumb(160).png().map(|p| data_url(&p)).unwrap_or_default())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Read the text in a saved one, onto the clipboard.
#[tauri::command]
pub async fn shot_text(app: AppHandle, window: tauri::WebviewWindow, id: u32) -> Result<crate::ocr::Found, String> {
    let path = library::shot_path_of(&app, id).ok_or("gone")?;
    crate::ocr::run(window, move |owner| {
        let png = std::fs::read(path).map_err(|_| "failed")?;
        let image = decode(&png).ok_or("failed")?;
        crate::ocr::read_and_copy(&image, owner)
    })
    .await
}

/* --------------------------------------------------------------- annotator */

/// A saved screenshot's bytes, for the annotator to draw on.
#[tauri::command]
pub async fn shot_bytes(app: AppHandle, id: u32) -> Result<Response, String> {
    let path = library::shot_path_of(&app, id).ok_or("gone")?;
    let bytes = tauri::async_runtime::spawn_blocking(move || std::fs::read(path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    Ok(Response::new(bytes))
}

/// The annotator's picture comes as the raw body, the rest in headers.
fn edited(request: &Request<'_>) -> Result<(u32, Vec<u8>), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("failed".into());
    };
    let id = request
        .headers()
        .get("x-id")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or("failed")?;
    Ok((id, bytes.clone()))
}

/// Save what was drawn over the screenshot it was drawn on.
#[tauri::command]
pub async fn shot_save(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let (id, png) = edited(&request)?;
    let path = library::shot_path_of(&app, id).ok_or("gone")?;
    tauri::async_runtime::spawn_blocking(move || {
        // only ever a picture, and written beside the old one first so a
        // failure half-way leaves that one as it was
        let image = decode(&png).ok_or("failed")?;
        let part = path.with_extension("png.part");
        std::fs::write(&part, &png).map_err(|_| "folder")?;
        std::fs::rename(&part, &path).map_err(|_| "folder")?;
        library::refresh(&app, id, (image.w as u32, image.h as u32));
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Copy what was drawn, saved or not.
#[tauri::command]
pub async fn shot_copy(window: tauri::WebviewWindow, request: Request<'_>) -> Result<(), String> {
    let (_, png) = edited(&request)?;
    let owner = crate::clip::owner_of(&window);
    tauri::async_runtime::spawn_blocking(move || {
        let image = decode(&png).ok_or("failed")?;
        crate::clip::picture(&image, &png, owner).ok_or_else(|| "failed".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_saved_picture_reads_back_the_same() {
        let image = Image { w: 3, h: 2, px: (0..6u8).flat_map(|i| [i, i * 2, i * 3, 255]).collect() };
        let back = decode(&image.png().unwrap()).unwrap();
        assert_eq!((back.w, back.h), (3, 2));
        assert_eq!(back.px, image.px);
    }
}
