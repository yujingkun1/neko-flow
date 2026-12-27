use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, OnceLock,
};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const BRIDGE_PORT: u16 = 17_879;
const MAX_REQUEST_BYTES: usize = 16 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserDomainSnapshot {
    pub domain: Option<String>,
    pub updated_at: Option<u64>,
    pub available: bool,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserBridgeInfo {
    pub port: u16,
    pub token_file: String,
    pub configured: bool,
    pub origin_hint: String,
}

#[derive(Debug, Clone)]
struct BridgeState {
    token: String,
    domain: Option<String>,
    updated_at: Option<u64>,
    token_file: PathBuf,
    listening: Arc<AtomicBool>,
}

static STATE: OnceLock<Mutex<BridgeState>> = OnceLock::new();

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis() as u64)
        .unwrap_or_default()
}

fn default_token() -> String {
    // The token is only a local pairing secret. It is written to the user app-data
    // directory and can be replaced through NEKO_FLOW_BROWSER_BRIDGE_TOKEN.
    let seed = now_ms() ^ ((std::process::id() as u64) << 17);
    format!("neko-{seed:016x}")
}

fn valid_domain(value: &str) -> bool {
    if value.is_empty() || value.len() > 253 || value.contains("..") || value.contains('/') {
        return false;
    }
    value.split('.').all(|label| {
        !label.is_empty()
            && label.len() <= 63
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .chars()
                .all(|character| character.is_ascii_alphanumeric() || character == '-')
    })
}

fn allowed_origin(origin: &str) -> bool {
    let origin = origin.trim().to_ascii_lowercase();
    // Chrome/Edge MV3 and Firefox extensions use these schemes. A localhost
    // origin is useful for development builds and is still loopback-only.
    let extension_origin = ["chrome-extension://", "moz-extension://"]
        .iter()
        .any(|scheme| {
            origin
                .strip_prefix(scheme)
                .is_some_and(|id| !id.is_empty() && !id.contains('/') && !id.contains(' '))
        });
    extension_origin
        || origin == "http://localhost"
        || origin == "http://localhost:5173"
        || origin == "http://127.0.0.1:5173"
}

fn state() -> Option<std::sync::MutexGuard<'static, BridgeState>> {
    STATE.get()?.lock().ok()
}

fn write_response(stream: &mut TcpStream, status: &str, body: &str, origin: Option<&str>) {
    let cors = origin
        .filter(|value| allowed_origin(value))
        .map(|value| format!("Access-Control-Allow-Origin: {value}\r\nVary: Origin\r\n"))
        .unwrap_or_default();
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{cors}Access-Control-Allow-Headers: Content-Type, X-Neko-Flow-Token\r\nAccess-Control-Allow-Methods: POST, OPTIONS\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
}

#[derive(Debug, Deserialize)]
struct DomainPayload {
    domain: String,
}

fn parse_headers(
    header_bytes: &[u8],
) -> Option<(String, String, Option<String>, Option<String>, usize)> {
    let text = std::str::from_utf8(header_bytes).ok()?;
    let (header, _) = text.split_once("\r\n\r\n")?;
    let mut lines = header.split("\r\n");
    let request_line = lines.next()?;
    let mut request_parts = request_line.split_whitespace();
    let method = request_parts.next()?.to_string();
    let path = request_parts.next()?.to_string();
    let mut token = None;
    let mut origin = None;
    let mut content_length = None;
    for line in lines {
        let (key, value) = line.split_once(':')?;
        match key.trim().to_ascii_lowercase().as_str() {
            "x-neko-flow-token" => token = Some(value.trim().to_string()),
            "origin" => origin = Some(value.trim().to_string()),
            "content-length" => content_length = value.trim().parse::<usize>().ok(),
            _ => {}
        }
    }
    let body_start = header_bytes
        .windows(4)
        .position(|window| window == b"\r\n\r\n")?
        + 4;
    Some((
        method,
        path,
        token,
        origin,
        content_length
            .unwrap_or_default()
            .saturating_add(body_start),
    ))
}

