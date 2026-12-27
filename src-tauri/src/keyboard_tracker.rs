//! Privacy-safe system keyboard event counting.
//!
//! The tracker never reads key codes or text. It increments one process-local
//! counter for each key-down event and exposes only the aggregate count. The
//! macOS implementation uses a listen-only CGEventTap and therefore requires
//! the user's Accessibility permission. Other platforms deliberately remain an
//! explicit unavailable fallback until a native hook can be shipped and tested
//! with the corresponding permissions.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyboardStatsSnapshot {
    pub available: bool,
    pub event_count: Option<u64>,
    pub source: String,
    pub inferred: bool,
    pub reason: Option<String>,
}

#[cfg(target_os = "macos")]
mod macos {
    use super::KeyboardStatsSnapshot;
    use std::ffi::c_void;
    use std::ptr;
    use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
    use std::sync::{Mutex, OnceLock};
    use std::thread;

    type CFIndex = isize;
    type CFAllocatorRef = *const c_void;
    type CFRunLoopRef = *mut c_void;
    type CFRunLoopSourceRef = *mut c_void;
    type CFStringRef = *const c_void;
    type CFMachPortRef = *mut c_void;
    type CGEventTapProxy = *mut c_void;
    type CGEventRef = *const c_void;

    const K_CG_SESSION_EVENT_TAP: u32 = 1;
    const K_CG_HEAD_INSERT_EVENT_TAP: u32 = 0;
    const K_CG_EVENT_TAP_OPTION_LISTEN_ONLY: u32 = 1;
    const K_CG_EVENT_KEY_DOWN: u32 = 10;
    const K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT: u32 = 0xFFFFFFFE;
    const K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT: u32 = 0xFFFFFFFF;
    const EVENT_MASK_KEY_DOWN: u64 = 1u64 << K_CG_EVENT_KEY_DOWN;

