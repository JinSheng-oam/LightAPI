pub mod commands;
pub mod domain;
pub mod error;
pub mod http;
pub mod importer;
pub mod repository;

use domain::settings::AppSettings;
use repository::{Database, SettingsRepository};
use std::sync::{Arc, RwLock};
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WindowEvent,
};

pub const MAIN_TRAY_ID: &str = "main-tray";

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn hide_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

fn setup_tray(app: &tauri::App, initial_visible: bool) -> tauri::Result<()> {
    let show_item = MenuItemBuilder::with_id("tray_show", "显示主窗口").build(app)?;
    let hide_item = MenuItemBuilder::with_id("tray_hide", "隐藏到托盘").build(app)?;
    let quit_item = MenuItemBuilder::with_id("tray_quit", "退出程序").build(app)?;

    let menu = MenuBuilder::new(app)
        .items(&[&show_item, &hide_item])
        .separator()
        .item(&quit_item)
        .build()?;

    let mut builder = TrayIconBuilder::with_id(MAIN_TRAY_ID)
        .tooltip("LightAPI")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray_show" => show_main_window(app),
            "tray_hide" => hide_main_window(app),
            "tray_quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                show_main_window(tray.app_handle());
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    let tray = builder.build(app)?;
    let _ = tray.set_visible(initial_visible);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_handle = app.handle();
            let app_data_dir = app_handle
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::path::PathBuf::from("."));
            let db_path = app_data_dir.join("lightapi.db");
            let db = Database::new_at_path(&db_path)
                .unwrap_or_else(|_| Database::new_in_memory().expect("fallback in memory"));
            let http = http::HttpEngine::new();

            let initial_settings = db
                .with_conn(SettingsRepository::get_settings)
                .unwrap_or_else(|_| AppSettings::default());

            setup_tray(app, initial_settings.tray_enabled)?;

            app.manage(commands::AppState {
                db: Arc::new(db),
                http: Arc::new(http),
                settings: Arc::new(RwLock::new(initial_settings)),
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            let Some(state) = window.app_handle().try_state::<commands::AppState>() else {
                return;
            };
            let Ok(settings) = state.settings.read() else {
                return;
            };

            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    if settings.tray_enabled && settings.close_to_tray {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
                WindowEvent::Resized(_) => {
                    if settings.tray_enabled
                        && settings.minimize_to_tray
                        && window.is_visible().unwrap_or(true)
                        && window.is_minimized().unwrap_or(false)
                    {
                        let _ = window.hide();
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::create_project,
            commands::list_projects,
            commands::delete_project,
            commands::list_folders,
            commands::save_folder,
            commands::delete_folder,
            commands::list_requests,
            commands::save_request,
            commands::delete_request,
            commands::list_environments,
            commands::save_environment,
            commands::delete_environment,
            commands::execute_request,
            commands::list_history,
            commands::clear_history,
            commands::preview_import,
            commands::commit_import,
            commands::get_app_settings,
            commands::save_app_settings,
            commands::hide_to_tray,
        ])
        .run(tauri::generate_context!())
        .expect("error while running lightapi application");
}
