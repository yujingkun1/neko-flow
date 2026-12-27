use serde::{Deserialize, Serialize};

#[derive(Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageSummaryRequest {
    pub start_ms: Option<i64>,
    pub end_ms: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileCapabilities {
    pub platform: String,
    pub can_read_app_usage: bool,
    pub usage_permission_granted: bool,
    pub can_request_usage_permission: bool,
    pub can_read_active_app: bool,
    pub can_report_presence: bool,
    #[serde(default)]
    pub screen_time_available: bool,
    #[serde(default)]
    pub screen_time_authorized: bool,
    #[serde(default)]
    pub can_request_screen_time_authorization: bool,
    #[serde(default)]
    pub can_read_device_activity: bool,
    pub requires_user_action: bool,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUsageEntry {
    pub package_name: String,
    pub app_name: String,
    pub seconds: u64,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageSummary {
    pub start_ms: i64,
    pub end_ms: i64,
    pub total_seconds: u64,
    pub permission_granted: bool,
    pub apps: Vec<AppUsageEntry>,
    pub message: Option<String>,
}
