//! Real glass behind a translucent widget tile.
//!
//! A widget window is a transparent webview, so CSS `backdrop-filter` inside it
//! only ever sees the page's own empty background — never the desktop — and a
//! translucent tile came out as plain see-through colour with no blur at all.
//! The blur has to come from the compositor instead.
//!
//! It is a composition visual laid behind the webview: a sprite filled with
//! the host backdrop brush (what the desktop window manager sees behind this
//! window, already blurred) and clipped to the tile's own shape — a rounded
//! rect, or a circle for the clock. That clip is vector geometry, so its edge
//! is anti-aliased like the tile drawn on top of it.
//!
//! Two earlier routes are deliberately not used:
//! - The blur-behind accent (`SetWindowCompositionAttribute`, which is what
//!   Tauri's window effects use) blurs the whole window rectangle, so it needs
//!   a window region to take the tile's shape. A region is one bit deep, which
//!   left the corners stair-stepped, and a window with a region loses DWM's
//!   frame handling — Windows would then paint its old title bar over a tile.
//! - Tauri's own blur also asks for a transparent gradient fill, which current
//!   Windows 11 builds draw as opaque black.

use tauri::Window;

#[derive(Clone, Copy, PartialEq)]
struct Shape {
    /// corner radius in CSS pixels
    radius: f64,
    circle: bool,
}

/// Turn the glass behind the calling widget window on or off.
#[tauri::command]
pub fn widget_glass(window: Window, on: bool, radius: f64, circle: bool) -> Result<(), String> {
    let shape = on.then_some(Shape { radius, circle });
    // Composition objects belong to the thread that runs the window's message
    // loop; the command itself may arrive on another.
    let w = window.clone();
    window
        .run_on_main_thread(move || imp::set(&w, shape))
        .map_err(|e| e.to_string())
}

/// Re-cut a glassed window's clip after its size or DPI changed. Main thread.
pub fn refit(window: &Window) {
    imp::refit(window);
}

/// Drop what was kept for a window that has closed. Main thread.
pub fn forget(label: &str) {
    imp::forget(label);
}

