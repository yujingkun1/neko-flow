const COMMANDS: &[&str] = &[
    "get_capabilities",
    "request_usage_permission",
    "get_usage_summary",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .ios_path("ios")
        .build();
}
