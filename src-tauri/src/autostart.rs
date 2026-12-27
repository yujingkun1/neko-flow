use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[allow(dead_code)]
const APP_NAME: &str = "Neko Flow";
const LAUNCH_AGENT_LABEL: &str = "com.yujingkun.nekoflow";
const WINDOWS_RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutostartCapabilities {
    pub platform: String,
    pub supported: bool,
    pub enabled: bool,
    pub mechanism: Option<String>,
    pub location: Option<String>,
    pub reason: Option<String>,
}

#[allow(dead_code)]
#[derive(Debug, Clone)]
enum AutostartLocation {
    MacLaunchAgent(PathBuf),
    LinuxDesktopEntry(PathBuf),
    WindowsRegistry,
}

fn home_directory() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("USERPROFILE")
            .map(PathBuf::from)
            .or_else(|| {
                let drive = std::env::var_os("HOMEDRIVE")?;
                let path = std::env::var_os("HOMEPATH")?;
                Some(PathBuf::from(drive).join(path))
            })
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("HOME").map(PathBuf::from)
    }
}

fn autostart_location() -> Result<AutostartLocation, String> {
    #[cfg(target_os = "macos")]
    {
        let home = home_directory().ok_or_else(|| "无法确定 macOS 用户目录".to_string())?;
        return Ok(AutostartLocation::MacLaunchAgent(
            home.join("Library/LaunchAgents")
                .join(format!("{LAUNCH_AGENT_LABEL}.plist")),
        ));
    }
    #[cfg(target_os = "linux")]
    {
        let config_home = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .or_else(|| home_directory().map(|home| home.join(".config")))
            .ok_or_else(|| "无法确定 Linux XDG 配置目录".to_string())?;
        return Ok(AutostartLocation::LinuxDesktopEntry(
            config_home.join("autostart/neko-flow.desktop"),
        ));
    }
    #[cfg(target_os = "windows")]
    {
        return Ok(AutostartLocation::WindowsRegistry);
    }
    #[allow(unreachable_code)]
    Err(format!(
        "当前平台 {} 暂不支持自动启动",
        std::env::consts::OS
    ))
}

fn location_string(location: &AutostartLocation) -> String {
    match location {
        AutostartLocation::MacLaunchAgent(path) | AutostartLocation::LinuxDesktopEntry(path) => {
            path.display().to_string()
        }
        AutostartLocation::WindowsRegistry => WINDOWS_RUN_KEY.to_string(),
    }
}

fn mechanism(location: &AutostartLocation) -> &'static str {
    match location {
        AutostartLocation::MacLaunchAgent(_) => "launch-agent",
        AutostartLocation::LinuxDesktopEntry(_) => "xdg-autostart",
        AutostartLocation::WindowsRegistry => "hkcu-run",
    }
}

fn is_enabled(location: &AutostartLocation) -> bool {
    match location {
        AutostartLocation::MacLaunchAgent(path) | AutostartLocation::LinuxDesktopEntry(path) => {
            path.is_file()
        }
        AutostartLocation::WindowsRegistry => windows_registry_is_enabled(),
    }
}

fn capabilities() -> AutostartCapabilities {
    match autostart_location() {
        Ok(location) => AutostartCapabilities {
            platform: std::env::consts::OS.to_string(),
            supported: true,
            enabled: is_enabled(&location),
            mechanism: Some(mechanism(&location).to_string()),
            location: Some(location_string(&location)),
            reason: None,
        },
        Err(reason) => AutostartCapabilities {
            platform: std::env::consts::OS.to_string(),
            supported: false,
            enabled: false,
            mechanism: None,
            location: None,
            reason: Some(reason),
        },
    }
}

fn current_executable() -> Result<PathBuf, String> {
    std::env::current_exe().map_err(|error| format!("无法确定 Neko Flow 可执行文件路径: {error}"))
}

fn escape_xml(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn launch_agent_plist(executable: &Path) -> String {
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n<dict>\n  <key>Label</key>\n  <string>{}</string>\n  <key>ProgramArguments</key>\n  <array>\n    <string>{}</string>\n  </array>\n  <key>RunAtLoad</key>\n  <true/>\n</dict>\n</plist>\n",
        LAUNCH_AGENT_LABEL,
        escape_xml(&executable.display().to_string()),
    )
}

#[allow(dead_code)]
fn escape_desktop_exec(value: &str) -> String {
    let escaped = value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('`', "\\`")
        .replace('$', "\\$");
    format!("\"{escaped}\"")
}

#[allow(dead_code)]
fn linux_desktop_entry(executable: &Path) -> String {
    format!(
        "[Desktop Entry]\nType=Application\nName={APP_NAME}\nComment=Open Neko Flow when you sign in\nExec={}\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
        escape_desktop_exec(&executable.display().to_string()),
    )
}

fn write_file(path: &Path, contents: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("无法创建自动启动目录 {}: {error}", parent.display()))?;
    }
    fs::write(path, contents)
        .map_err(|error| format!("无法写入自动启动文件 {}: {error}", path.display()))
}

#[cfg(unix)]
fn set_private_permissions(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    if let Ok(metadata) = fs::metadata(path) {
        let mut permissions = metadata.permissions();
        permissions.set_mode(0o600);
        let _ = fs::set_permissions(path, permissions);
    }
}

#[cfg(not(unix))]
fn set_private_permissions(_path: &Path) {}

