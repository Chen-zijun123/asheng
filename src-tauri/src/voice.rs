use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use tauri::Manager;

const DEFAULT_BASE: &str = "https://dashscope.aliyuncs.com";
const MAX_REQUEST_BYTES: usize = 12 * 1024 * 1024;
const MAX_RESPONSE_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Deserialize, Serialize, Default)]
struct VoiceSecrets {
    #[serde(default, rename = "dashscopeApiKey")]
    dashscope_api_key: String,
    #[serde(default, rename = "baseUrl")]
    base_url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceSecretStatus {
    configured: bool,
    source: String,
    base_url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceProxyResponse {
    status: u16,
    content_type: String,
    body_base64: String,
}

struct ResolvedVoiceConfig {
    api_key: String,
    source: String,
    base_url: String,
}

fn secrets_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let data_dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    Ok(data_dir.join("voice-secrets.json"))
}

fn read_secrets(app: &tauri::AppHandle) -> Result<VoiceSecrets, String> {
    let path = secrets_path(app)?;
    if !path.exists() {
        return Ok(VoiceSecrets::default());
    }
    let text = fs::read_to_string(path).map_err(|error| error.to_string())?;
    serde_json::from_str(&text).map_err(|error| format!("无法读取本机语音密钥：{error}"))
}

fn write_secrets(app: &tauri::AppHandle, secrets: &VoiceSecrets) -> Result<(), String> {
    let path = secrets_path(app)?;
    let temp = path.with_extension("json.tmp");
    let text = serde_json::to_string(secrets).map_err(|error| error.to_string())?;
    fs::write(&temp, text).map_err(|error| error.to_string())?;
    if path.exists() {
        fs::remove_file(&path).map_err(|error| error.to_string())?;
    }
    fs::rename(temp, path).map_err(|error| error.to_string())
}

fn resolve_config(app: &tauri::AppHandle) -> Result<ResolvedVoiceConfig, String> {
    let stored = read_secrets(app)?;
    let file_key = stored.dashscope_api_key.trim();
    let env_key = env_or_dotenv("DASHSCOPE_API_KEY");
    let api_key = if !file_key.is_empty() { file_key.to_string() } else { env_key.unwrap_or_default() };
    let source = if !file_key.is_empty() {
        "settings"
    } else if !api_key.is_empty() {
        "env"
    } else {
        "none"
    };
    let stored_base = stored.base_url.trim();
    let base_url = if !stored_base.is_empty() {
        normalize_base_url(stored_base)?
    } else {
        env_or_dotenv("DASHSCOPE_BASE_URL")
            .map(|value| normalize_base_url(&value))
            .transpose()?
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| DEFAULT_BASE.to_string())
    };
    Ok(ResolvedVoiceConfig { api_key, source: source.to_string(), base_url })
}

#[tauri::command]
pub fn voice_secret_status(app: tauri::AppHandle) -> Result<VoiceSecretStatus, String> {
    let config = resolve_config(&app)?;
    Ok(VoiceSecretStatus {
        configured: !config.api_key.is_empty(),
        source: config.source,
        base_url: config.base_url,
    })
}

#[tauri::command]
pub fn save_voice_secret(app: tauri::AppHandle, api_key: String, base_url: String) -> Result<(), String> {
    let mut secrets = read_secrets(&app)?;
    let key = api_key.trim();
    if !key.is_empty() {
        validate_key(key)?;
        secrets.dashscope_api_key = key.to_string();
    } else if secrets.dashscope_api_key.trim().is_empty() && env_or_dotenv("DASHSCOPE_API_KEY").is_none() {
        return Err("请先填写 API Key".into());
    }
    secrets.base_url = normalize_base_url(&base_url)?;
    write_secrets(&app, &secrets)
}

