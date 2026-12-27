//! Privacy-safe system keyboard event counting.
//!
//! The tracker never reads key codes or text. It increments one process-local
//! counter for each key-down event and exposes only the aggregate count. The
//! macOS uses a listen-only CGEventTap, Windows uses a low-level keyboard hook,
//! and Linux reads keyboard-class evdev devices. Each implementation exposes
//! only an aggregate count and returns an explicit permission/platform reason
//! when the native input source cannot be opened.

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

#[cfg(target_os = "windows")]
mod windows {
    use super::KeyboardStatsSnapshot;
    use std::ffi::c_void;
    use std::ptr;
    use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
    use std::sync::mpsc;
    use std::sync::{Mutex, OnceLock};
    use std::thread;

    type HHOOK = isize;
    type HINSTANCE = *mut c_void;
    type LRESULT = isize;
    type WPARAM = usize;
    type LPARAM = isize;
    type UINT = u32;

    const WH_KEYBOARD_LL: i32 = 13;
    const WM_KEYDOWN: UINT = 0x0100;
    const WM_SYSKEYDOWN: UINT = 0x0104;

    static KEY_COUNT: AtomicU64 = AtomicU64::new(0);
    static STARTED: AtomicUsize = AtomicUsize::new(0);
    static START_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }

    #[repr(C)]
    struct Msg {
        hwnd: *mut c_void,
        message: UINT,
        w_param: WPARAM,
        l_param: LPARAM,
        time: u32,
        pt: Point,
        l_private: u32,
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SetWindowsHookExW(
            id_hook: i32,
            lpfn: Option<unsafe extern "system" fn(i32, WPARAM, LPARAM) -> LRESULT>,
            h_mod: HINSTANCE,
            dw_thread_id: u32,
        ) -> HHOOK;
        fn CallNextHookEx(h_hook: HHOOK, n_code: i32, w_param: WPARAM, l_param: LPARAM) -> LRESULT;
        fn GetMessageW(msg: *mut Msg, hwnd: *mut c_void, min: UINT, max: UINT) -> i32;
        fn TranslateMessage(msg: *const Msg) -> i32;
        fn DispatchMessageW(msg: *const Msg) -> LRESULT;
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetLastError() -> u32;
    }

    unsafe extern "system" fn keyboard_proc(
        code: i32,
        w_param: WPARAM,
        l_param: LPARAM,
    ) -> LRESULT {
        if code >= 0 && (w_param as UINT == WM_KEYDOWN || w_param as UINT == WM_SYSKEYDOWN) {
            KEY_COUNT.fetch_add(1, Ordering::Relaxed);
        }
        CallNextHookEx(0, code, w_param, l_param)
    }

    fn unavailable_reason(error: Option<u32>) -> String {
        match error {
            Some(code) => format!(
                "Windows low-level keyboard hook 不可用（错误码 {code}）。请检查桌面权限或安全软件拦截"
            ),
            None => "Windows low-level keyboard hook 不可用，请检查桌面权限或安全软件拦截".to_string(),
        }
    }

    pub(super) fn initialize() -> Result<(), String> {
        let _guard = START_LOCK
            .get_or_init(|| Mutex::new(()))
            .lock()
            .map_err(|_| "Windows 键盘 hook 状态锁不可用".to_string())?;
        if STARTED.load(Ordering::Acquire) != 0 {
            return Ok(());
        }
        // WH_KEYBOARD_LL dispatches callbacks through the message queue of
        // the installing thread. Keep installation and GetMessage together.
        let (ready_tx, ready_rx) = mpsc::channel();
        thread::Builder::new()
            .name("neko-flow-windows-keyboard-hook".to_string())
            .spawn(move || unsafe {
                let hook =
                    SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), ptr::null_mut(), 0);
                if hook == 0 {
                    let error = GetLastError();
                    let _ = ready_tx.send(Err(unavailable_reason(Some(error))));
                    return;
                }
                STARTED.store(1, Ordering::Release);
                let _ = ready_tx.send(Ok(()));
                let mut msg = Msg {
                    hwnd: ptr::null_mut(),
                    message: 0,
                    w_param: 0,
                    l_param: 0,
                    time: 0,
                    pt: Point { x: 0, y: 0 },
                    l_private: 0,
                };
                loop {
                    let result = GetMessageW(&mut msg, ptr::null_mut(), 0, 0);
                    if result <= 0 {
                        break;
                    }
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            })
            .map_err(|error| format!("无法启动 Windows 键盘 hook 消息循环: {error}"))?;
        match ready_rx.recv_timeout(std::time::Duration::from_secs(2)) {
            Ok(result) => result,
            Err(error) => {
                STARTED.store(0, Ordering::Release);
                Err(format!("Windows 键盘 hook 初始化超时: {error}"))
            }
        }
    }

    pub(super) fn snapshot() -> KeyboardStatsSnapshot {
        match initialize() {
            Ok(()) => KeyboardStatsSnapshot {
                available: true,
                event_count: Some(KEY_COUNT.load(Ordering::Relaxed)),
                source: "windows-low-level-hook".to_string(),
                inferred: false,
                reason: None,
            },
            Err(reason) => KeyboardStatsSnapshot {
                available: false,
                event_count: None,
                source: "windows-low-level-hook".to_string(),
                inferred: false,
                reason: Some(reason),
            },
        }
    }
}