    static KEY_COUNT: AtomicU64 = AtomicU64::new(0);
    static TAP_HANDLE: AtomicUsize = AtomicUsize::new(0);
    static START_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGEventTapCreate(
            tap: u32,
            place: u32,
            options: u32,
            events_of_interest: u64,
            callback: CGEventTapCallBack,
            user_info: *mut c_void,
        ) -> CFMachPortRef;
        fn CGEventTapEnable(tap: CFMachPortRef, enable: bool);
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFMachPortCreateRunLoopSource(
            allocator: CFAllocatorRef,
            port: CFMachPortRef,
            order: CFIndex,
        ) -> CFRunLoopSourceRef;
        fn CFRunLoopGetCurrent() -> CFRunLoopRef;
        fn CFRunLoopAddSource(
            run_loop: CFRunLoopRef,
            source: CFRunLoopSourceRef,
            mode: CFStringRef,
        );
        fn CFRunLoopRun();
        static kCFRunLoopCommonModes: CFStringRef;
    }

    type CGEventTapCallBack = Option<
        unsafe extern "C" fn(
            proxy: CGEventTapProxy,
            event_type: u32,
            event: CGEventRef,
            user_info: *mut c_void,
        ) -> CGEventRef,
    >;

    unsafe extern "C" fn event_callback(
        _proxy: CGEventTapProxy,
        event_type: u32,
        event: CGEventRef,
        _user_info: *mut c_void,
    ) -> CGEventRef {
        if event_type == K_CG_EVENT_KEY_DOWN && !event.is_null() {
            KEY_COUNT.fetch_add(1, Ordering::Relaxed);
        } else if event_type == K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT
            || event_type == K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT
        {
            let tap = TAP_HANDLE.load(Ordering::Acquire) as CFMachPortRef;
            if !tap.is_null() {
                CGEventTapEnable(tap, true);
            }
        }
        event
    }

    fn permission_reason() -> String {
        "macOS 键盘事件 tap 未获得辅助功能权限，请在系统设置的隐私与安全性 > 辅助功能中允许 Neko Flow".to_string()
    }

    pub(super) fn initialize() -> Result<(), String> {
        let _guard = START_LOCK
            .get_or_init(|| Mutex::new(()))
            .lock()
            .map_err(|_| "macOS 键盘事件 tap 状态锁不可用".to_string())?;
        if TAP_HANDLE.load(Ordering::Acquire) != 0 {
            return Ok(());
        }
        let tap = unsafe {
            CGEventTapCreate(
                K_CG_SESSION_EVENT_TAP,
                K_CG_HEAD_INSERT_EVENT_TAP,
                K_CG_EVENT_TAP_OPTION_LISTEN_ONLY,
                EVENT_MASK_KEY_DOWN,
                Some(event_callback),
                ptr::null_mut(),
            )
        };
        if tap.is_null() {
            return Err(permission_reason());
        }
        TAP_HANDLE.store(tap as usize, Ordering::Release);
        thread::Builder::new()
            .name("neko-flow-macos-keyboard-tap".to_string())
            .spawn(|| unsafe {
                let tap = TAP_HANDLE.load(Ordering::Acquire) as CFMachPortRef;
                if tap.is_null() {
                    return;
                }
                let source = CFMachPortCreateRunLoopSource(ptr::null(), tap, 0);
                if source.is_null() {
                    TAP_HANDLE.store(0, Ordering::Release);
                    return;
                }
                let run_loop = CFRunLoopGetCurrent();
                if run_loop.is_null() {
                    TAP_HANDLE.store(0, Ordering::Release);
                    return;
                }
                CFRunLoopAddSource(run_loop, source, kCFRunLoopCommonModes);
                CFRunLoopRun();
            })
            .map(|_| ())
            .map_err(|error| {
                TAP_HANDLE.store(0, Ordering::Release);
                format!("无法启动 macOS 键盘事件 tap: {error}")
            })
    }

    pub(super) fn snapshot() -> KeyboardStatsSnapshot {
        match initialize() {
            Ok(()) => KeyboardStatsSnapshot {
                available: true,
                event_count: Some(KEY_COUNT.load(Ordering::Relaxed)),
                source: "macos-cgeventtap".to_string(),
                inferred: false,
                reason: None,
            },
            Err(reason) => KeyboardStatsSnapshot {
                available: false,
                event_count: None,
                source: "macos-cgeventtap".to_string(),
                inferred: false,
                reason: Some(reason),
            },
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod other {
    use super::KeyboardStatsSnapshot;

    pub(super) fn initialize() -> Result<(), String> {
        Ok(())
    }

    pub(super) fn snapshot() -> KeyboardStatsSnapshot {
        KeyboardStatsSnapshot {
            available: false,
            event_count: None,
            source: "idle-only".to_string(),
            inferred: false,
            reason: Some(match std::env::consts::OS {
                "windows" => {
                    "需要 Windows low-level keyboard hook 才能统计真实键盘事件".to_string()
                }
                "linux" => "需要 XInput/XRecord 或 evdev 权限才能统计真实键盘事件".to_string(),
                _ => "当前平台未提供真实键盘事件计数".to_string(),
            }),
        }
    }
}

#[cfg(target_os = "macos")]
pub fn initialize() -> Result<(), String> {
    macos::initialize()
}

#[cfg(not(target_os = "macos"))]
pub fn initialize() -> Result<(), String> {
    other::initialize()
}

#[cfg(target_os = "macos")]
pub fn snapshot() -> KeyboardStatsSnapshot {
    macos::snapshot()
}

#[cfg(not(target_os = "macos"))]
pub fn snapshot() -> KeyboardStatsSnapshot {
    other::snapshot()
}

#[cfg(test)]
mod tests {
    use super::snapshot;

    #[test]
    fn never_reports_inferred_keyboard_events() {
        let result = snapshot();
        assert!(!result.inferred);
        if !result.available {
            assert!(result.event_count.is_none());
        }
    }
}
