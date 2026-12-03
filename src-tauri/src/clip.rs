//! Putting things on the clipboard, and reading pictures off it.
//!
//! The island's watcher announces whatever is copied. What Widgeto copies
//! itself is announced by the page that asked for it, so those changes are
//! remembered here and the watcher leaves them alone.

use std::sync::atomic::{AtomicU32, Ordering};

/// The clipboard's change counter right after we wrote to it.
static OWN_COPY: AtomicU32 = AtomicU32::new(0);

/// Whether this clipboard change is something we just put there.
pub fn is_own_copy(sequence: u32) -> bool {
    OWN_COPY.load(Ordering::SeqCst) == sequence
}

/// Copies text, for pages that cannot reach the clipboard themselves: the
/// browser's own clipboard needs a focused page, and the island rarely is.
#[tauri::command]
pub async fn copy_text(window: tauri::WebviewWindow, text: String) -> Result<(), String> {
    let owner = owner_of(&window);
    tauri::async_runtime::spawn_blocking(move || native::text(&text, owner))
        .await
        .ok()
        .flatten()
        .ok_or_else(|| "failed".to_string())
}

/// The window that owns what goes on the clipboard.
pub fn owner_of(window: &tauri::WebviewWindow) -> isize {
    #[cfg(windows)]
    return window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    #[cfg(not(windows))]
    {
        let _ = window;
        0
    }
}

pub use native::{file, image, picture, text};

#[cfg(windows)]
mod native {
    use super::{Ordering, OWN_COPY};
    use crate::screen::{top_down, Image};

    use std::ffi::c_void;

    use windows::core::w;
    use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND};
    use windows::Win32::Graphics::Gdi::{
        GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPV5HEADER, BI_BITFIELDS, DIB_RGB_COLORS, HBITMAP,
    };
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardSequenceNumber, OpenClipboard,
        RegisterClipboardFormatW, SetClipboardData,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
    use windows::Win32::UI::Shell::DROPFILES;

    const CF_BITMAP: u32 = 2;
    const CF_UNICODETEXT: u32 = 13;
    const CF_HDROP: u32 = 15;
    const CF_DIBV5: u32 = 17;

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

    /// Replaces what is on the clipboard with one thing in several formats.
    fn put(formats: &[(u32, &[u8])], owner: isize) -> Option<()> {
        unsafe {
            let open = Clipboard::open((owner != 0).then_some(HWND(owner as *mut c_void)))?;
            EmptyClipboard().ok()?;
            for &(format, bytes) in formats {
                let mem: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).ok()?;
                let to = GlobalLock(mem) as *mut u8;
                if to.is_null() {
                    let _ = GlobalFree(Some(mem));
                    return None;
                }
                std::ptr::copy_nonoverlapping(bytes.as_ptr(), to, bytes.len());
                let _ = GlobalUnlock(mem);
                // from here the clipboard owns the memory, unless it was refused
                if SetClipboardData(format, Some(HANDLE(mem.0))).is_err() {
                    let _ = GlobalFree(Some(mem));
                    return None;
                }
            }
            drop(open);
            OWN_COPY.store(GetClipboardSequenceNumber(), Ordering::SeqCst);
        }
        Some(())
    }

    fn wide(s: &str) -> Vec<u8> {
        s.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect()
    }

    /// A plain struct's bytes.
    fn bytes_of<T: Copy>(v: &T) -> &[u8] {
        unsafe { std::slice::from_raw_parts(v as *const T as *const u8, size_of::<T>()) }
    }

    pub fn text(text: &str, owner: isize) -> Option<()> {
        put(&[(CF_UNICODETEXT, &wide(text))], owner)
    }

    /// A picture: as a bitmap for most apps, and as PNG for those that ask.
    pub fn picture(image: &Image, png: &[u8], owner: isize) -> Option<()> {
        let header = BITMAPV5HEADER {
            bV5Size: size_of::<BITMAPV5HEADER>() as u32,
            bV5Width: image.w as i32,
            // bottom-up: the one order every app reads
            bV5Height: image.h as i32,
            bV5Planes: 1,
            bV5BitCount: 32,
            bV5Compression: BI_BITFIELDS,
            bV5SizeImage: image.px.len() as u32,
            bV5RedMask: 0x00ff_0000,
            bV5GreenMask: 0x0000_ff00,
            bV5BlueMask: 0x0000_00ff,
            bV5AlphaMask: 0xff00_0000,
            // "sRGB"
            bV5CSType: 0x7352_4742,
            ..Default::default()
        };
        let mut dib = Vec::with_capacity(size_of::<BITMAPV5HEADER>() + image.px.len());
        dib.extend_from_slice(bytes_of(&header));
        for row in image.px.chunks_exact(image.w * 4).rev() {
            dib.extend_from_slice(row);
        }
        let png_format = unsafe { RegisterClipboardFormatW(w!("PNG")) };
        put(&[(CF_DIBV5, &dib), (png_format, png)], owner)
    }

    /// A file, the way Explorer copies one.
    pub fn file(path: &std::path::Path, owner: isize) -> Option<()> {
        let head = DROPFILES { pFiles: size_of::<DROPFILES>() as u32, fWide: true.into(), ..Default::default() };
        let mut bytes = bytes_of(&head).to_vec();
        bytes.extend(wide(&path.to_string_lossy()));
        // the list ends with an empty name
        bytes.extend([0, 0]);
        put(&[(CF_HDROP, &bytes)], owner)
    }

    /// The picture on the clipboard. Windows offers every bitmap format as
    /// CF_BITMAP, so this is the only one to read.
    pub fn image() -> Option<Image> {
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
}

#[cfg(not(windows))]
mod native {
    use crate::screen::Image;

    pub fn text(_text: &str, _owner: isize) -> Option<()> {
        None
    }
    pub fn picture(_image: &Image, _png: &[u8], _owner: isize) -> Option<()> {
        None
    }
    pub fn file(_path: &std::path::Path, _owner: isize) -> Option<()> {
        None
    }
    pub fn image() -> Option<Image> {
        None
    }
}
