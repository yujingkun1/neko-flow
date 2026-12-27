use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivitySampleInput {
    pub date_key: String,
    pub sampled_at: String,
    pub start_hour: f64,
    pub app_name: String,
    pub seconds: u32,
    pub active: bool,
    /// Privacy-safe browser hostname. URL paths and query strings are never stored.
    #[serde(default)]
    pub site_domain: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppUsageSnapshot {
    pub id: String,
    pub name: String,
    pub category: String,
    pub minutes: f64,
    pub color: String,
    pub glyph: String,
    pub trend: i32,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TimelineSnapshot {
    pub start_hour: f64,
    pub end_hour: f64,
    pub label: String,
    pub category: String,
    pub color: String,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ActivitySnapshot {
    pub has_data: bool,
    pub active_seconds: u64,
    pub idle_seconds: u64,
    pub app_usage: Vec<AppUsageSnapshot>,
    pub timeline: Vec<TimelineSnapshot>,
}

fn database_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("cannot resolve app data directory: {error}"))?;
    fs::create_dir_all(&directory)
        .map_err(|error| format!("cannot create app data directory: {error}"))?;
    Ok(directory.join("activity.sqlite3"))
}

fn open_connection(app: &AppHandle) -> Result<Connection, String> {
    let path = database_path(app)?;
    let connection = Connection::open(path)
        .map_err(|error| format!("cannot open activity database: {error}"))?;
    connection
        .execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             CREATE TABLE IF NOT EXISTS activity_samples (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 date_key TEXT NOT NULL,
                 sampled_at TEXT NOT NULL,
                 start_hour REAL NOT NULL,
                 app_name TEXT NOT NULL,
                 seconds INTEGER NOT NULL,
                 active INTEGER NOT NULL,
                 site_domain TEXT
             );
             CREATE INDEX IF NOT EXISTS idx_activity_samples_date_time
                 ON activity_samples(date_key, sampled_at);
             CREATE INDEX IF NOT EXISTS idx_activity_samples_date_app
                 ON activity_samples(date_key, app_name);
             DELETE FROM activity_samples
             WHERE date_key < date('now', 'localtime', '-90 day');",
        )
        .map_err(|error| format!("cannot initialize activity database: {error}"))?;
    // Databases created before browser-domain tracking need a small, idempotent
    // migration. SQLite has no portable `ADD COLUMN IF NOT EXISTS` syntax.
    let has_site_domain = connection
        .prepare("PRAGMA table_info(activity_samples)")
        .and_then(|mut statement| {
            statement
                .query_map([], |row| row.get::<_, String>(1))?
                .collect::<Result<Vec<_>, _>>()
        })
        .map(|columns| columns.iter().any(|column| column == "site_domain"))
        .unwrap_or(false);
    if !has_site_domain {
        connection
            .execute(
                "ALTER TABLE activity_samples ADD COLUMN site_domain TEXT",
                [],
            )
            .map_err(|error| format!("cannot migrate activity database: {error}"))?;
    }
    Ok(connection)
}

fn categorize_app(name: &str) -> &'static str {
    let normalized = name.to_lowercase();
    if [
        "cursor",
        "code",
        "xcode",
        "terminal",
        "iterm",
        "visual studio",
        "idea",
        "sublime",
    ]
    .iter()
    .any(|keyword| normalized.contains(keyword))
    {
        return "开发";
    }
    if [
        "figma",
        "sketch",
        "illustrator",
        "photoshop",
        "affinity",
        "blender",
    ]
    .iter()
    .any(|keyword| normalized.contains(keyword))
    {
        return "设计";
    }
    if [
        "wechat", "slack", "discord", "teams", "zoom", "mail", "outlook",
    ]
    .iter()
    .any(|keyword| normalized.contains(keyword))
    {
        return "沟通";
    }
    if [
        "notion",
        "typora",
        "word",
        "docs",
        "reader",
        "preview",
        "safari",
        "chrome",
        "edge",
        "浏览器",
    ]
    .iter()
    .any(|keyword| normalized.contains(keyword))
    {
        return "阅读";
    }
    "娱乐"
}

fn color_for_category(category: &str) -> &'static str {
    match category {
        "开发" => "#f36b4d",
        "设计" => "#c69c6d",
        "沟通" => "#6f9e8b",
        "阅读" => "#99a58a",
        _ => "#c48394",
    }
}

fn glyph_for_app(name: &str) -> String {
    let normalized = name.to_lowercase();
    if normalized.contains("cursor") || normalized.contains("code") {
        return "⌘".to_string();
    }
    if normalized.contains("figma") {
        return "✦".to_string();
    }
    if normalized.contains("notion") {
        return "N".to_string();
    }
    if normalized.contains("music") {
        return "◖".to_string();
    }
    if normalized.contains("wechat") {
        return "◎".to_string();
    }
    name.chars().next().unwrap_or('•').to_uppercase().collect()
}

fn app_id(name: &str) -> String {
    let readable: String = name
        .to_lowercase()
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() {
                character
            } else {
                '-'
            }
        })
        .collect();
    let readable = readable.trim_matches('-');
    if !readable.is_empty() {
        return format!("app-{readable}");
    }
    let fallback = name
        .chars()
        .map(|character| format!("{:x}", character as u32))
        .collect::<Vec<_>>()
        .join("");
    format!("app-{fallback}")
}

#[derive(Debug)]
struct SampleRow {
    start_hour: f64,
    app_name: String,
    seconds: u32,
    active: bool,
}

