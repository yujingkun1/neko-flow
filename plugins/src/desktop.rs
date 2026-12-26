use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Runtime};

use crate::models::*;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn init<R: Runtime, C: DeserializeOwned>(
    app: &AppHandle<R>,
    _api: PluginApi<R, C>,
) -> crate::Result<ActivityProbe<R>> {
    Ok(ActivityProbe(app.clone()))
}

/// Access to the activity-probe APIs.
pub struct ActivityProbe<R: Runtime>(AppHandle<R>);

impl<R: Runtime> ActivityProbe<R> {
    pub fn get_capabilities(&self) -> crate::Result<MobileCapabilities> {
        Ok(MobileCapabilities {
            platform: std::env::consts::OS.to_string(),
            can_read_app_usage: true,
            usage_permission_granted: true,
            can_request_usage_permission: false,
            can_read_active_app: true,
            can_report_presence: true,
            requires_user_action: false,
            message: None,
        })
    }

    pub fn request_usage_permission(&self) -> crate::Result<MobileCapabilities> {
        self.get_capabilities()
    }

    pub fn get_usage_summary(&self, _payload: UsageSummaryRequest) -> crate::Result<UsageSummary> {
        let end_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64;
        Ok(UsageSummary {
            start_ms: end_ms - 86_400_000,
            end_ms,
            total_seconds: 0,
            permission_granted: true,
            apps: Vec::new(),
            message: Some("桌面端使用本地 SQLite 时间轴记录应用时长".to_string()),
        })
    }
}