#[cfg(target_os = "macos")]
fn macos_set_autostart(enabled: bool, path: &Path) -> Result<(), String> {
    if enabled {
        let executable = current_executable()?;
        write_file(path, &launch_agent_plist(&executable))?;
        set_private_permissions(path);
        let uid = Command::new("id")
            .arg("-u")
            .output()
            .map_err(|error| format!("无法读取当前 macOS 用户 ID: {error}"))?;
        let uid = String::from_utf8_lossy(&uid.stdout).trim().to_string();
        if uid.is_empty() {
            let _ = fs::remove_file(path);
            return Err("无法读取当前 macOS 用户 ID".to_string());
        }
        let target = format!("gui/{uid}");
        let service_target = format!("gui/{uid}/{LAUNCH_AGENT_LABEL}");
        let _ = Command::new("launchctl")
            .args(["bootout", &service_target])
            .output();
        let output = Command::new("launchctl")
            .args(["bootstrap", &target, path.to_string_lossy().as_ref()])
            .output()
            .map_err(|error| format!("无法注册 macOS LaunchAgent: {error}"))?;
        if !output.status.success() {
            let _ = fs::remove_file(path);
            return Err(format!(
                "macOS LaunchAgent 注册失败: {}",
                String::from_utf8_lossy(&output.stderr).trim()
            ));
        }
        return Ok(());
    }

    if let Ok(uid) = Command::new("id").arg("-u").output() {
        let uid = String::from_utf8_lossy(&uid.stdout).trim().to_string();
        let target = format!("gui/{uid}/{LAUNCH_AGENT_LABEL}");
        let _ = Command::new("launchctl")
            .args(["bootout", &target])
            .output();
    }
    if path.exists() {
        fs::remove_file(path).map_err(|error| format!("无法移除 macOS LaunchAgent: {error}"))?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
fn linux_set_autostart(enabled: bool, path: &Path) -> Result<(), String> {
    if enabled {
        let executable = current_executable()?;
        write_file(path, &linux_desktop_entry(&executable))?;
        set_private_permissions(path);
        return Ok(());
    }
    if path.exists() {
        fs::remove_file(path)
            .map_err(|error| format!("无法移除 Linux XDG 自动启动文件: {error}"))?;
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn windows_registry_value(executable: &Path) -> String {
    format!("\"{}\"", executable.display())
}

#[cfg(target_os = "windows")]
fn windows_registry_is_enabled() -> bool {
    Command::new("reg")
        .args(["QUERY", WINDOWS_RUN_KEY, "/v", APP_NAME])
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn windows_registry_is_enabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn windows_set_autostart(enabled: bool) -> Result<(), String> {
    if enabled {
        let executable = current_executable()?;
        let value = windows_registry_value(&executable);
        let output = Command::new("reg")
            .args([
                "ADD",
                WINDOWS_RUN_KEY,
                "/v",
                APP_NAME,
                "/t",
                "REG_SZ",
                "/d",
                value.as_str(),
                "/f",
            ])
            .output()
            .map_err(|error| format!("无法写入 Windows 启动注册表: {error}"))?;
        if !output.status.success() {
            return Err(format!(
                "Windows 启动注册表写入失败: {}",
                String::from_utf8_lossy(&output.stderr).trim()
            ));
        }
        return Ok(());
    }

    let _ = Command::new("reg")
        .args(["DELETE", WINDOWS_RUN_KEY, "/v", APP_NAME, "/f"])
        .output();
    Ok(())
}

#[tauri::command]
pub fn get_autostart_capabilities() -> AutostartCapabilities {
    capabilities()
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> Result<AutostartCapabilities, String> {
    let location = autostart_location()?;
    match (&location, enabled) {
        #[cfg(target_os = "macos")]
        (AutostartLocation::MacLaunchAgent(path), enabled) => macos_set_autostart(enabled, path)?,
        #[cfg(target_os = "linux")]
        (AutostartLocation::LinuxDesktopEntry(path), enabled) => {
            linux_set_autostart(enabled, path)?
        }
        #[cfg(target_os = "windows")]
        (AutostartLocation::WindowsRegistry, enabled) => windows_set_autostart(enabled)?,
        _ => return Err("当前平台暂不支持自动启动".to_string()),
    }
    Ok(capabilities())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn launch_agent_plist_contains_escaped_executable() {
        let plist = launch_agent_plist(Path::new(
            "/Applications/Neko & Flow.app/Contents/MacOS/neko",
        ));
        assert!(plist.contains("com.yujingkun.nekoflow"));
        assert!(plist.contains("/Applications/Neko &amp; Flow.app/Contents/MacOS/neko"));
        assert!(plist.contains("<key>RunAtLoad</key>"));
    }

    #[test]
    fn linux_desktop_entry_quotes_paths_with_spaces() {
        let entry = linux_desktop_entry(Path::new("/opt/Neko Flow/neko-flow"));
        assert!(entry.contains("Exec=\"/opt/Neko Flow/neko-flow\""));
        assert!(entry.contains("X-GNOME-Autostart-enabled=true"));
    }

    #[test]
    fn desktop_exec_escapes_shell_sensitive_characters() {
        let entry = linux_desktop_entry(Path::new("/tmp/Neko $Flow/`pet`\\neko"));
        assert!(entry.contains("\\$Flow"));
        assert!(entry.contains("\\`pet\\`"));
        assert!(entry.contains("\\\\neko"));
    }
}