#[cfg(windows)]
mod imp {
    use super::Shape;
    use std::cell::RefCell;
    use std::collections::HashMap;
    use tauri::Window;
    use windows::core::{Interface, Result, BOOL};
    use windows::System::DispatcherQueueController;
    use windows::UI::Composition::Desktop::DesktopWindowTarget;
    use windows::UI::Composition::{CompositionGeometry, Compositor, SpriteVisual};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_USE_HOSTBACKDROPBRUSH};
    use windows::Win32::System::WinRT::Composition::ICompositorDesktopInterop;
    use windows::Win32::System::WinRT::{
        CreateDispatcherQueueController, DispatcherQueueOptions, DQTAT_COM_NONE, DQTYPE_THREAD_CURRENT,
    };
    use windows_numerics::Vector2;

    /// One glassed window: the target must stay alive for the visual to show.
    struct Pane {
        _target: DesktopWindowTarget,
        visual: SpriteVisual,
        shape: Shape,
    }

    thread_local! {
        /// A compositor needs a dispatcher queue on its thread; kept for the
        /// life of the app, like the compositor itself.
        static QUEUE: RefCell<Option<DispatcherQueueController>> = const { RefCell::new(None) };
        static COMPOSITOR: RefCell<Option<Compositor>> = const { RefCell::new(None) };
        static PANES: RefCell<HashMap<String, Pane>> = RefCell::new(HashMap::new());
    }

    pub fn set(window: &Window, shape: Option<Shape>) {
        let label = window.label().to_string();
        let Some(shape) = shape else {
            // dropping the target takes the visual off the window
            PANES.with(|p| p.borrow_mut().remove(&label));
            if let Ok(hwnd) = window.hwnd() {
                host_backdrop(HWND(hwnd.0), false);
            }
            return;
        };

        let existing = PANES.with(|p| {
            let mut p = p.borrow_mut();
            p.get_mut(&label).map(|pane| {
                pane.shape = shape;
                pane.visual.clone()
            })
        });
        let visual = match existing {
            Some(v) => v,
            None => match attach(window) {
                Ok((target, visual)) => {
                    PANES.with(|p| {
                        p.borrow_mut().insert(label, Pane { _target: target, visual: visual.clone(), shape })
                    });
                    visual
                }
                // an older Windows without composition interop: no glass
                Err(_) => return,
            },
        };
        let _ = cut(window, &visual, shape);
    }

    pub fn refit(window: &Window) {
        let pane = PANES.with(|p| p.borrow().get(window.label()).map(|p| (p.visual.clone(), p.shape)));
        if let Some((visual, shape)) = pane {
            let _ = cut(window, &visual, shape);
        }
    }

    pub fn forget(label: &str) {
        PANES.with(|p| p.borrow_mut().remove(label));
    }

    fn compositor() -> Result<Compositor> {
        if let Some(c) = COMPOSITOR.with(|c| c.borrow().clone()) {
            return Ok(c);
        }
        if QUEUE.with(|q| q.borrow().is_none()) {
            let options = DispatcherQueueOptions {
                dwSize: std::mem::size_of::<DispatcherQueueOptions>() as u32,
                threadType: DQTYPE_THREAD_CURRENT,
                // the window thread already initialised COM for itself
                apartmentType: DQTAT_COM_NONE,
            };
            // SAFETY: plain value struct in, owned controller out.
            let queue = unsafe { CreateDispatcherQueueController(options)? };
            QUEUE.with(|q| *q.borrow_mut() = Some(queue));
        }
        let c = Compositor::new()?;
        COMPOSITOR.with(|slot| *slot.borrow_mut() = Some(c.clone()));
        Ok(c)
    }

    /// Lay a backdrop-filled visual behind the window's content.
    fn attach(window: &Window) -> Result<(DesktopWindowTarget, SpriteVisual)> {
        let hwnd = HWND(window.hwnd().map_err(|_| windows::core::Error::empty())?.0);
        let compositor = compositor()?;
        host_backdrop(hwnd, true);

        let interop: ICompositorDesktopInterop = compositor.cast()?;
        // not topmost: the webview draws over it
        // SAFETY: `hwnd` is this thread's live window.
        let target = unsafe { interop.CreateDesktopWindowTarget(hwnd, false)? };

        let visual = compositor.CreateSpriteVisual()?;
        visual.SetBrush(&compositor.CreateHostBackdropBrush()?)?;
        visual.SetRelativeSizeAdjustment(Vector2 { X: 1.0, Y: 1.0 })?;
        target.SetRoot(&visual)?;
        Ok((target, visual))
    }

    /// Clip the visual to the tile, in the window's physical pixels.
    fn cut(window: &Window, visual: &SpriteVisual, shape: Shape) -> Result<()> {
        let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else {
            return Ok(());
        };
        let (w, h) = (size.width as f32, size.height as f32);
        let compositor = compositor()?;

        let geometry: CompositionGeometry = if shape.circle {
            let g = compositor.CreateEllipseGeometry()?;
            g.SetCenter(Vector2 { X: w / 2.0, Y: h / 2.0 })?;
            g.SetRadius(Vector2 { X: w / 2.0, Y: h / 2.0 })?;
            g.cast()?
        } else {
            // CSS clamps a radius larger than half the box, so the clip does too
            let r = ((shape.radius * scale) as f32).min(w.min(h) / 2.0);
            let g = compositor.CreateRoundedRectangleGeometry()?;
            g.SetSize(Vector2 { X: w, Y: h })?;
            g.SetCornerRadius(Vector2 { X: r, Y: r })?;
            g.cast()?
        };
        visual.SetClip(&compositor.CreateGeometricClipWithGeometry(&geometry)?)?;
        Ok(())
    }

    /// The host backdrop brush draws nothing unless the window opts in.
    fn host_backdrop(hwnd: HWND, on: bool) {
        let value = BOOL::from(on);
        // SAFETY: a 4-byte BOOL for a BOOL attribute on a live window.
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_HOSTBACKDROPBRUSH,
                &value as *const BOOL as *const _,
                std::mem::size_of::<BOOL>() as u32,
            );
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::Shape;
    use tauri::Window;

    pub fn set(_window: &Window, _shape: Option<Shape>) {}
    pub fn refit(_window: &Window) {}
    pub fn forget(_label: &str) {}
}
