//! A small, explicit Steamworks adapter.
//!
//! Steam is an optional distribution target. The normal build exposes the
//! same commands but reports that the SDK is disabled. This is important for
//! users who downloaded the standalone build and prevents a local fallback
//! from being mistaken for Steam connectivity.

#![allow(unreachable_code)]

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamworksStatus {
    pub sdk_enabled: bool,
    pub available: bool,
    pub initialized: bool,
    pub configured: bool,
    pub app_id: Option<u32>,
    pub achievements: bool,
    pub stats: bool,
    pub cloud: bool,
    pub message: String,
}

fn configured_app_id() -> Option<u32> {
    ["NEKO_FLOW_STEAM_APP_ID", "STEAM_APP_ID", "SteamAppId"]
        .into_iter()
        .filter_map(|name| std::env::var(name).ok())
        .find_map(|value| {
            let id = value.trim().parse::<u32>().ok()?;
            (id > 0).then_some(id)
        })
}

#[cfg(all(
    feature = "steamworks-sdk",
    not(any(target_os = "android", target_os = "ios"))
))]
mod native {
    use super::{configured_app_id, SteamworksStatus};
    use std::io::{Read, Write};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Mutex, OnceLock};
    use std::time::Duration;

    static CLIENT: OnceLock<Mutex<Option<steamworks::Client>>> = OnceLock::new();
    static CALLBACK_PUMP_STARTED: AtomicBool = AtomicBool::new(false);

    fn client_slot() -> &'static Mutex<Option<steamworks::Client>> {
        CLIENT.get_or_init(|| Mutex::new(None))
    }

    fn is_initialized() -> bool {
        client_slot()
            .lock()
            .map(|guard| guard.is_some())
            .unwrap_or(false)
    }

    fn start_callback_pump() {
        if CALLBACK_PUMP_STARTED.swap(true, Ordering::AcqRel) {
            return;
        }
        std::thread::spawn(|| {
            while is_initialized() {
                if let Ok(guard) = client_slot().lock() {
                    if let Some(client) = guard.as_ref() {
                        client.run_callbacks();
                    }
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            CALLBACK_PUMP_STARTED.store(false, Ordering::Release);
        });
    }

    fn with_client<F, T>(operation: F) -> Result<T, String>
    where
        F: FnOnce(&steamworks::Client) -> Result<T, String>,
    {
        let guard = client_slot()
            .lock()
            .map_err(|error| format!("Steamworks client lock failed: {error}"))?;
        let client = guard
            .as_ref()
            .ok_or_else(|| "Steamworks 尚未初始化，请先从 Steam 启动应用".to_string())?;
        operation(client)
    }

    // Kept for the mobile/standalone fallback branches below. The feature
    // enabled desktop path returns before reaching these branches, while the
    // generic signature keeps every command type-safe on all targets.
    pub(super) fn unsupported<T>() -> Result<T, String> {
        Err("Steamworks fallback is unavailable in this build path".to_string())
    }

    fn valid_name(name: &str, label: &str) -> Result<(), String> {
        if name.trim().is_empty() {
            return Err(format!("{label} 不能为空"));
        }
        if name.as_bytes().contains(&0) {
            return Err(format!("{label} 不能包含 NUL 字符"));
        }
        if name.len() > 255 {
            return Err(format!("{label} 过长"));
        }
        Ok(())
    }

    pub(super) fn status() -> SteamworksStatus {
        let app_id = configured_app_id();
        let initialized = is_initialized();
        let cloud = if initialized {
            with_client(|client| {
                let remote = client.remote_storage();
                Ok(remote.is_cloud_enabled_for_app() && remote.is_cloud_enabled_for_account())
            })
            .unwrap_or(false)
        } else {
            false
        };
        SteamworksStatus {
            sdk_enabled: true,
            available: initialized,
            initialized,
            configured: app_id.is_some(),
            app_id,
            achievements: initialized,
            stats: initialized,
            cloud,
            message: if initialized {
                "Steamworks 已连接，成就、统计与 Steam Cloud 使用真实 API".to_string()
            } else if app_id.is_none() {
                "已编译 Steamworks 支持，但未配置 Steam App ID".to_string()
            } else {
                "已配置 Steam App ID，等待 Steam 客户端和授权运行时".to_string()
            },
        }
    }

    pub(super) fn initialize(app_id: Option<u32>) -> Result<SteamworksStatus, String> {
        if is_initialized() {
            return Ok(status());
        }
        let app_id = app_id
            .or_else(configured_app_id)
            .filter(|id| *id > 0)
            .ok_or_else(|| {
                "缺少 Steam App ID。请传入 appId 或设置 NEKO_FLOW_STEAM_APP_ID".to_string()
            })?;
        let client = steamworks::Client::init_app(app_id).map_err(|error| {
            format!(
                "Steamworks 初始化失败。请确认 Steam 正在运行且账号拥有 App {app_id}。{error:?}"
            )
        })?;
        let mut guard = client_slot()
            .lock()
            .map_err(|error| format!("Steamworks client lock failed: {error}"))?;
        *guard = Some(client);
        drop(guard);
        start_callback_pump();
        Ok(status())
    }

    pub(super) fn shutdown() -> Result<SteamworksStatus, String> {
        let mut guard = client_slot()
            .lock()
            .map_err(|error| format!("Steamworks client lock failed: {error}"))?;
        *guard = None;
        drop(guard);
        Ok(status())
    }

    pub(super) fn unlock_achievement(name: String) -> Result<bool, String> {
        valid_name(&name, "成就 API 名称")?;
        with_client(|client| {
            let stats = client.user_stats();
            stats
                .achievement(&name)
                .set()
                .map_err(|_| format!("Steam 成就不存在或当前统计尚未就绪: {name}"))?;
            stats
                .store_stats()
                .map_err(|_| "Steam 成就已写入内存，但 StoreStats 失败".to_string())?;
            Ok(true)
        })
    }

    pub(super) fn get_achievement(name: String) -> Result<bool, String> {
        valid_name(&name, "成就 API 名称")?;
        with_client(|client| {
            client
                .user_stats()
                .achievement(&name)
                .get()
                .map_err(|_| format!("读取 Steam 成就失败: {name}"))
        })
    }

    pub(super) fn set_stat_int(name: String, value: i32) -> Result<bool, String> {
        valid_name(&name, "统计 API 名称")?;
        with_client(|client| {
            client
                .user_stats()
                .set_stat_i32(&name, value)
                .map_err(|_| format!("写入 Steam 整数统计失败: {name}"))?;
            Ok(true)
        })
    }

    pub(super) fn set_stat_float(name: String, value: f32) -> Result<bool, String> {
        valid_name(&name, "统计 API 名称")?;
        if !value.is_finite() {
            return Err("Steam 浮点统计必须是有限数值".to_string());
        }
        with_client(|client| {
            client
                .user_stats()
                .set_stat_f32(&name, value)
                .map_err(|_| format!("写入 Steam 浮点统计失败: {name}"))?;
            Ok(true)
        })
    }

    pub(super) fn get_stat_int(name: String) -> Result<i32, String> {
        valid_name(&name, "统计 API 名称")?;
        with_client(|client| {
            client
                .user_stats()
                .get_stat_i32(&name)
                .map_err(|_| format!("读取 Steam 整数统计失败: {name}"))
        })
    }

    pub(super) fn get_stat_float(name: String) -> Result<f32, String> {
        valid_name(&name, "统计 API 名称")?;
        with_client(|client| {
            client
                .user_stats()
                .get_stat_f32(&name)
                .map_err(|_| format!("读取 Steam 浮点统计失败: {name}"))
        })
    }

    pub(super) fn store_stats() -> Result<bool, String> {
        with_client(|client| {
            client
                .user_stats()
                .store_stats()
                .map_err(|_| "Steam StoreStats 失败".to_string())?;
            Ok(true)
        })
    }

    pub(super) fn cloud_read(name: String) -> Result<Vec<u8>, String> {
        valid_name(&name, "Steam Cloud 文件名")?;
        with_client(|client| {
            let file = client.remote_storage().file(&name);
            if !file.exists() {
                return Err(format!("Steam Cloud 文件不存在: {name}"));
            }
            let mut reader = file.read();
            let mut data = Vec::new();
            reader
                .read_to_end(&mut data)
                .map_err(|error| format!("读取 Steam Cloud 文件失败: {error}"))?;
            Ok(data)
        })
    }

    pub(super) fn cloud_write(name: String, data: Vec<u8>) -> Result<bool, String> {
        valid_name(&name, "Steam Cloud 文件名")?;
        if data.len() > 16 * 1024 * 1024 {
            return Err("Steam Cloud 单文件限制为 16 MiB".to_string());
        }
        with_client(|client| {
            let file = client.remote_storage().file(&name);
            let mut writer = file.write();
            writer
                .write_all(&data)
                .map_err(|error| format!("写入 Steam Cloud 文件失败: {error}"))?;
            Ok(true)
        })
    }

    pub(super) fn cloud_delete(name: String) -> Result<bool, String> {
        valid_name(&name, "Steam Cloud 文件名")?;
        with_client(|client| Ok(client.remote_storage().file(&name).delete()))
    }
}

#[cfg(not(all(
    feature = "steamworks-sdk",
    not(any(target_os = "android", target_os = "ios"))
)))]
mod native {
    use super::{configured_app_id, SteamworksStatus};

