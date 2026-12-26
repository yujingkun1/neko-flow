#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::process::Command;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlatformSnapshot {
    platform: String,
    arch: String,
    is_desktop_shell: bool,
    active_app: Option<String>,
    active_window: Option<String>,
}

#[cfg(target_os = "macos")]
fn read_active_window() -> Option<(String, String)> {
    let output = Command::new("osascript")
    .args(["-e", "tell application \"System Events\" to get {name of first application process whose frontmost is true, name of window 1 of first application process whose frontmost is true}"])
    .output()
    .ok()?;
    let value = String::from_utf8(output.stdout).ok()?;
    let mut parts = value.trim().splitn(2, ", ");
    Some((
        parts.next()?.to_string(),
        parts.next().unwrap_or_default().to_string(),
    ))
}

#[cfg(target_os = "linux")]
fn read_active_window() -> Option<(String, String)> {
    let title = Command::new("xdotool")
        .args(["getactivewindow", "getwindowname"])
        .output()
        .ok()?;
    let window_title = String::from_utf8(title.stdout).ok()?.trim().to_string();
    if window_title.is_empty() {
        return None;
    }
    Some(("Linux desktop".to_string(), window_title))
}

#[cfg(target_os = "windows")]
fn read_active_window() -> Option<(String, String)> {
    let output = Command::new("powershell")
    .args(["-NoProfile", "-NonInteractive", "-Command", "(Get-Process | Where-Object {$_.MainWindowTitle} | Sort-Object CPU -Descending | Select-Object -First 1 | ForEach-Object {$_.ProcessName + '|' + $_.MainWindowTitle})"])
    .output()
    .ok()?;
    let value = String::from_utf8(output.stdout).ok()?;
    let mut parts = value.trim().splitn(2, '|');
    Some((
        parts.next()?.to_string(),
        parts.next().unwrap_or_default().to_string(),
    ))
}

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
fn read_active_window() -> Option<(String, String)> {
    None
}

#[tauri::command]
fn get_platform_snapshot() -> PlatformSnapshot {
    let active = read_active_window();
    PlatformSnapshot {
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        is_desktop_shell: true,
        active_app: active
            .as_ref()
            .map(|window| window.0.clone())
            .or_else(|| std::env::var("NEKO_FLOW_ACTIVE_APP").ok()),
        active_window: active
            .as_ref()
            .map(|window| window.1.clone())
            .or_else(|| std::env::var("NEKO_FLOW_ACTIVE_WINDOW").ok()),
    }
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Welcome back, {name}")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_platform_snapshot, greet])
        .run(tauri::generate_context!())
        .expect("error while running Neko Flow");
}

fn main() {
    run();
}