#[tauri::command]
pub fn clear_voice_secret(app: tauri::AppHandle) -> Result<(), String> {
    let path = secrets_path(&app)?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn voice_proxy(
    app: tauri::AppHandle,
    url: String,
    method: String,
    headers: HashMap<String, String>,
    body_base64: Option<String>,
    inject_auth: bool,
) -> Result<VoiceProxyResponse, String> {
    let method = method.trim().to_ascii_uppercase();
    if method != "GET" && method != "POST" {
        return Err("只允许读取或提交语音请求".into());
    }
    let body = match body_base64 {
        Some(value) if !value.trim().is_empty() => {
            let bytes = STANDARD.decode(value.trim()).map_err(|_| "音频内容无法解码".to_string())?;
            if bytes.len() > MAX_REQUEST_BYTES {
                return Err("语音请求过大".into());
            }
            Some(bytes)
        }
        _ => None,
    };
    if method == "GET" && body.is_some() {
        return Err("读取请求不能携带正文".into());
    }
    https_host(&url)?;
    let config = resolve_config(&app)?;
    if inject_auth && config.api_key.is_empty() {
        return Err("未配置云端语音密钥".into());
    }
    let mut request_headers = headers;
    request_headers.remove("Authorization");
    request_headers.remove("authorization");
    if inject_auth {
        request_headers.insert("Authorization".into(), format!("Bearer {}", config.api_key));
    }
    dispatch(&method, &url, request_headers, body)
}

fn dispatch(method: &str, url: &str, mut headers: HashMap<String, String>, body: Option<Vec<u8>>) -> Result<VoiceProxyResponse, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(60))
        .redirects(0)
        .build();
    let mut current_url = url.to_string();
    let mut current_method = method.to_string();
    let mut current_body = body;
    for _ in 0..4 {
        let response = send_once(&agent, &current_method, &current_url, &headers, current_body.as_deref())?;
        let status = response.status();
        if matches!(status, 301 | 302 | 303 | 307 | 308) {
            let location = response.header("location").unwrap_or("").trim().to_string();
            let _ = read_limited(response)?;
            if location.is_empty() {
                return Err("语音服务跳转缺少地址".into());
            }
            current_url = if location.starts_with("https://") {
                location
            } else {
                return Err("语音文件跳转地址无效".into());
            };
            https_host(&current_url)?;
            headers.remove("Authorization");
            headers.remove("authorization");
            if status != 307 && status != 308 {
                current_method = "GET".into();
                current_body = None;
            }
            continue;
        }
        let content_type = response.header("content-type").unwrap_or("application/octet-stream").to_string();
        let bytes = read_limited(response)?;
        return Ok(VoiceProxyResponse {
            status,
            content_type,
            body_base64: STANDARD.encode(bytes),
        });
    }
    Err("语音服务跳转次数过多".into())
}

fn send_once(agent: &ureq::Agent, method: &str, url: &str, headers: &HashMap<String, String>, body: Option<&[u8]>) -> Result<ureq::Response, String> {
    let mut request = agent.request(method, url);
    for (key, value) in headers {
        if !header_allowed(key) || value.len() > 4096 || value.bytes().any(|byte| byte == b'\r' || byte == b'\n') {
            continue;
        }
        request = request.set(key, value);
    }
    let result = match body {
        Some(bytes) => request.send_bytes(bytes),
        None => request.call(),
    };
    match result {
        Ok(response) => Ok(response),
        Err(ureq::Error::Status(_, response)) => Ok(response),
        Err(error) => Err(format!("无法连接语音服务：{error}")),
    }
}

fn read_limited(response: ureq::Response) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    response
        .into_reader()
        .take(MAX_RESPONSE_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| format!("读取语音响应失败：{error}"))?;
    if bytes.len() > MAX_RESPONSE_BYTES {
        return Err("语音响应过大".into());
    }
    Ok(bytes)
}

fn validate_key(key: &str) -> Result<(), String> {
    if key.len() < 8 || key.len() > 256 || key.chars().any(|ch| ch.is_control() || ch.is_whitespace()) {
        return Err("API Key 格式不正确".into());
    }
    Ok(())
}

fn normalize_base_url(value: &str) -> Result<String, String> {
    let trimmed = value.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    let host = https_host(trimmed)?;
    let without_scheme = trimmed.trim_start_matches("https://");
    if without_scheme.split_once('/').is_some_and(|(_, path)| !path.is_empty()) {
        return Err("接口地址只需要填写域名，例如 https://dashscope.aliyuncs.com".into());
    }
    Ok(format!("https://{host}"))
}