    pub(super) fn status() -> SteamworksStatus {
        SteamworksStatus {
            sdk_enabled: false,
            available: false,
            initialized: false,
            configured: configured_app_id().is_some(),
            app_id: configured_app_id(),
            achievements: false,
            stats: false,
            cloud: false,
            message: "当前构建未启用 Steamworks SDK。Steam 功能不会伪造连接".to_string(),
        }
    }

    pub(super) fn unsupported<T>() -> Result<T, String> {
        Err(status().message)
    }
}

#[tauri::command]
pub fn get_steamworks_status() -> SteamworksStatus {
    native::status()
}

#[tauri::command]
pub fn initialize_steamworks(app_id: Option<u32>) -> Result<SteamworksStatus, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::initialize(app_id);
    }
    let _ = app_id;
    native::unsupported::<SteamworksStatus>()
}

#[tauri::command]
pub fn shutdown_steamworks() -> Result<SteamworksStatus, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::shutdown();
    }
    native::unsupported::<SteamworksStatus>()
}

#[tauri::command]
pub fn unlock_steam_achievement(name: String) -> Result<bool, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::unlock_achievement(name);
    }
    let _ = name;
    native::unsupported::<bool>()
}

#[tauri::command]
pub fn get_steam_achievement(name: String) -> Result<bool, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::get_achievement(name);
    }
    let _ = name;
    native::unsupported::<bool>()
}

