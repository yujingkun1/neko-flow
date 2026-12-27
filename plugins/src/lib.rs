use tauri::{
    plugin::{Builder, TauriPlugin},
    Manager, Runtime,
};

pub use models::*;

#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;

mod commands;
mod error;
mod models;

pub use error::{Error, Result};

#[cfg(desktop)]
use desktop::ActivityProbe;
#[cfg(mobile)]
use mobile::ActivityProbe;

/// Extensions to [`tauri::App`], [`tauri::AppHandle`] and [`tauri::Window`] to access the activity-probe APIs.
pub trait ActivityProbeExt<R: Runtime> {
    fn activity_probe(&self) -> &ActivityProbe<R>;
}

impl<R: Runtime, T: Manager<R>> crate::ActivityProbeExt<R> for T {
    fn activity_probe(&self) -> &ActivityProbe<R> {
        self.state::<ActivityProbe<R>>().inner()
    }
}

/// Initializes the plugin.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("activity-probe")
        .invoke_handler(tauri::generate_handler![
            commands::get_capabilities,
            commands::request_usage_permission,
            commands::get_usage_summary,
            commands::request_screen_time_authorization,
            commands::get_device_activity_summary
        ])
        .setup(|app, api| {
            #[cfg(mobile)]
            let activity_probe = mobile::init(app, api)?;
            #[cfg(desktop)]
            let activity_probe = desktop::init(app, api)?;
            app.manage(activity_probe);
            Ok(())
        })
        .build()
}
