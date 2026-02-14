use tauri::Manager;
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut, ShortcutState};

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shortcut = Shortcut::new(Some(Modifiers::CONTROL), Code::Space);

    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_shortcut(shortcut)
                .unwrap()
                .with_handler(move |app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        if let Some(window) = app.get_webview_window("overlay") {
                            if window.is_visible().unwrap_or(false) {
                                // Just hide — no cursor-ignore needed when hidden
                                let _ = window.hide();
                            } else {
                                // Show the overlay
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    }
                })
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

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