#[cfg(target_os = "linux")]
mod linux {
    use super::KeyboardStatsSnapshot;
    use std::collections::HashSet;
    use std::ffi::c_void;
    use std::fs::{self, File, OpenOptions};
    use std::io::{ErrorKind, Read};
    use std::os::fd::AsRawFd;
    use std::os::unix::fs::OpenOptionsExt;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::{Mutex, OnceLock};
    use std::thread;
    use std::time::Duration;

    const EV_KEY: u16 = 1;
    const KEY_MAX: u16 = 255;
    const KEY_A: u16 = 30;
    const KEY_Z: u16 = 44;
    const KEY_SPACE: u16 = 57;
    const O_NONBLOCK: i32 = 0x800;
    const IOC_READ: usize = 2;
    const IOC_NRBITS: usize = 8;
    const IOC_TYPEBITS: usize = 8;
    const IOC_SIZEBITS: usize = 14;
    const IOC_NRSHIFT: usize = 0;
    const IOC_TYPESHIFT: usize = IOC_NRSHIFT + IOC_NRBITS;
    const IOC_SIZESHIFT: usize = IOC_TYPESHIFT + IOC_TYPEBITS;
    const IOC_DIRSHIFT: usize = IOC_SIZESHIFT + IOC_SIZEBITS;
    const EVIOCGBIT_BASE: usize = 0x20;
    const INPUT_EVENT_SIZE: usize = 24; // Linux evdev input_event on 64-bit targets.

    static KEY_COUNT: AtomicU64 = AtomicU64::new(0);
    static AVAILABLE: AtomicBool = AtomicBool::new(false);
    static STARTED: AtomicBool = AtomicBool::new(false);
    static START_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    static LAST_ERROR: OnceLock<Mutex<Option<String>>> = OnceLock::new();

    #[link(name = "c")]
    unsafe extern "C" {
        fn ioctl(fd: i32, request: usize, arg: *mut c_void) -> i32;
    }

    fn ioctl_request(dir: usize, kind: usize, number: usize, size: usize) -> usize {
        (dir << IOC_DIRSHIFT)
            | (kind << IOC_TYPESHIFT)
            | (number << IOC_NRSHIFT)
            | (size << IOC_SIZESHIFT)
    }

    fn keyboard_capable(file: &File) -> bool {
        let mut bits = [0u8; 64];
        let request = ioctl_request(
            IOC_READ,
            b'E' as usize,
            EVIOCGBIT_BASE + EV_KEY as usize,
            bits.len(),
        );
        let result = unsafe { ioctl(file.as_raw_fd(), request, bits.as_mut_ptr() as *mut c_void) };
        if result < 0 {
            return false;
        }
        [KEY_A, KEY_Z, KEY_SPACE].iter().any(|code| {
            let index = (*code / 8) as usize;
            let mask = 1u8 << (*code % 8);
            index < bits.len() && bits[index] & mask != 0
        })
    }

