mod apps;
mod cache;
mod data;
mod glass;
mod linger;
mod machine;
mod markets;
mod mixer;
mod music;
mod notify;
mod ical;
mod ai;
mod ai_cli;
mod audio;
mod bluetooth;
mod clip;
mod covered;
mod island;
mod library;
mod lyrics;
mod ocr;
mod playhead;
mod radio;
mod rec;
mod screen;
mod workbench;
mod shot;
mod system;
mod toggles;

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, WindowEvent,
};

/// Very small system snapshot so widgets can show something real later on.
#[derive(serde::Serialize)]
struct HostInfo {
    platform: String,
    arch: String,
}

#[tauri::command]
fn host_info() -> HostInfo {
    HostInfo {
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    }
}

/// The preferences the Rust side needs before the UI boots.
///
/// The frontend owns settings, so it mirrors these into a tiny file rather
/// than the Rust side reaching into localStorage. Both are needed earlier than
/// any window exists — `startInTray` before the first window is shown, and
/// `lowMemory` before the webview environment is even created.
fn read_startup_prefs() -> String {
    early_prefs_path()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .unwrap_or_default()
}

/// Resolved without an `AppHandle`, because `tune_webview` runs before there
/// is one. Same location Tauri would give us: `%APPDATA%\<identifier>`.
fn early_prefs_path() -> Option<std::path::PathBuf> {
    #[cfg(windows)]
    let base = std::path::PathBuf::from(std::env::var_os("APPDATA")?);
    #[cfg(not(windows))]
    let base = dirs_config()?;
    Some(base.join("com.widgeto.app").join("startup.json"))
}

#[cfg(not(windows))]
fn dirs_config() -> Option<std::path::PathBuf> {
    if let Some(x) = std::env::var_os("XDG_CONFIG_HOME") {
        return Some(std::path::PathBuf::from(x));
    }
    std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join(".config"))
}

fn prefs_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    let dir = app.path().app_config_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join("startup.json"))
}

/// Mirror of the startup preferences, written by the settings screen.
#[tauri::command]
fn set_startup_prefs(
    app: tauri::AppHandle,
    start_in_tray: bool,
    low_memory: bool,
) -> Result<(), String> {
    let path = prefs_path(&app).ok_or("no config dir")?;
    std::fs::write(
        path,
        format!("{{\"startInTray\":{start_in_tray},\"lowMemory\":{low_memory}}}"),
    )
    .map_err(|e| e.to_string())
}

/// Bring the manager back from the tray.
///
/// The visibility event is what lets the manager unmount its UI while parked:
/// a top-level window hidden with `ShowWindow(SW_HIDE)` does not reliably tell
/// the page it is gone, but we know exactly when we do it.
fn show_manager(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        // first, so the window does not come up empty
        PARKED.store(false, Ordering::SeqCst);
        rest_manager(&w);
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit_to("main", "manager:visible", true);
    }
}

/// Put the manager away in the tray.
fn park_manager(w: &tauri::WebviewWindow) {
    let _ = w.hide();
    let _ = w.emit_to("main", "manager:visible", false);
    PARKED.store(true, Ordering::SeqCst);
    rest_manager(w);
}

/// The manager is in the tray.
static PARKED: AtomicBool = AtomicBool::new(false);
/// Its page has something to do there that a hidden page is not allowed.
static AWAKE: AtomicBool = AtomicBool::new(false);

