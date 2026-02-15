use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

use tauri::Manager;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[cfg(target_os = "linux")]
use webkit2gtk::PermissionRequestExt;

#[derive(Default)]
struct OverlayShortcutState {
    registered: Mutex<Vec<String>>,
}

/// Holds the recording child process while mic is active.
static RECORDER: std::sync::LazyLock<Mutex<Option<Child>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));

/// Temporary file path for the recorded audio.
fn recording_path() -> String {
    let dir = std::env::temp_dir();
    dir.join("copp_voice_recording.wav")
        .to_string_lossy()
        .to_string()
}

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

/// Start recording audio from the microphone using native Linux tools.
/// Uses `parecord` (PulseAudio) or falls back to `arecord` (ALSA).
#[tauri::command]
fn start_mic_recording() -> Result<String, String> {
    let mut guard = RECORDER.lock().map_err(|e| e.to_string())?;
    if guard.is_some() {
        return Err("Already recording".into());
    }

    let out_path = recording_path();
    let _ = std::fs::remove_file(&out_path);

    let child = Command::new("parecord")
        .args([
            "--format=s16le",
            "--rate=16000",
            "--channels=1",
            "--file-format=wav",
            &out_path,
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .or_else(|_| {
            Command::new("arecord")
                .args(["-f", "S16_LE", "-r", "16000", "-c", "1", "-t", "wav", &out_path])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
        })
        .map_err(|e| {
            format!("Failed to start recorder: {e}. Install pulseaudio-utils or alsa-utils.")
        })?;

    *guard = Some(child);
    Ok(out_path)
}

/// Stop recording and return the recorded WAV bytes as base64.
#[tauri::command]
fn stop_mic_recording() -> Result<String, String> {
    let mut guard = RECORDER.lock().map_err(|e| e.to_string())?;
    if let Some(mut child) = guard.take() {
        #[cfg(unix)]
        {
            unsafe {
                libc::kill(child.id() as i32, libc::SIGTERM);
            }
        }
        #[cfg(not(unix))]
        {
            let _ = child.kill();
        }
        let _ = child.wait();
    } else {
        return Err("Not recording".into());
    }

    let out_path = recording_path();
    let data = std::fs::read(&out_path).map_err(|e| format!("Failed to read recording: {e}"))?;
    let _ = std::fs::remove_file(&out_path);

    if data.len() < 100 {
        return Err("Recording too short or empty".into());
    }

    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&data);
    Ok(b64)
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

fn register_shortcuts(app: &tauri::AppHandle, candidates: &[String]) -> Vec<String> {
    let shortcuts = app.global_shortcut();
    let mut registered = Vec::new();

    for shortcut in candidates {
        match shortcuts.on_shortcut(shortcut.as_str(), move |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                toggle_overlay(app);
            }
        }) {
            Ok(_) => {
                eprintln!("registered global shortcut: {shortcut}");
                registered.push(shortcut.clone());
            }
            Err(err) => {
                eprintln!("global shortcut unavailable: {shortcut} ({err})");
            }
        }
    }

    registered
}

#[tauri::command]
fn set_overlay_shortcuts(
    app: tauri::AppHandle,
    state: tauri::State<'_, OverlayShortcutState>,
    shortcuts: Vec<String>,
) -> Result<Vec<String>, String> {
    let mut state_guard = state
        .registered
        .lock()
        .map_err(|_| "Failed to lock shortcut state".to_string())?;

    if !state_guard.is_empty() {
        let manager = app.global_shortcut();
        for shortcut in state_guard.iter() {
            let _ = manager.unregister(shortcut.as_str());
        }
    }

    let normalized: Vec<String> = shortcuts
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let mut registered = register_shortcuts(&app, &normalized);
    if registered.is_empty() {
        let fallbacks = vec![
            "Ctrl+Space".to_string(),
            "Ctrl+Shift+Space".to_string(),
            "F8".to_string(),
        ];
        registered = register_shortcuts(&app, &fallbacks);
    }

    *state_guard = registered.clone();

    if registered.is_empty() {
        Err("No overlay global shortcut could be registered".to_string())
    } else {
        Ok(registered)
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(OverlayShortcutState::default())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            set_ignore_cursor,
            hide_overlay,
            start_mic_recording,
            stop_mic_recording,
            set_overlay_shortcuts
        ])
        .setup(|_app| {
            if cfg!(debug_assertions) {
                _app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            #[cfg(target_os = "linux")]
            {
                if let Some(window) = _app.get_webview_window("overlay") {
                    window
                        .with_webview(|wv| {
                            use webkit2gtk::{SettingsExt, WebViewExt};
                            let webview = wv.inner();

                            if let Some(settings) = webview.settings() {
                                settings.set_enable_media_stream(true);
                                settings.set_enable_mediasource(true);
                                settings.set_enable_webaudio(true);
                            }

                            webview.connect_permission_request(|_wv, req| {
                                req.allow();
                                true
                            });
                        })
                        .ok();
                }
            }

            let defaults = vec![
                "Ctrl+Space".to_string(),
                "Ctrl+Shift+Space".to_string(),
                "F8".to_string(),
            ];
            let registered = register_shortcuts(&_app.handle(), &defaults);

            if registered.is_empty() {
                eprintln!("No overlay global shortcut could be registered");
            } else if let Ok(mut state_guard) = _app.state::<OverlayShortcutState>().registered.lock() {
                *state_guard = registered;
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
