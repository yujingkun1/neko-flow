#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod activity_store;
mod autostart;
mod browser_bridge;
mod steamworks_bridge;

use serde::Serialize;
use serde_json::json;
use std::io::{Read, Write};
use std::process::Command;
use std::time::Duration;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RichPresenceStatus {
    provider: String,
    available: bool,
    configured: bool,
    message: String,
}

fn rich_presence_status(
    provider: &str,
    available: bool,
    configured: bool,
    message: &str,
) -> RichPresenceStatus {
    RichPresenceStatus {
        provider: provider.to_string(),
        available,
        configured,
        message: message.to_string(),
    }
}

fn discord_ipc_paths() -> Vec<String> {
    #[cfg(windows)]
    {
        return (0..10)
            .map(|index| format!("\\\\?\\pipe\\discord-ipc-{index}"))
            .collect();
    }
    #[cfg(not(windows))]
    {
        let runtime = std::env::var("XDG_RUNTIME_DIR").unwrap_or_else(|_| "/tmp".to_string());
        return (0..10)
            .map(|index| format!("{runtime}/discord-ipc-{index}"))
            .chain((0..10).map(|index| format!("/tmp/discord-ipc-{index}")))
            .collect();
    }
}

fn discord_frame(opcode: u32, value: &serde_json::Value) -> Vec<u8> {
    let body = serde_json::to_vec(value).unwrap_or_default();
    let mut frame = Vec::with_capacity(body.len() + 8);
    frame.extend_from_slice(&opcode.to_le_bytes());
    frame.extend_from_slice(&(body.len() as u32).to_le_bytes());
    frame.extend_from_slice(&body);
    frame
}

fn publish_discord_presence(
    details: &str,
    state: &str,
    started_at: Option<u64>,
) -> Result<(), String> {
    let client_id = std::env::var("NEKO_FLOW_DISCORD_CLIENT_ID")
        .map_err(|_| "未配置 NEKO_FLOW_DISCORD_CLIENT_ID".to_string())?;
    let activity = if details.is_empty() && state.is_empty() {
        serde_json::Value::Null
    } else {
        let mut activity = json!({ "details": details, "state": state, "instance": false });
        if let Some(start) = started_at {
            activity["timestamps"] = json!({ "start": start });
        }
        activity
    };
    let payload = json!({ "cmd": "SET_ACTIVITY", "args": { "pid": std::process::id(), "activity": activity }, "nonce": format!("neko-{}", std::process::id()) });
    let handshake = discord_frame(0, &json!({ "v": 1, "client_id": client_id }));
    let command = discord_frame(1, &payload);
    for path in discord_ipc_paths() {
        #[cfg(unix)]
        let mut stream = match std::os::unix::net::UnixStream::connect(&path) {
            Ok(stream) => stream,
            Err(_) => continue,
        };
        #[cfg(windows)]
        let mut stream = match std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(&path)
        {
            Ok(stream) => stream,
            Err(_) => continue,
        };
        #[cfg(unix)]
        let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
        stream
            .write_all(&handshake)
            .map_err(|error| error.to_string())?;
        let mut header = [0_u8; 8];
        let _ = stream.read_exact(&mut header);
        stream
            .write_all(&command)
            .map_err(|error| error.to_string())?;
        return Ok(());
    }
    Err("没有找到 Discord IPC 客户端".to_string())
}

fn publish_steam_bridge(details: &str, state: &str, started_at: Option<u64>) -> Result<(), String> {
    let url = std::env::var("NEKO_FLOW_STEAM_RPC_URL")
        .map_err(|_| "未配置 NEKO_FLOW_STEAM_RPC_URL".to_string())?;
    let payload = json!({ "appId": std::env::var("NEKO_FLOW_STEAM_APP_ID").ok(), "details": details, "state": state, "startedAt": started_at });
    let output = Command::new("curl")
        .args([
            "-fsS",
            "--max-time",
            "2",
            "-X",
            "POST",
            &url,
            "-H",
            "content-type: application/json",
            "--data",
            &payload.to_string(),
        ])
        .output()
        .map_err(|error| error.to_string())?;
    if output.status.success() {
        Ok(())
    } else {
        Err("Steam 状态桥接返回错误".to_string())
    }
}