/// Asked for by the page while its first sound loads (see firstPlay.ts).
#[tauri::command]
fn manager_awake(app: tauri::AppHandle, on: bool) {
    AWAKE.store(on, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("main") {
        rest_manager(&w);
    }
}

/// Let go of what the manager's page is drawn on while nobody can see it.
///
/// Hiding the window does not do that: the page counts as visible until its
/// webview is told otherwise, and keeps its surfaces, megabytes of them once
/// the window has been maximised. Scripts run on as before, the radio and the
/// music player among them (see the timer flags in `tune_webview`), but there
/// are no animation frames.
fn rest_manager(w: &tauri::WebviewWindow) {
    #[cfg(windows)]
    let _ = w.with_webview(|view| {
        let seen = !PARKED.load(Ordering::SeqCst) || AWAKE.load(Ordering::SeqCst);
        let _ = unsafe { view.controller().SetIsVisible(seen) };
    });
    #[cfg(not(windows))]
    let _ = w;
}

/// The tray menu's items, kept so their labels can follow the UI language.
struct TrayItems {
    open: MenuItem<tauri::Wry>,
    show_all: MenuItem<tauri::Wry>,
    hide_all: MenuItem<tauri::Wry>,
    tuck_island: MenuItem<tauri::Wry>,
    stop_rec: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

/// Tray labels in English and Persian, in menu order.
fn tray_labels(lang: &str) -> [&'static str; 6] {
    match lang {
        "fa" => [
            "باز کردن ویجتو",
            "نمایش همه‌ی ویجت‌ها",
            "پنهان کردن همه‌ی ویجت‌ها",
            "جمع یا باز کردن جزیره",
            "پایان ضبط",
            "خروج",
        ],
        _ => [
            "Open Widgeto",
            "Show all widgets",
            "Hide all widgets",
            "Tuck or show the island",
            "Stop recording",
            "Quit",
        ],
    }
}

/// "Stop recording" can be pressed only while there is one.
pub(crate) fn tray_recording(app: &tauri::AppHandle, on: bool) {
    // asked for, not waited for: while the app is quitting the main thread is
    // itself waiting for the recording that calls this
    let items = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(items) = items.try_state::<TrayItems>() {
            let _ = items.stop_rec.set_enabled(on);
        }
    });
}

