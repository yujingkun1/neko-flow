use serde::de::DeserializeOwned;
use tauri::{
    plugin::{PluginApi, PluginHandle},
    AppHandle, Runtime,
};

use crate::models::*;

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_activity_probe);

// initializes the Kotlin or Swift plugin classes
pub fn init<R: Runtime, C: DeserializeOwned>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> crate::Result<ActivityProbe<R>> {
    #[cfg(target_os = "android")]
    let handle = api.register_android_plugin(
        "com.yujingkun.nekoflow.activityprobe",
        "ActivityProbePlugin",
    )?;
    #[cfg(target_os = "ios")]
    let handle = api.register_ios_plugin(init_plugin_activity_probe)?;
    Ok(ActivityProbe(handle))
}

/// Access to the activity-probe APIs.
pub struct ActivityProbe<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> ActivityProbe<R> {
    pub fn get_capabilities(&self) -> crate::Result<MobileCapabilities> {
        self.0
            .run_mobile_plugin("get_capabilities", ())
            .map_err(Into::into)
    }

    pub fn request_usage_permission(&self) -> crate::Result<MobileCapabilities> {
        self.0
            .run_mobile_plugin("request_usage_permission", ())
            .map_err(Into::into)
    }

    pub fn get_usage_summary(&self, payload: UsageSummaryRequest) -> crate::Result<UsageSummary> {
        self.0
            .run_mobile_plugin("get_usage_summary", payload)
            .map_err(Into::into)
    }

    pub fn request_screen_time_authorization(&self) -> crate::Result<MobileCapabilities> {
        self.0
            .run_mobile_plugin("request_screen_time_authorization", ())
            .map_err(Into::into)
    }

    pub fn get_device_activity_summary(
        &self,
        payload: UsageSummaryRequest,
    ) -> crate::Result<UsageSummary> {
        self.0
            .run_mobile_plugin("get_device_activity_summary", payload)
            .map_err(Into::into)
    }
}
