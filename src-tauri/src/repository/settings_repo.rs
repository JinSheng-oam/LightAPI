use crate::domain::settings::AppSettings;
use crate::error::CommandError;
use rusqlite::{params, Connection, OptionalExtension};

const TRAY_SETTINGS_KEY: &str = "tray_settings";

pub struct SettingsRepository;

impl SettingsRepository {
    /// Load persisted application settings, returning defaults when not yet configured.
    pub fn get_settings(conn: &Connection) -> Result<AppSettings, CommandError> {
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM app_settings WHERE key = ?1",
                params![TRAY_SETTINGS_KEY],
                |row| row.get(0),
            )
            .optional()?;

        match raw {
            Some(json) => Ok(serde_json::from_str::<AppSettings>(&json)?),
            None => Ok(AppSettings::default()),
        }
    }

    /// Persist application settings into SQLite.
    pub fn save_settings(conn: &Connection, settings: &AppSettings) -> Result<(), CommandError> {
        let value_json = serde_json::to_string(settings)?;
        conn.execute(
            r#"
            INSERT INTO app_settings (key, value_json)
            VALUES (?1, ?2)
            ON CONFLICT(key) DO UPDATE SET
                value_json = excluded.value_json
            "#,
            params![TRAY_SETTINGS_KEY, value_json],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::repository::Database;

    #[test]
    fn test_settings_default_and_persistence() {
        let db = Database::new_in_memory().expect("init db");

        let initial = db
            .with_conn(SettingsRepository::get_settings)
            .expect("get default settings");
        assert_eq!(initial, AppSettings::default());
        assert_eq!(initial.theme, "dark");
        assert!(initial.tray_enabled);
        assert!(initial.close_to_tray);
        assert!(!initial.minimize_to_tray);

        let updated = AppSettings {
            theme: "light".to_string(),
            tray_enabled: true,
            close_to_tray: false,
            minimize_to_tray: true,
        };
        db.with_conn(|conn| SettingsRepository::save_settings(conn, &updated))
            .expect("save settings");

        let loaded = db
            .with_conn(SettingsRepository::get_settings)
            .expect("reload settings");
        assert_eq!(loaded, updated);

        // Backward compatibility: older JSON without `theme` field defaults to "dark"
        let legacy_json = r#"{"tray_enabled":false,"close_to_tray":false,"minimize_to_tray":false}"#;
        let parsed: AppSettings = serde_json::from_str(legacy_json).expect("parse legacy json");
        assert_eq!(parsed.theme, "dark");
        assert!(!parsed.tray_enabled);
    }
}
