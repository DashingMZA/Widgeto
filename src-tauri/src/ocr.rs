//! Text from the screen, for the island.
//!
//! Two ways in, both read by the recogniser built into Windows, so nothing
//! leaves the PC:
//!
//! * **an area** — the screen is frozen and a box is dragged over the text
//!   (see `screen`).
//! * **a copied image** — whatever picture is on the clipboard.
//!
//! Either way the text ends up on the clipboard and the page gets a preview.

use crate::clip;
use crate::screen::{self, Ask, Image, Mode, Picked};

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
pub type Why = &'static str;

/// Let the user drag a box over some text and copy it. `None` when they back
/// out, or when the overlay is already up.
#[tauri::command]
pub async fn ocr_pick(
    window: tauri::WebviewWindow,
    hint: String,
    rtl: bool,
) -> Result<Option<Found>, String> {
    let Some(guard) = screen::begin() else {
        return Ok(None);
    };
    run(window, move |owner| {
        let picked = {
            let _guard = guard;
            screen::pick(&Ask { mode: Mode::Text, hint, rtl, skip: owner })?
        };
        match picked {
            Some(Picked::Place(_, image)) => native::read_and_copy(&image, owner).map(Some),
            _ => Ok(None),
        }
    })
    .await
}

/// Copy the text out of the image on the clipboard.
#[tauri::command]
pub async fn ocr_clipboard(window: tauri::WebviewWindow) -> Result<Found, String> {
    run(window, |owner| {
        let image = clip::image().ok_or("no-image")?;
        native::read_and_copy(&image, owner)
    })
    .await
}

/// Runs `f` off the async threads: it blocks on the user, then on WinRT.
/// It is handed the island's window, which owns what goes on the clipboard.
pub async fn run<T: Send + 'static>(
    window: tauri::WebviewWindow,
    f: impl FnOnce(isize) -> Result<T, Why> + Send + 'static,
) -> Result<T, String> {
    let owner = clip::owner_of(&window);
    tauri::async_runtime::spawn_blocking(move || f(owner))
        .await
        .unwrap_or(Err("failed"))
        .map_err(str::to_string)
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

pub use native::read_and_copy;

#[cfg(windows)]
mod native {
    use super::{Found, Image, Why};

    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;

    pub fn read_and_copy(image: &Image, owner: isize) -> Result<Found, Why> {
        let text = recognise(image)?;
        if text.is_empty() {
            return Err("empty");
        }
        crate::clip::text(&text, owner).ok_or("failed")?;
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
}

#[cfg(not(windows))]
mod native {
    use super::{Found, Image, Why};

    pub fn read_and_copy(_image: &Image, _owner: isize) -> Result<Found, Why> {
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

    /// Needs an English recogniser, so it only runs when asked for.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn reads_screen_sized_text() {
        use windows::core::w;
        use windows::Win32::Foundation::{COLORREF, RECT};
        use windows::Win32::Graphics::Gdi::*;

        let s = crate::screen::Surface::new(420, 60).unwrap();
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