fn handle_connection(mut stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let mut bytes = Vec::with_capacity(2048);
    let mut chunk = [0_u8; 1024];
    let mut body_end = None;
    while bytes.len() < MAX_REQUEST_BYTES {
        let Ok(size) = stream.read(&mut chunk) else {
            return;
        };
        if size == 0 {
            break;
        }
        bytes.extend_from_slice(&chunk[..size]);
        if body_end.is_none() {
            if let Some(header_end) = bytes.windows(4).position(|window| window == b"\r\n\r\n") {
                let content_length = std::str::from_utf8(&bytes[..header_end])
                    .ok()
                    .and_then(|headers| {
                        headers.lines().find_map(|line| {
                            line.split_once(':').and_then(|(key, value)| {
                                (key.trim().eq_ignore_ascii_case("content-length"))
                                    .then(|| value.trim().parse::<usize>().ok())
                                    .flatten()
                            })
                        })
                    })
                    .unwrap_or_default();
                body_end = Some(header_end + 4 + content_length);
            }
        }
        if body_end.is_some_and(|end| bytes.len() >= end) {
            break;
        }
    }
    let Some(header_end) = bytes.windows(4).position(|window| window == b"\r\n\r\n") else {
        return;
    };
    let Some((method, path, token, origin, expected_end)) = parse_headers(&bytes) else {
        write_response(
            &mut stream,
            "400 Bad Request",
            "{\"error\":\"invalid headers\"}",
            None,
        );
        return;
    };
    if origin.as_deref().is_none_or(|value| !allowed_origin(value)) {
        write_response(
            &mut stream,
            "403 Forbidden",
            "{\"error\":\"origin is not allowed\"}",
            None,
        );
        return;
    }
    if method == "OPTIONS" {
        write_response(&mut stream, "204 No Content", "", origin.as_deref());
        return;
    }
    if path != "/v1/browser-domain" {
        write_response(
            &mut stream,
            "404 Not Found",
            "{\"error\":\"unknown endpoint\"}",
            origin.as_deref(),
        );
        return;
    }
    if method != "POST" || expected_end > MAX_REQUEST_BYTES || bytes.len() < expected_end {
        write_response(
            &mut stream,
            "400 Bad Request",
            "{\"error\":\"invalid request\"}",
            origin.as_deref(),
        );
        return;
    }
    let body = &bytes[header_end + 4..expected_end];
    let Some(mut current) = state() else {
        write_response(
            &mut stream,
            "503 Service Unavailable",
            "{\"error\":\"bridge is not ready\"}",
            origin.as_deref(),
        );
        return;
    };
    if token.as_deref() != Some(current.token.as_str()) {
        write_response(
            &mut stream,
            "401 Unauthorized",
            "{\"error\":\"invalid bridge token\"}",
            origin.as_deref(),
        );
        return;
    }
    let Ok(payload) = serde_json::from_slice::<DomainPayload>(body) else {
        write_response(
            &mut stream,
            "400 Bad Request",
            "{\"error\":\"invalid JSON\"}",
            origin.as_deref(),
        );
        return;
    };
    let domain = payload
        .domain
        .trim()
        .to_ascii_lowercase()
        .trim_start_matches("www.")
        .to_string();
    if !valid_domain(&domain) {
        write_response(
            &mut stream,
            "422 Unprocessable Entity",
            "{\"error\":\"invalid domain\"}",
            origin.as_deref(),
        );
        return;
    }
    current.domain = Some(domain);
    current.updated_at = Some(now_ms());
    write_response(&mut stream, "204 No Content", "", origin.as_deref());
}

#[cfg(unix)]
fn restrict_token_file(path: &PathBuf) {
    use std::os::unix::fs::PermissionsExt;
    if let Ok(metadata) = fs::metadata(path) {
        let mut permissions = metadata.permissions();
        permissions.set_mode(0o600);
        let _ = fs::set_permissions(path, permissions);
    }
}