#[tauri::command]
pub fn set_steam_stat_int(name: String, value: i32) -> Result<bool, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::set_stat_int(name, value);
    }
    let _ = (name, value);
    native::unsupported::<bool>()
}

#[tauri::command]
pub fn set_steam_stat_float(name: String, value: f32) -> Result<bool, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::set_stat_float(name, value);
    }
    let _ = (name, value);
    native::unsupported::<bool>()
}

#[tauri::command]
pub fn get_steam_stat_int(name: String) -> Result<i32, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::get_stat_int(name);
    }
    let _ = name;
    native::unsupported::<i32>()
}

#[tauri::command]
pub fn get_steam_stat_float(name: String) -> Result<f32, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::get_stat_float(name);
    }
    let _ = name;
    native::unsupported::<f32>()
}

#[tauri::command]
pub fn store_steam_stats() -> Result<bool, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::store_stats();
    }
    native::unsupported::<bool>()
}

#[tauri::command]
pub fn read_steam_cloud(name: String) -> Result<Vec<u8>, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::cloud_read(name);
    }
    let _ = name;
    native::unsupported::<Vec<u8>>()
}

#[tauri::command]
pub fn write_steam_cloud(name: String, data: Vec<u8>) -> Result<bool, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::cloud_write(name, data);
    }
    let _ = (name, data);
    native::unsupported::<bool>()
}

#[tauri::command]
pub fn delete_steam_cloud(name: String) -> Result<bool, String> {
    #[cfg(all(
        feature = "steamworks-sdk",
        not(any(target_os = "android", target_os = "ios"))
    ))]
    {
        return native::cloud_delete(name);
    }
    let _ = name;
    native::unsupported::<bool>()
}

#[cfg(test)]
mod tests {
    use super::configured_app_id;

    #[test]
    fn invalid_app_id_is_not_reported_as_configured() {
        std::env::remove_var("NEKO_FLOW_STEAM_APP_ID");
        std::env::remove_var("STEAM_APP_ID");
        std::env::remove_var("SteamAppId");
        assert_eq!(configured_app_id(), None);
    }

    #[cfg(not(feature = "steamworks-sdk"))]
    #[test]
    fn standalone_status_never_claims_a_steam_connection() {
        let status = super::native::status();
        assert!(!status.sdk_enabled);
        assert!(!status.available);
        assert!(!status.initialized);
        assert!(!status.achievements);
        assert!(!status.stats);
        assert!(!status.cloud);
    }
}
