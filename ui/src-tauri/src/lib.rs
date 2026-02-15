use tauri::Manager;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[cfg(target_os = "linux")]
use webkit2gtk::PermissionRequestExt;

/// Called from JS to enable/disable click-through on the overlay.
#[tauri::command]
fn set_ignore_cursor(window: tauri::Window, ignore: bool) {
    let _ = window.set_ignore_cursor_events(ignore);
}

/// Called from JS when the user clicks a void area — hides the overlay.
#[tauri::command]
fn hide_overlay(window: tauri::Window) {
    let _ = window.hide();
}

fn toggle_overlay(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("overlay") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .build(),
        )
        .invoke_handler(tauri::generate_handler![set_ignore_cursor, hide_overlay])
        .setup(|_app| {
            // Window starts hidden (visible: false in tauri.conf.json).
            // Do NOT call set_ignore_cursor_events here — the GTK window
            // isn't realized yet and it will panic on Linux.
            // Cursor-ignore is set when toggling visibility via Ctrl+Space.

            if cfg!(debug_assertions) {
                _app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            // Grant microphone (getUserMedia) permission on Linux/WebKitGTK
            #[cfg(target_os = "linux")]
            {
                if let Some(window) = _app.get_webview_window("overlay") {
                    window.with_webview(|wv| {
                        use webkit2gtk::{WebViewExt, SettingsExt};
                        let webview = wv.inner();

                        // Enable media stream (getUserMedia) in WebKit settings
                        if let Some(settings) = webview.settings() {
                            settings.set_enable_media_stream(true);
                            settings.set_enable_mediasource(true);
                            settings.set_enable_webaudio(true);
                        }

                        // Auto-grant all permission requests (mic, camera, etc.)
                        webview.connect_permission_request(|_wv, req| {
                            req.allow();
                            true
                        });
                    }).ok();
                }
            }

            let shortcuts = _app.handle().global_shortcut();
            let mut registered_any = false;

            let register_shortcut = |shortcut: &str| {
                match shortcuts.on_shortcut(shortcut, move |app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_overlay(app);
                    }
                }) {
                    Ok(_) => {
                        eprintln!("registered global shortcut: {shortcut}");
                        true
                    }
                    Err(err) => {
                        eprintln!("global shortcut unavailable: {shortcut} ({err})");
                        false
                    }
                }
            };

            registered_any |= register_shortcut("Ctrl+Space");
            registered_any |= register_shortcut("Ctrl+Shift+Space");
            registered_any |= register_shortcut("F8");

            if !registered_any {
                eprintln!("No overlay global shortcut could be registered");
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