/// The manager calls this whenever the UI language changes.
#[tauri::command]
fn set_tray_language(items: tauri::State<'_, TrayItems>, lang: String) -> Result<(), String> {
    let [open, show_all, hide_all, tuck, stop_rec, quit] = tray_labels(&lang);
    for (item, text) in [
        (&items.open, open),
        (&items.show_all, show_all),
        (&items.hide_all, hide_all),
        (&items.tuck_island, tuck),
        (&items.stop_rec, stop_rec),
        (&items.quit, quit),
    ] {
        item.set_text(text).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Bring the manager forward on a settings tab — the island's "Open settings".
#[tauri::command]
fn manager_open_settings(app: tauri::AppHandle, tab: String) {
    show_manager(&app);
    let _ = app.emit_to("main", "manager:open-settings", tab);
}

/// WebView2 tuning, applied before the environment is created.
///
/// Every window here is the same origin, so `--process-per-site` lets Chromium
/// host all of them in a single renderer instead of one per window. With a
/// dozen always-on widgets that is by far the biggest memory lever available
/// without changing the architecture — it takes the app from roughly 1.5 GB to
/// under 600 MB.
///
/// The trade is isolation: one renderer means a crash takes every widget with
/// it rather than one tile. For a read-mostly widget board that is worth it.
///
/// `NetworkServiceInProcess2` runs Chromium's network service inside its
/// browser process instead of a process of its own. The pages here load from
/// the app itself, with little more than radio streams and cover pictures from
/// outside, and the process was 10 MB of doing next to nothing.
///
/// Deliberately no `--js-flags=--max-old-space-size`: capping the heap made
/// sense per-window, but that one renderer now hosts every widget, and a cap
/// sized for one tile would be an out-of-memory crash for thirteen.
///
/// Low-memory mode adds `--enable-low-end-device-mode`, which shrinks
/// Chromium's caches, tile sizes and V8 heap limits. Browser arguments are
/// read once when the webview environment is created, before any window
/// exists — which is why the flag comes from the startup file rather than the
/// store, and why toggling it needs a restart.
fn tune_webview() {
    const ARGS: &str = concat!(
        "--process-per-site",
        " --disable-features=Translate,BackForwardCache,AcceptCHFrame,",
        "MediaRouter,OptimizationHints,InterestFeedContentSuggestions,IntensiveWakeUpThrottling,",
        // the radio plays in the manager's webview; left on, Chromium would
        // publish it as a media session and it would show up twice — once as
        // "system media" and once as the radio itself
        "HardwareMediaKeyHandling",
        " --enable-features=NetworkServiceInProcess2",
        // the radio is started by an event from another window, never by a
        // click inside the manager's own document
        " --autoplay-policy=no-user-gesture-required",
        // the manager keeps time, radio and music from the tray, where its
        // page is hidden (see `rest_manager`): its timers stay on time there
        " --disable-background-timer-throttling",
        " --disable-renderer-backgrounding",
        // a webview draws its first frame at the browser's own default window
        // size, half the screen, if it beats the window to it, and the surface
        // made for that one frame is never given back: up to 4 MB for every
        // widget that lost the race. Starting small, it only ever grows.
        " --window-size=200,200",
        " --disable-background-networking",
        " --disable-sync",
        " --disable-breakpad",
        " --no-pings",
    );

    let mut args = String::from(ARGS);
    if read_startup_prefs().contains("\"lowMemory\":true") {
        // Measured on this board with all thirteen widgets up: turning off GPU
        // compositing takes the GPU process from ~106 MB of private bytes to
        // ~21 MB, about a quarter off the whole app. Tiles are flat colour and
        // text, so the software compositor keeps up; the cost is that blur and
        // the pet's animation get more expensive, which is why this is opt-in
        // and why Low-memory mode drops the blur at the same time.
        args.push_str(" --enable-low-end-device-mode --disable-gpu --disable-gpu-compositing");
    }
    // Anything already in the environment wins by being appended last, so a
    // packaged build can still be handed --remote-debugging-port or similar
    // without editing this list.
    if let Some(extra) = std::env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
        if let Some(extra) = extra.to_str() {
            args.push(' ');
            args.push_str(extra);
        }
    }

    // SAFETY: called once at start-up, before any other thread exists to read
    // the environment.
    unsafe {
        std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", args);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // `widgeto notify …` only hands a notice to the running app; it never
    // starts one of its own
    if let Some(code) = notify::from_command_line() {
        std::process::exit(code);
    }
    tune_webview();

    tauri::Builder::default()
        // Must be registered first: a second launch hands its arguments to the
        // running instance and exits before anything else is set up, so there
        // is never a second tray icon or a second set of widgets. Opening the
        // app again brings the manager forward — unless it was the login
        // launch, which should stay in the tray.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            // a song opened from Explorer plays; the manager stays where it is
            let songs = music::audio_args(args.iter().cloned(), std::path::Path::new(&cwd));
            if !songs.is_empty() {
                music::open_paths(app, songs);
                return;
            }
            if !args.iter().any(|a| a == "--startup") {
                show_manager(app);
            }
        }))
        // the player's songs and covers, by id (see music::serve)
        .register_asynchronous_uri_scheme_protocol("music", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            std::thread::spawn(move || responder.respond(music::serve::handle(&app, &request)));
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            // tells a login-launched instance to stay in the tray
            Some(vec!["--startup"]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            host_info,
            set_startup_prefs,
            set_tray_language,
            data::weather,
            lyrics::lyrics,
            markets::markets,
            data::places,
            data::quote,
            data::whereami,
            data::data_health,
            system::system_stats,
            system::net_stats,
            system::battery_stats,
            system::media_now,
            system::media_control,
            system::media_art,
            ai::ai_ask,
            ai::ai_cancel,
            ai::ai_models,
            ai::ai_key_set,
            ai::ai_key_clear,
            ai::ai_key_status,
            ai::ai_next_id,
            ai_cli::ai_cli_status,
            ai_cli::ai_cli_login,
            ai::clipboard_text,
            manager_open_settings,
            manager_awake,
            covered::window_covered,
            glass::widget_glass,
            glass::island_glass,
            audio::volume_get,
            audio::volume_set,
            audio::volume_mute,
            audio::mic_state,
            audio::mic_mute,
            audio::rec_mics,
            mixer::mixer_read,
            mixer::mixer_levels,
            mixer::mixer_device,
            mixer::mixer_app,
            mixer::mixer_default,
            mixer::mixer_route,
            mixer::mixer_reset,
            machine::machine_info,
            machine::machine_live,
            system::media_seek,
            island::island_ready,
            island::island_hit,
            island::island_clipboard,
            ocr::ocr_pick,
            ocr::ocr_clipboard,
            clip::copy_text,
            library::library_list,
            library::library_open,
            library::library_reveal,
            library::library_copy,
            library::library_rename,
            library::library_trash,
            library::library_folder,
            library::library_open_folder,
            screen::colour_pick,
            rec::rec_start,
            rec::rec_stop,
            rec::rec_pause,
            rec::rec_status,
            rec::rec_levels,
            rec::rec_finish,
            shot::shot_take,
            shot::shot_thumb,
            shot::shot_text,
            shot::shot_bytes,
            shot::shot_save,
            shot::shot_copy,
            apps::launch,
            apps::launch_icon,
            apps::installed_apps,
            apps::set_startup_apps,
            apps::run_startup_apps_now,
            ical::calendar_events,
            radio::radio_search,
            radio::radio_click,
            radio::radio_favicon,
            radio::radio_now_title,
            notify::notify_senders,
            notify::notify_exe,
            toggles::toggles_read,
            toggles::toggles_awake,
            toggles::toggles_radio,
            toggles::toggles_dark,
            toggles::toggles_brightness,
            bluetooth::bt_watch,
            bluetooth::bt_devices,
            workbench::workbench_info,
            workbench::workbench_thumb,
            workbench::workbench_reveal,
            workbench::workbench_text,
            workbench::workbench_hash,
            workbench::workbench_zip,
            workbench::workbench_unzip,
            workbench::workbench_picture,
            workbench::workbench_ocr,
            workbench::workbench_copy_picture,
            workbench::workbench_wallpaper,
            workbench::workbench_copy,
            workbench::workbench_paste,
            music::music_scan,
            music::music_default_folder,
            music::music_tracks,
            music::music_add_paths,
            music::music_reveal,
            music::music_playlists,
            music::music_playlist_save,
            music::music_playlist_delete,
            music::music_take_pending,
            music::smtc::music_smtc_update,
            music::smtc::music_smtc_clear,
            music::default_app::music_default_status,
            music::default_app::music_default_register,
            music::default_app::music_default_unregister
        ])
        .setup(|app| {
            let handle = app.handle();
            notify::serve(handle.clone());
            covered::watch(handle);

            // English until the manager says otherwise (`set_tray_language`)
            let [l_open, l_show, l_hide, l_tuck, l_stop, l_quit] = tray_labels("en");
            let open = MenuItem::with_id(handle, "open", l_open, true, None::<&str>)?;
            let show_all = MenuItem::with_id(handle, "show_all", l_show, true, None::<&str>)?;
            let hide_all = MenuItem::with_id(handle, "hide_all", l_hide, true, None::<&str>)?;
            let tuck_island = MenuItem::with_id(handle, "tuck_island", l_tuck, true, None::<&str>)?;
            let stop_rec = MenuItem::with_id(handle, "stop_rec", l_stop, false, None::<&str>)?;
            let quit = MenuItem::with_id(handle, "quit", l_quit, true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(handle)?;

            let menu = Menu::with_items(handle, &[&open, &sep, &show_all, &hide_all, &tuck_island, &stop_rec, &sep, &quit])?;
            app.manage(TrayItems {
                open: open.clone(),
                show_all: show_all.clone(),
                hide_all: hide_all.clone(),
                tuck_island: tuck_island.clone(),
                stop_rec: stop_rec.clone(),
                quit: quit.clone(),
            });

            TrayIconBuilder::with_id("widgeto-tray")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Widgeto")
                .menu(&menu)
                // the menu belongs to right-click; a left click just opens the manager
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => show_manager(app),
                    "show_all" => {
                        let _ = app.emit("tray:widgets", "show_all");
                    }
                    "hide_all" => {
                        let _ = app.emit("tray:widgets", "hide_all");
                    }
                    // null toggles: the island knows whether it is tucked
                    "tuck_island" => {
                        let _ = app.emit_to("island", "island:tuck", ());
                    }
                    "stop_rec" => rec::rec_stop(),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_manager(tray.app_handle());
                    }
                })
                .build(app)?;

            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_shadow(true);

                // launched by the OS at login, or the user chose to start in
                // the tray: come up as a tray icon only
                let from_login = std::env::args().any(|a| a == "--startup");
                if from_login {
                    apps::run_startup_apps_at_login();
                }
                // launched to play a song: the player is all that is wanted
                let cwd = std::env::current_dir().unwrap_or_default();
                let songs = music::audio_args(std::env::args(), &cwd);
                let playing = !songs.is_empty();
                if playing {
                    music::open_paths(handle, songs);
                }
                if from_login || playing || read_startup_prefs().contains("\"startInTray\":true") {
                    park_manager(&w);
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // a glassed widget is clipped to its tile's shape, which has to be
            // re-cut whenever the window changes size or moves to another DPI
            match event {
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                    glass::refit(window)
                }
                WindowEvent::Destroyed => glass::forget(window.label()),
                _ => {}
            }
            // Closing the manager parks the app in the tray; the widgets stay on
            // the desktop and the app only really exits from the tray menu.
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    if let Some(w) = window.get_webview_window("main") {
                        park_manager(&w);
                    }
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Widgeto")
        .run(|_app, event| {
            // widget windows closing must not take the app down with them
            if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
                if code.is_none() {
                    api.prevent_exit();
                } else {
                    // a recording that is still running gets its file finished
                    rec::finish();
                }
            }
        });
}
