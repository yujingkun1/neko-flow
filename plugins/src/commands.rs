use tauri::{command, AppHandle, Runtime};

use crate::models::*;
use crate::ActivityProbeExt;
use crate::Result;

#[command]
pub(crate) async fn get_capabilities<R: Runtime>(app: AppHandle<R>) -> Result<MobileCapabilities> {
    app.activity_probe().get_capabilities()
}

#[command]
pub(crate) async fn request_usage_permission<R: Runtime>(
    app: AppHandle<R>,
) -> Result<MobileCapabilities> {
    app.activity_probe().request_usage_permission()
}

#[command]
pub(crate) async fn get_usage_summary<R: Runtime>(
    app: AppHandle<R>,
    payload: UsageSummaryRequest,
) -> Result<UsageSummary> {
    app.activity_probe().get_usage_summary(payload)
}

#[command]
pub(crate) async fn request_screen_time_authorization<R: Runtime>(
    app: AppHandle<R>,
) -> Result<MobileCapabilities> {
    app.activity_probe().request_screen_time_authorization()
}

#[command]
pub(crate) async fn get_device_activity_summary<R: Runtime>(
    app: AppHandle<R>,
    payload: UsageSummaryRequest,
) -> Result<UsageSummary> {
    app.activity_probe().get_device_activity_summary(payload)
}