fn build_snapshot(connection: &Connection, date_key: &str) -> Result<ActivitySnapshot, String> {
    let mut statement = connection
        .prepare(
            "SELECT sampled_at, start_hour, app_name, seconds, active
             FROM activity_samples
             WHERE date_key = ?1
             ORDER BY sampled_at ASC, id ASC",
        )
        .map_err(|error| format!("cannot prepare activity query: {error}"))?;
    let rows = statement
        .query_map([date_key], |row| {
            Ok(SampleRow {
                start_hour: row.get(1)?,
                app_name: row.get(2)?,
                seconds: row.get(3)?,
                active: row.get::<_, i64>(4)? != 0,
            })
        })
        .map_err(|error| format!("cannot read activity rows: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("cannot decode activity rows: {error}"))?;

    let mut usage: HashMap<String, (String, u64)> = HashMap::new();
    let mut active_seconds = 0_u64;
    let mut idle_seconds = 0_u64;
    let mut timeline = Vec::<TimelineSnapshot>::new();

    for row in &rows {
        if row.active {
            active_seconds += u64::from(row.seconds);
            let key = row.app_name.to_lowercase();
            let entry = usage
                .entry(key)
                .or_insert_with(|| (row.app_name.clone(), 0));
            entry.1 += u64::from(row.seconds);

            let category = categorize_app(&row.app_name).to_string();
            let color = color_for_category(&category).to_string();
            let end_hour = (row.start_hour + f64::from(row.seconds) / 3600.0).min(24.0);
            if let Some(last) = timeline.last_mut() {
                if last.label.to_lowercase() == row.app_name.to_lowercase()
                    && row.start_hour <= last.end_hour + 0.03
                {
                    last.end_hour = last.end_hour.max(end_hour);
                    continue;
                }
            }
            timeline.push(TimelineSnapshot {
                start_hour: row.start_hour,
                end_hour,
                label: row.app_name.clone(),
                category,
                color,
            });
        } else {
            idle_seconds += u64::from(row.seconds);
        }
    }

    let mut app_usage = usage
        .into_values()
        .map(|(name, seconds)| {
            let category = categorize_app(&name).to_string();
            AppUsageSnapshot {
                id: app_id(&name),
                glyph: glyph_for_app(&name),
                color: color_for_category(&category).to_string(),
                category,
                minutes: seconds as f64 / 60.0,
                name,
                trend: 0,
            }
        })
        .collect::<Vec<_>>();
    app_usage.sort_by(|left, right| right.minutes.total_cmp(&left.minutes));
    app_usage.truncate(8);
    timeline.truncate(32);

    Ok(ActivitySnapshot {
        has_data: !rows.is_empty(),
        active_seconds,
        idle_seconds,
        app_usage,
        timeline,
    })
}

pub fn initialize(app: &AppHandle) -> Result<(), String> {
    let _ = open_connection(app)?;
    Ok(())
}

#[tauri::command]
pub fn record_activity_sample(
    app: AppHandle,
    sample: ActivitySampleInput,
) -> Result<ActivitySnapshot, String> {
    let connection = open_connection(&app)?;
    connection
        .execute(
            "INSERT INTO activity_samples(date_key, sampled_at, start_hour, app_name, seconds, active, site_domain)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                sample.date_key,
                sample.sampled_at,
                sample.start_hour,
                sample.app_name,
                sample.seconds,
                if sample.active { 1 } else { 0 },
                sample.site_domain,
            ],
        )
        .map_err(|error| format!("cannot record activity sample: {error}"))?;
    build_snapshot(&connection, &sample.date_key)
}

#[tauri::command]
pub fn get_activity_snapshot(app: AppHandle, date_key: String) -> Result<ActivitySnapshot, String> {
    let connection = open_connection(&app)?;
    build_snapshot(&connection, &date_key)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_connection() -> Connection {
        let connection = Connection::open_in_memory().expect("in-memory SQLite should open");
        connection
            .execute_batch(
                "CREATE TABLE activity_samples (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    date_key TEXT NOT NULL,
                    sampled_at TEXT NOT NULL,
                    start_hour REAL NOT NULL,
                    app_name TEXT NOT NULL,
                    seconds INTEGER NOT NULL,
                    active INTEGER NOT NULL
                );",
            )
            .expect("schema should initialize");
        connection
    }

    #[test]
    fn aggregates_usage_idle_time_and_adjacent_timeline_rows() {
        let connection = test_connection();
        connection
            .execute(
                "INSERT INTO activity_samples(date_key, sampled_at, start_hour, app_name, seconds, active)
                 VALUES ('2026-12-26', '2026-12-26T09:00:00Z', 9.0, 'Cursor', 15, 1),
                        ('2026-12-26', '2026-12-26T09:00:15Z', 9.004, 'Cursor', 15, 1),
                        ('2026-12-26', '2026-12-26T09:00:30Z', 9.008, '离开桌面', 15, 0)",
                [],
            )
            .expect("sample rows should insert");

        let snapshot = build_snapshot(&connection, "2026-12-26").expect("snapshot should build");

        assert!(snapshot.has_data);
        assert_eq!(snapshot.active_seconds, 30);
        assert_eq!(snapshot.idle_seconds, 15);
        assert_eq!(snapshot.app_usage[0].name, "Cursor");
        assert_eq!(snapshot.app_usage[0].minutes, 0.5);
        assert_eq!(snapshot.timeline.len(), 1);
        assert!(snapshot.timeline[0].end_hour > 9.008);
    }
}