fn https_host(url: &str) -> Result<String, String> {
    let rest = url.trim().strip_prefix("https://").ok_or("只允许 https 语音接口")?;
    if rest.contains('@') || rest.is_empty() {
        return Err("语音接口地址无效".into());
    }
    let host_port = rest.split(|ch: char| ch == '/' || ch == '?' || ch == '#').next().unwrap_or("");
    let host = host_port.split(':').next().unwrap_or("");
    if host.is_empty() || !host_allowed(host) {
        return Err("语音接口域名不在允许列表内".into());
    }
    Ok(host_port.to_string())
}

fn host_allowed(host: &str) -> bool {
    let host = host.to_ascii_lowercase();
    host == "dashscope.aliyuncs.com"
        || host == "dashscope-intl.aliyuncs.com"
        || host.ends_with(".dashscope.aliyuncs.com")
        || host.ends_with(".aliyuncs.com")
        || host.ends_with(".aliyuncs.com.cn")
        || host.ends_with(".maas.aliyuncs.com")
        || host.ends_with(".qwencloudapi.com")
}

fn header_allowed(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    matches!(name.as_str(), "content-type" | "accept" | "x-dashscope-sse" | "authorization")
}

fn env_or_dotenv(key: &str) -> Option<String> {
    if let Ok(value) = std::env::var(key) {
        let trimmed = value.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    dotenv_value(key)
}

fn dotenv_value(key: &str) -> Option<String> {
    let mut dirs = Vec::new();
    if let Ok(current) = std::env::current_dir() {
        dirs.push(current.clone());
        if let Some(parent) = current.parent() {
            dirs.push(parent.to_path_buf());
        }
    }
    for dir in dirs {
        let Ok(text) = fs::read_to_string(dir.join(".env")) else { continue };
        if let Some(value) = parse_env_value(&text, key) {
            if !value.is_empty() {
                return Some(value);
            }
        }
    }
    None
}

fn parse_env_value(text: &str, key: &str) -> Option<String> {
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line);
        let (name, value) = line.split_once('=')?;
        if name.trim() != key {
            continue;
        }
        let trimmed = value.trim();
        let unquoted = if trimmed.len() >= 2 {
            let bytes = trimmed.as_bytes();
            if (bytes[0] == b'"' || bytes[0] == b'\'') && bytes[bytes.len() - 1] == bytes[0] {
                &trimmed[1..trimmed.len() - 1]
            } else {
                trimmed
            }
        } else {
            trimmed
        };
        return Some(unquoted.to_string());
    }
    None
}

#[cfg(test)]
mod tests {
    use super::{host_allowed, https_host, normalize_base_url, parse_env_value};

    #[test]
    fn allows_dashscope_and_result_hosts() {
        assert!(host_allowed("dashscope.aliyuncs.com"));
        assert!(host_allowed("dashscope-file.oss-cn-beijing.aliyuncs.com"));
        assert!(host_allowed("cn-beijing.maas.qwencloudapi.com"));
        assert!(!host_allowed("example.com"));
        assert!(!host_allowed("aliyuncs.com.evil.test"));
    }

    #[test]
    fn rejects_non_https_and_userinfo() {
        assert!(https_host("https://dashscope.aliyuncs.com/api/v1/services").is_ok());
        assert!(https_host("http://dashscope.aliyuncs.com").is_err());
        assert!(https_host("https://user:sk-test@dashscope.aliyuncs.com").is_err());
    }

    #[test]
    fn normalizes_base_and_reads_env_lines() {
        assert_eq!(normalize_base_url("  ").unwrap(), "");
        assert_eq!(normalize_base_url("https://dashscope.aliyuncs.com/").unwrap(), "https://dashscope.aliyuncs.com");
        assert!(normalize_base_url("https://example.com").is_err());
        let text = "# comment\nexport DASHSCOPE_API_KEY=\"sk-local-test\"\nDASHSCOPE_BASE_URL=https://dashscope.aliyuncs.com\n";
        assert_eq!(parse_env_value(text, "DASHSCOPE_API_KEY").as_deref(), Some("sk-local-test"));
        assert_eq!(parse_env_value(text, "MISSING"), None);
    }
}
