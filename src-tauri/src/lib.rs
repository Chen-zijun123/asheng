mod voice;

use std::fs;
use tauri::Manager;
use voice::{chat_secret_status, clear_chat_secret, clear_voice_secret, save_chat_secret, save_voice_secret, voice_proxy, voice_secret_status};

#[cfg(desktop)]
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    UserAttentionType,
};

fn state_file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let data_dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    Ok(data_dir.join("state.json"))
}

#[tauri::command]
fn load_state(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = state_file(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(path).map(Some).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_state(app: tauri::AppHandle, state: String) -> Result<(), String> {
    let path = state_file(&app)?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, state).map_err(|error| error.to_string())?;
    if path.exists() {
        fs::remove_file(&path).map_err(|error| error.to_string())?;
    }
    fs::rename(temp, path).map_err(|error| error.to_string())
}

#[tauri::command]
#[cfg(desktop)]
fn toggle_floating_window(app: tauri::AppHandle, visible: bool) -> Result<(), String> {
    let window = app
        .get_webview_window("floating")
        .ok_or_else(|| "floating window was not initialized".to_string())?;
    if visible {
        window.show().map_err(|error| error.to_string())?;
        window.set_focus().map_err(|error| error.to_string())?;
    } else {
        window.hide().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
#[cfg(mobile)]
fn toggle_floating_window(_app: tauri::AppHandle, _visible: bool) -> Result<(), String> {
    Err("floating window is only available on desktop".to_string())
}

#[tauri::command]
#[cfg(desktop)]
fn toggle_reminder_window(app: tauri::AppHandle, visible: bool) -> Result<(), String> {
    let window = app
        .get_webview_window("reminder")
        .ok_or_else(|| "reminder window was not initialized".to_string())?;
    if visible {
        window.show().map_err(|error| error.to_string())?;
        window.unminimize().map_err(|error| error.to_string())?;
        window
            .request_user_attention(Some(UserAttentionType::Critical))
            .map_err(|error| error.to_string())?;
        window.set_focus().map_err(|error| error.to_string())?;
    } else {
        window.hide().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
#[cfg(mobile)]
fn toggle_reminder_window(_app: tauri::AppHandle, _visible: bool) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
#[cfg(desktop)]
fn toggle_companion_window(app: tauri::AppHandle, visible: bool) -> Result<(), String> {
    let window = app
        .get_webview_window("companion")
        .ok_or_else(|| "companion window was not initialized".to_string())?;
    if visible {
        window
            .set_always_on_top(true)
            .map_err(|error| error.to_string())?;
        window.show().map_err(|error| error.to_string())?;
    } else {
        window.hide().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
#[cfg(mobile)]
fn toggle_companion_window(_app: tauri::AppHandle, _visible: bool) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn show_main_window(app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "main window was not initialized".to_string())?;
    window.show().map_err(|error| error.to_string())?;
    window.unminimize().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
fn set_display_name(app: tauri::AppHandle, name: String) -> Result<(), String> {
    let clean_name: String = name.trim().chars().take(16).collect();
    let display_name = if clean_name.is_empty() { "阿笙" } else { &clean_name };
    if let Some(main) = app.get_webview_window("main") {
        main.set_title(display_name).map_err(|error| error.to_string())?;
    }
    if let Some(floating) = app.get_webview_window("floating") {
        floating
            .set_title(&format!("{display_name} · 悬浮待办"))
            .map_err(|error| error.to_string())?;
    }
    if let Some(reminder) = app.get_webview_window("reminder") {
        reminder
            .set_title(&format!("{display_name} · 提醒"))
            .map_err(|error| error.to_string())?;
    }
    if let Some(companion) = app.get_webview_window("companion") {
        companion
            .set_title(&format!("{display_name} · 桌面伙伴"))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());

    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            // The hidden window is preloaded from tauri.conf.json so its
            // transparent WebView is ready before the first user click.
            if let Some(floating) = app.get_webview_window("floating") {
                floating.hide()?;
            }
            if let Some(reminder) = app.get_webview_window("reminder") {
                reminder.hide()?;
            }
            if let Some(companion) = app.get_webview_window("companion") {
                companion.hide()?;
            }
            let open_item = MenuItem::with_id(app, "open", "打开阿笙", true, None::<&str>)?;
            let floating_item =
                MenuItem::with_id(app, "floating", "显示悬浮待办", true, None::<&str>)?;
            let companion_item =
                MenuItem::with_id(app, "companion", "显示桌面灵宠", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出阿笙", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &floating_item, &companion_item, &quit_item])?;

            TrayIconBuilder::new()
                .icon(app.default_window_icon().expect("app icon").clone())
                .tooltip("阿笙")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "floating" => {
                        if let Some(window) = app.get_webview_window("floating") {
                            let visible = window.is_visible().unwrap_or(false);
                            if visible {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        } else {
                            let _ = toggle_floating_window(app.clone(), true);
                        }
                    }
                    "companion" => {
                        if let Some(window) = app.get_webview_window("companion") {
                            let visible = window.is_visible().unwrap_or(false);
                            if visible {
                                let _ = window.hide();
                            } else {
                                let _ = window.set_always_on_top(true);
                                let _ = window.show();
                            }
                        } else {
                            let _ = toggle_companion_window(app.clone(), true);
                        }
                    }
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
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.unminimize();
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        });

    #[cfg(mobile)]
    let builder = builder.setup(|_| Ok(()));

    let builder = builder
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            toggle_floating_window,
            toggle_reminder_window,
            toggle_companion_window,
            show_main_window,
            set_display_name,
            voice_secret_status,
            save_voice_secret,
            clear_voice_secret,
            chat_secret_status,
            save_chat_secret,
            clear_chat_secret,
            voice_proxy
        ]);

    #[cfg(desktop)]
    let builder = builder.on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        });

    builder
        .run(tauri::generate_context!())
        .expect("error while running 阿笙");
}