    fn discover_devices(existing: &mut HashSet<PathBuf>) -> Result<Vec<File>, String> {
        let entries = fs::read_dir("/dev/input").map_err(|error| {
            format!("无法读取 /dev/input。请将当前用户加入 input 组（{error}）")
        })?;
        let mut devices = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
                continue;
            };
            if !name.starts_with("event") || existing.contains(&path) {
                continue;
            }
            let file = match OpenOptions::new()
                .read(true)
                .custom_flags(O_NONBLOCK)
                .open(&path)
            {
                Ok(file) => file,
                Err(_) => continue,
            };
            if keyboard_capable(&file) {
                existing.insert(path);
                devices.push(file);
            }
        }
        Ok(devices)
    }

    fn remember_error(reason: String) {
        if let Ok(mut slot) = LAST_ERROR.get_or_init(|| Mutex::new(None)).lock() {
            *slot = Some(reason);
        }
    }

    fn permission_reason() -> String {
        LAST_ERROR
            .get_or_init(|| Mutex::new(None))
            .lock()
            .ok()
            .and_then(|slot| slot.clone())
            .unwrap_or_else(|| {
                "Linux evdev 键盘设备不可用。请将当前用户加入 input 组或授予 /dev/input/event* 读取权限".to_string()
            })
    }

    fn read_events(mut devices: Vec<File>, mut paths: HashSet<PathBuf>) {
        let mut buffer = [0u8; INPUT_EVENT_SIZE];
        loop {
            for device in &mut devices {
                loop {
                    match device.read(&mut buffer) {
                        Ok(size) if size == INPUT_EVENT_SIZE => {
                            let event_type = u16::from_ne_bytes([buffer[16], buffer[17]]);
                            let code = u16::from_ne_bytes([buffer[18], buffer[19]]);
                            let value = i32::from_ne_bytes([
                                buffer[20], buffer[21], buffer[22], buffer[23],
                            ]);
                            if event_type == EV_KEY && value == 1 && code <= KEY_MAX {
                                KEY_COUNT.fetch_add(1, Ordering::Relaxed);
                            }
                        }
                        Ok(0) => break,
                        Ok(_) => break,
                        Err(error) if error.kind() == ErrorKind::WouldBlock => break,
                        Err(_) => break,
                    }
                }
            }
            if let Ok(new_devices) = discover_devices(&mut paths) {
                devices.extend(new_devices);
            }
            thread::sleep(Duration::from_millis(20));
        }
    }

    pub(super) fn initialize() -> Result<(), String> {
        if STARTED.load(Ordering::Acquire) {
            return Ok(());
        }
        let _guard = START_LOCK
            .get_or_init(|| Mutex::new(()))
            .lock()
            .map_err(|_| "Linux evdev 键盘状态锁不可用".to_string())?;
        if STARTED.load(Ordering::Acquire) {
            return Ok(());
        }
        if cfg!(target_pointer_width = "32") {
            let reason = "Linux evdev 键盘统计当前要求 64 位桌面环境".to_string();
            remember_error(reason.clone());
            return Err(reason);
        }
        let mut paths = HashSet::new();
        let devices = discover_devices(&mut paths)?;
        if devices.is_empty() {
            let reason = permission_reason();
            remember_error(reason.clone());
            return Err(reason);
        }
        AVAILABLE.store(true, Ordering::Release);
        STARTED.store(true, Ordering::Release);
        thread::Builder::new()
            .name("neko-flow-linux-evdev-keyboard".to_string())
            .spawn(move || read_events(devices, paths))
            .map(|_| ())
            .map_err(|error| {
                STARTED.store(false, Ordering::Release);
                AVAILABLE.store(false, Ordering::Release);
                format!("无法启动 Linux evdev 键盘读取线程: {error}")
            })
    }

    pub(super) fn snapshot() -> KeyboardStatsSnapshot {
        match initialize() {
            Ok(()) => KeyboardStatsSnapshot {
                available: AVAILABLE.load(Ordering::Acquire),
                event_count: Some(KEY_COUNT.load(Ordering::Relaxed)),
                source: "linux-evdev".to_string(),
                inferred: false,
                reason: None,
            },
            Err(reason) => KeyboardStatsSnapshot {
                available: false,
                event_count: None,
                source: "linux-evdev".to_string(),
                inferred: false,
                reason: Some(reason),
            },
        }
    }
}

#[cfg(all(
    not(target_os = "macos"),
    not(target_os = "windows"),
    not(target_os = "linux")
))]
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
                _ => "当前平台未提供真实键盘事件计数".to_string(),
            }),
        }
    }
}

#[cfg(target_os = "macos")]
pub fn initialize() -> Result<(), String> {
    macos::initialize()
}

#[cfg(target_os = "windows")]
pub fn initialize() -> Result<(), String> {
    windows::initialize()
}

#[cfg(target_os = "linux")]
pub fn initialize() -> Result<(), String> {
    linux::initialize()
}

#[cfg(all(
    not(target_os = "macos"),
    not(target_os = "windows"),
    not(target_os = "linux")
))]
pub fn initialize() -> Result<(), String> {
    other::initialize()
}

#[cfg(target_os = "macos")]
pub fn snapshot() -> KeyboardStatsSnapshot {
    macos::snapshot()
}

#[cfg(target_os = "windows")]
pub fn snapshot() -> KeyboardStatsSnapshot {
    windows::snapshot()
}

#[cfg(target_os = "linux")]
pub fn snapshot() -> KeyboardStatsSnapshot {
    linux::snapshot()
}

#[cfg(all(
    not(target_os = "macos"),
    not(target_os = "windows"),
    not(target_os = "linux")
))]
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
