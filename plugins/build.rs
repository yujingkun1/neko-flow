const COMMANDS: &[&str] = &[
    "get_capabilities",
    "request_usage_permission",
    "get_usage_summary",
    "request_screen_time_authorization",
    "get_device_activity_summary",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .ios_path("ios")
        .build();
}
