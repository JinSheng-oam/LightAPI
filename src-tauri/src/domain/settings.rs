use serde::{Deserialize, Serialize};

fn default_theme() -> String {
    "dark".to_string()
}

/// Application-level runtime, theme, and tray behavior settings persisted in SQLite.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct AppSettings {
    /// UI color theme: "dark" or "light".
    #[serde(default = "default_theme")]
    pub theme: String,
    /// Whether the system tray icon is enabled and visible.
    pub tray_enabled: bool,
    /// Whether clicking the window close button hides to tray instead of exiting.
    pub close_to_tray: bool,
    /// Whether minimizing the main window hides it to the system tray.
    pub minimize_to_tray: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            tray_enabled: true,
            close_to_tray: true,
            minimize_to_tray: false,
        }
    }
}