#[cfg(desktop)]
use tauri::Emitter;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlatformSnapshot {
    platform: String,
    arch: String,
    is_desktop_shell: bool,
    active_app: Option<String>,
    active_window: Option<String>,
    idle_seconds: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct MousePositionSnapshot {
    x: f64,
    y: f64,
    available: bool,
    source: String,
    reason: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TrackingCapabilities {
    keyboard: bool,
    mouse: bool,
    idle: bool,
    active_window: bool,
    browser_domain: bool,
    keyboard_source: String,
    keyboard_reason: Option<String>,
    source: String,
    reason: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct KeyboardStatsSnapshot {
    available: bool,
    event_count: Option<u64>,
    source: String,
    inferred: bool,
    reason: Option<String>,
}

fn keyboard_capability_reason() -> String {
    match std::env::consts::OS {
        "macos" => "需要 CGEventTap 与辅助功能权限才能统计真实键盘事件".to_string(),
        "windows" => "需要 Windows low-level keyboard hook 才能统计真实键盘事件".to_string(),
        "linux" => "需要 XInput/XRecord 或 evdev 权限才能统计真实键盘事件".to_string(),
        _ => "当前平台未提供真实键盘事件计数".to_string(),
    }
}

fn unavailable_mouse_position(source: &str, reason: &str) -> MousePositionSnapshot {
    MousePositionSnapshot {
        x: 0.0,
        y: 0.0,
        available: false,
        source: source.to_string(),
        reason: Some(reason.to_string()),
    }
}

#[cfg(target_os = "macos")]
fn read_mouse_position() -> MousePositionSnapshot {
    let script = r#"ObjC.import('CoreGraphics'); var event=$.CGEventCreate(null); var point=$.CGEventGetLocation(event); console.log(JSON.stringify({x:Number(point.x),y:Number(point.y)}));"#;
    let output = match Command::new("osascript")
        .args(["-l", "JavaScript", "-e", script])
        .output()
    {
        Ok(output) if output.status.success() => output,
        _ => return unavailable_mouse_position("macos", "macOS 鼠标位置需要辅助功能权限"),
    };
    #[derive(serde::Deserialize)]
    struct Point {
        x: f64,
        y: f64,
    }
    let raw = if output.stdout.is_empty() {
        &output.stderr
    } else {
        &output.stdout
    };
    let point = serde_json::from_slice::<Point>(raw).ok().or_else(|| {
        let text = String::from_utf8_lossy(raw);
        let values: Vec<f64> = text
            .split(|character: char| {
                !(character.is_ascii_digit() || matches!(character, '.' | '-' | '+'))
            })
            .filter_map(|part| part.parse::<f64>().ok())
            .take(2)
            .collect();
        (values.len() == 2).then(|| Point {
            x: values[0],
            y: values[1],
        })
    });
    let Some(point) = point.filter(|point| point.x.is_finite() && point.y.is_finite()) else {
        return unavailable_mouse_position("macos", "无法解析 macOS 鼠标位置");
    };
    let (x, y) = (point.x, point.y);
    if !x.is_finite() || !y.is_finite() {
        return unavailable_mouse_position("macos", "无法解析 macOS 鼠标位置");
    }
    MousePositionSnapshot {
        x,
        y,
        available: true,
        source: "macos-core-graphics".to_string(),
        reason: None,
    }
}

#[cfg(target_os = "windows")]
fn read_mouse_position() -> MousePositionSnapshot {
    let script = r#"
Add-Type @'
using System;
using System.Runtime.InteropServices;
public struct NekoFlowPoint { public int X; public int Y; }
public static class NekoFlowMouse {
  [DllImport("user32.dll")] public static extern bool GetCursorPos(ref NekoFlowPoint point);
}
'@
$point = New-Object NekoFlowPoint
if ([NekoFlowMouse]::GetCursorPos([ref]$point)) { Write-Output ($point.X.ToString() + '|' + $point.Y.ToString()) }
"#;
    let output = match Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
    {
        Ok(output) if output.status.success() => output,
        _ => return unavailable_mouse_position("windows", "Windows 鼠标位置桥接不可用"),
    };
    let value = String::from_utf8_lossy(&output.stdout);
    let mut parts = value.trim().splitn(2, '|');
    let (Some(x), Some(y)) = (parts.next(), parts.next()) else {
        return unavailable_mouse_position("windows", "无法解析 Windows 鼠标位置");
    };
    let (Ok(x), Ok(y)) = (x.trim().parse::<f64>(), y.trim().parse::<f64>()) else {
        return unavailable_mouse_position("windows", "无法解析 Windows 鼠标位置");
    };
    MousePositionSnapshot {
        x,
        y,
        available: true,
        source: "windows-user32".to_string(),
        reason: None,
    }
}

#[cfg(target_os = "linux")]
fn read_mouse_position() -> MousePositionSnapshot {
    let output = match Command::new("xdotool")
        .args(["getmouselocation", "--shell"])
        .output()
    {
        Ok(output) if output.status.success() => output,
        _ => {
            return unavailable_mouse_position(
                "linux",
                "Linux 鼠标桥接需要 xdotool，Wayland 环境可能受限",
            )
        }
    };
    let value = String::from_utf8_lossy(&output.stdout);
    let parse = |prefix: &str| -> Option<f64> {
        value
            .lines()
            .find_map(|line| line.strip_prefix(prefix)?.parse::<f64>().ok())
    };
    let (Some(x), Some(y)) = (parse("X="), parse("Y=")) else {
        return unavailable_mouse_position("linux", "无法解析 Linux 鼠标位置");
    };
    MousePositionSnapshot {
        x,
        y,
        available: true,
        source: "linux-xdotool".to_string(),
        reason: None,
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
fn read_mouse_position() -> MousePositionSnapshot {
    unavailable_mouse_position(std::env::consts::OS, "当前平台暂未提供系统鼠标位置桥接")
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

#[cfg(target_os = "macos")]
fn read_idle_seconds() -> Option<u64> {
    let output = Command::new("ioreg")
        .args(["-c", "IOHIDSystem", "-d", "4"])
        .output()
        .ok()?;
    let value = String::from_utf8_lossy(&output.stdout);
    let nanoseconds = value.lines().find_map(|line| {
        line.split_once("\"HIDIdleTime\" = ")
            .and_then(|(_, raw)| raw.trim().parse::<u64>().ok())
    })?;
    Some(nanoseconds / 1_000_000_000)
}

#[cfg(target_os = "linux")]
fn read_active_window() -> Option<(String, String)> {
    if let Ok(window_id) = Command::new("xdotool")
        .args(["getactivewindow"])
        .output()
        .and_then(|output| {
            if output.status.success() {
                Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
            } else {
                Err(std::io::Error::other(
                    "xdotool could not find the active window",
                ))
            }
        })
    {
        let title = Command::new("xdotool")
            .args(["getwindowname", &window_id])
            .output()
            .ok()
            .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
            .filter(|value| !value.is_empty());
        let app = Command::new("xdotool")
            .args(["getwindowpid", &window_id])
            .output()
            .ok()
            .and_then(|output| {
                String::from_utf8_lossy(&output.stdout)
                    .trim()
                    .parse::<u32>()
                    .ok()
            })
            .and_then(|pid| std::fs::read_to_string(format!("/proc/{pid}/comm")).ok())
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "Linux desktop".to_string());
        if let Some(title) = title {
            return Some((app, title));
        }
    }

    let active_id = Command::new("xprop")
        .args(["-root", "_NET_ACTIVE_WINDOW"])
        .output()
        .ok()
        .map(|output| {
            String::from_utf8_lossy(&output.stdout)
                .split_whitespace()
                .last()?
                .to_string()
        })?;
    let title = Command::new("xprop")
        .args(["-id", &active_id, "_NET_WM_NAME", "WM_NAME"])
        .output()
        .ok()
        .map(|output| String::from_utf8_lossy(&output.stdout).to_string())?
        .lines()
        .find_map(|line| {
            line.split_once(" = ")
                .map(|(_, value)| value.trim_matches('"').to_string())
        })
        .filter(|value| !value.is_empty())?;
    Some(("Linux desktop".to_string(), title))
}

#[cfg(target_os = "linux")]
fn read_idle_seconds() -> Option<u64> {
    if let Ok(output) = Command::new("xprintidle").output() {
        if output.status.success() {
            if let Ok(milliseconds) = String::from_utf8_lossy(&output.stdout)
                .trim()
                .parse::<u64>()
            {
                return Some(milliseconds / 1_000);
            }
        }
    }
    if let Ok(output) = Command::new("xssstate").args(["-i"]).output() {
        if output.status.success() {
            if let Ok(milliseconds) = String::from_utf8_lossy(&output.stdout)
                .trim()
                .parse::<u64>()
            {
                return Some(milliseconds / 1_000);
            }
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn read_active_window() -> Option<(String, String)> {
    let script = r#"
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class NekoFlowWindow {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
'@
$handle = [NekoFlowWindow]::GetForegroundWindow()
$pid = 0
[NekoFlowWindow]::GetWindowThreadProcessId($handle, [ref]$pid) | Out-Null
$process = Get-Process -Id $pid -ErrorAction SilentlyContinue
$title = New-Object System.Text.StringBuilder 512
[NekoFlowWindow]::GetWindowText($handle, $title, $title.Capacity) | Out-Null
if ($process -and $title.Length -gt 0) { Write-Output ($process.ProcessName + '|' + $title.ToString()) }
"#;
    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
        .ok()?;
    let value = String::from_utf8(output.stdout).ok()?;
    let mut parts = value.trim().splitn(2, '|');
    Some((
        parts.next()?.to_string(),
        parts.next().unwrap_or_default().to_string(),
    ))
}

#[cfg(target_os = "windows")]
fn read_idle_seconds() -> Option<u64> {
    let script = r#"
Add-Type @'
using System;
using System.Runtime.InteropServices;
public struct NekoFlowLastInputInfo { public uint cbSize; public uint dwTime; }
public static class NekoFlowIdle {
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref NekoFlowLastInputInfo info);
}
'@
$info = New-Object NekoFlowLastInputInfo
$info.cbSize = [Runtime.InteropServices.Marshal]::SizeOf($info)
if ([NekoFlowIdle]::GetLastInputInfo([ref]$info)) {
  $elapsed = [uint32]([Environment]::TickCount) - $info.dwTime
  Write-Output ([math]::Floor($elapsed / 1000))
}
"#;
    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
        .ok()?;
    String::from_utf8_lossy(&output.stdout)
        .trim()
        .parse::<u64>()
        .ok()
}

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
fn read_active_window() -> Option<(String, String)> {
    None
}

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
fn read_idle_seconds() -> Option<u64> {
    None
}

#[tauri::command]
fn get_platform_snapshot() -> PlatformSnapshot {
    let active = read_active_window();
    PlatformSnapshot {
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        is_desktop_shell: cfg!(desktop),
        active_app: active
            .as_ref()
            .map(|window| window.0.clone())
            .or_else(|| std::env::var("NEKO_FLOW_ACTIVE_APP").ok()),
        active_window: active
            .as_ref()
            .map(|window| window.1.clone())
            .or_else(|| std::env::var("NEKO_FLOW_ACTIVE_WINDOW").ok()),
        idle_seconds: read_idle_seconds(),
    }
}

#[tauri::command]
fn get_mouse_position() -> MousePositionSnapshot {
    read_mouse_position()
}

#[tauri::command]
fn get_rich_presence_status(provider: String) -> RichPresenceStatus {
    match provider.as_str() {
        "discord" => {
            let configured = std::env::var("NEKO_FLOW_DISCORD_CLIENT_ID").is_ok();
            rich_presence_status(
                "discord",
                false,
                configured,
                if configured {
                    "等待 Discord 客户端 IPC"
                } else {
                    "设置 NEKO_FLOW_DISCORD_CLIENT_ID 后启用"
                },
            )
        }
        "steam" => {
            let configured = std::env::var("NEKO_FLOW_STEAM_RPC_URL").is_ok()
                || std::env::var("NEKO_FLOW_STEAM_APP_ID").is_ok();
            rich_presence_status(
                "steam",
                false,
                configured,
                if configured {
                    "等待 Steam 状态桥接"
                } else {
                    "设置 NEKO_FLOW_STEAM_RPC_URL 后启用"
                },
            )
        }
        _ => rich_presence_status(&provider, false, false, "未知状态提供方"),
    }
}

#[tauri::command]
fn publish_rich_presence(
    provider: String,
    details: String,
    state: String,
    started_at: Option<u64>,
) -> RichPresenceStatus {
    let result = match provider.as_str() {
        "discord" => publish_discord_presence(&details, &state, started_at),
        "steam" => publish_steam_bridge(&details, &state, started_at),
        _ => Err("未知状态提供方".to_string()),
    };
    match result {
        Ok(()) => rich_presence_status(&provider, true, true, "状态已同步"),
        Err(message) => rich_presence_status(&provider, false, false, &message),
    }
}

fn looks_like_browser(app: &str, title: &str) -> bool {
    let value = format!("{app} {title}").to_lowercase();
    [
        "chrome",
        "chromium",
        "firefox",
        "safari",
        "edge",
        "brave",
        "arc",
        "opera",
        "vivaldi",
        "浏览器",
    ]
    .iter()
    .any(|keyword| value.contains(keyword))
}

#[tauri::command]
fn get_keyboard_stats() -> KeyboardStatsSnapshot {
    KeyboardStatsSnapshot {
        available: false,
        event_count: None,
        source: "idle-only".to_string(),
        inferred: false,
        reason: Some(keyboard_capability_reason()),
    }
}

#[tauri::command]
fn get_tracking_capabilities() -> TrackingCapabilities {
    let mouse = read_mouse_position();
    let active = read_active_window();
    let idle = read_idle_seconds();
    let active_window = active.is_some();
    let browser_domain = active
        .as_ref()
        .map(|(app, title)| looks_like_browser(app, title))
        .unwrap_or(false)
        || browser_bridge::get_browser_domain().domain.is_some();
    let mut reasons = Vec::new();
    if !mouse.available {
        if let Some(reason) = mouse.reason {
            reasons.push(reason);
        }
    }
    if idle.is_none() {
        reasons.push("系统空闲时间桥接不可用".to_string());
    }
    if !active_window {
        reasons.push("活动窗口桥接不可用".to_string());
    }
    TrackingCapabilities {
        // Native idle time is intentionally not reported as keyboard events.
        // A true key count requires a platform event tap/hook and explicit user permission.
        keyboard: false,
        keyboard_source: "idle-only".to_string(),
        keyboard_reason: Some(keyboard_capability_reason()),
        mouse: mouse.available,
        idle: idle.is_some(),
        active_window,
        browser_domain,
        source: std::env::consts::OS.to_string(),
        reason: (!reasons.is_empty()).then(|| reasons.join("；")),
    }
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Welcome back, {name}")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .setup(|app| {
            #[cfg(desktop)]
            browser_bridge::initialize(&app.handle()).map_err(std::io::Error::other)?;
            activity_store::initialize(&app.handle()).map_err(std::io::Error::other)?;
            Ok(())
        })
        .plugin(tauri_plugin_activity_probe::init())
        .invoke_handler(tauri::generate_handler![
            get_platform_snapshot,
            get_mouse_position,
            get_rich_presence_status,
            publish_rich_presence,
            get_tracking_capabilities,
            get_keyboard_stats,
            steamworks_bridge::get_steamworks_status,
            steamworks_bridge::initialize_steamworks,
            steamworks_bridge::shutdown_steamworks,
            steamworks_bridge::unlock_steam_achievement,
            steamworks_bridge::get_steam_achievement,
            steamworks_bridge::set_steam_stat_int,
            steamworks_bridge::set_steam_stat_float,
            steamworks_bridge::get_steam_stat_int,
            steamworks_bridge::get_steam_stat_float,
            steamworks_bridge::store_steam_stats,
            steamworks_bridge::read_steam_cloud,
            steamworks_bridge::write_steam_cloud,
            steamworks_bridge::delete_steam_cloud,
            browser_bridge::get_browser_domain,
            browser_bridge::get_browser_bridge_info,
            autostart::get_autostart_capabilities,
            autostart::set_autostart,
            activity_store::record_activity_sample,
            activity_store::get_activity_snapshot,
            greet
        ]);
    #[cfg(desktop)]
    let builder = builder.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_shortcuts(["CommandOrControl+Shift+F", "CommandOrControl+Alt+N"])
            .expect("invalid global focus shortcut")
            .with_handler(|app, _shortcut, event| {
                if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                    let _ = app.emit_to("main", "global-focus-shortcut", "toggle");
                    let _ = app.emit_to("companion", "global-focus-shortcut", "toggle");
                }
            })
            .build(),
    );
    builder
        .run(tauri::generate_context!())
        .expect("error while running Neko Flow");
}

fn main() {
    run();
}