#[cfg(not(unix))]
fn restrict_token_file(_path: &PathBuf) {}

pub fn initialize(app: &AppHandle) -> Result<(), String> {
    if STATE.get().is_some() {
        return Ok(());
    }
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("cannot resolve app data directory: {error}"))?;
    fs::create_dir_all(&directory)
        .map_err(|error| format!("cannot create bridge directory: {error}"))?;
    let token_file = directory.join("browser-bridge.json");
    let existing_token = fs::read(&token_file)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .and_then(|value| {
            value
                .get("token")
                .and_then(serde_json::Value::as_str)
                .map(str::to_owned)
        })
        .filter(|value| value.len() >= 16 && value.len() <= 256 && value.is_ascii());
    let token = std::env::var("NEKO_FLOW_BROWSER_BRIDGE_TOKEN")
        .ok()
        .filter(|value| value.len() >= 16 && value.len() <= 256 && value.is_ascii())
        .or(existing_token)
        .unwrap_or_else(default_token);
    let info = serde_json::json!({
        "port": BRIDGE_PORT,
        "token": token,
        "originHint": "chrome-extension://* or moz-extension://*"
    });
    fs::write(
        &token_file,
        serde_json::to_vec_pretty(&info).unwrap_or_default(),
    )
    .map_err(|error| format!("cannot write bridge token: {error}"))?;
    restrict_token_file(&token_file);
    let listening = Arc::new(AtomicBool::new(false));
    let listener_flag = Arc::clone(&listening);
    let _ = STATE.set(Mutex::new(BridgeState {
        token,
        domain: None,
        updated_at: None,
        token_file: token_file.clone(),
        listening,
    }));
    thread::Builder::new()
        .name("neko-flow-browser-bridge".to_string())
        .spawn(move || {
            let Ok(listener) = TcpListener::bind(("127.0.0.1", BRIDGE_PORT)) else {
                return;
            };
            listener_flag.store(true, Ordering::Release);
            for stream in listener.incoming().flatten() {
                handle_connection(stream);
            }
            listener_flag.store(false, Ordering::Release);
        })
        .map_err(|error| format!("cannot start browser bridge: {error}"))?;
    Ok(())
}

#[tauri::command]
pub fn get_browser_domain() -> BrowserDomainSnapshot {
    let Some(current) = state() else {
        return BrowserDomainSnapshot {
            domain: None,
            updated_at: None,
            available: false,
            source: "uninitialized".to_string(),
        };
    };
    BrowserDomainSnapshot {
        domain: current.domain.clone(),
        updated_at: current.updated_at,
        available: current.listening.load(Ordering::Acquire),
        source: "browser-extension".to_string(),
    }
}

#[tauri::command]
pub fn get_browser_bridge_info() -> BrowserBridgeInfo {
    let Some(current) = state() else {
        return BrowserBridgeInfo {
            port: BRIDGE_PORT,
            token_file: String::new(),
            configured: false,
            origin_hint: "chrome-extension://* or moz-extension://*".to_string(),
        };
    };
    BrowserBridgeInfo {
        port: BRIDGE_PORT,
        token_file: current.token_file.display().to_string(),
        configured: current.listening.load(Ordering::Acquire),
        origin_hint: "chrome-extension://* or moz-extension://*".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::{allowed_origin, valid_domain};

    #[test]
    fn accepts_hostname_only() {
        assert!(valid_domain("docs.example.com"));
    }

    #[test]
    fn rejects_url_path_and_invalid_labels() {
        assert!(!valid_domain("example.com/path"));
        assert!(!valid_domain("-bad.example"));
    }

    #[test]
    fn only_accepts_extension_or_localhost_origins() {
        assert!(allowed_origin("chrome-extension://abc"));
        assert!(allowed_origin("moz-extension://abc"));
        assert!(allowed_origin("http://localhost:5173"));
        assert!(!allowed_origin("https://evil.example"));
    }
}
