use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::Manager;
use wait_timeout::ChildExt;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(default)]
pub struct TunnelConfig {
    pub executable: String,
    pub profile: String,
    pub auto_start_mcp: bool,
    pub auto_start_tunnel: bool,
    pub reconnect: bool,
    pub mcp_port: u16,
}

impl Default for TunnelConfig {
    fn default() -> Self {
        Self { executable: String::new(), profile: "mcp-code".into(), auto_start_mcp: false, auto_start_tunnel: false, reconnect: false, mcp_port: 8765 }
    }
}

#[derive(Serialize)]
pub struct TunnelStatus {
    pub config: TunnelConfig,
    pub state: &'static str,
    pub ready: bool,
    pub credential_present: bool,
    pub credential_source: &'static str,
    pub executable_found: bool,
    pub detected_executable: Option<String>,
    pub profile_found: bool,
    pub profile_mcp_url: Option<String>,
    pub profile_url_matches_mcp: Option<bool>,
    pub profile_issue: Option<String>,
    pub error: Option<String>,
    pub logs: Vec<String>,
}

#[derive(Serialize)]
pub struct TunnelDiagnoseResult {
    pub ok: bool,
    pub category: &'static str,
    pub summary: String,
    pub next_step: String,
    pub details: String,
    pub exit_code: Option<i32>,
}

pub struct TunnelManager {
    pub config: TunnelConfig,
    pub child: Option<Child>,
    pub logs: Arc<Mutex<VecDeque<String>>>,
    pub error: Option<String>,
    pub wants_running: bool,
    config_path: PathBuf,
    credential_path: PathBuf,
}

#[cfg(windows)]
mod dpapi {
    use std::ptr::{null, null_mut};

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    #[link(name = "crypt32")]
    unsafe extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *const u8,
            p_prompt_struct: *const u8,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *const u8,
            p_prompt_struct: *const u8,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn LocalFree(h_mem: *mut u8) -> *mut u8;
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    pub fn protect(raw: &[u8]) -> Result<Vec<u8>, String> {
        let in_blob = DataBlob { cb_data: raw.len() as u32, pb_data: raw.as_ptr() as *mut u8 };
        let mut out_blob = DataBlob { cb_data: 0, pb_data: null_mut() };
        let ok = unsafe {
            CryptProtectData(&in_blob, null(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out_blob)
        };
        if ok == 0 {
            return Err("Windows DPAPI CryptProtectData failed".into());
        }
        let bytes = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize).to_vec() };
        unsafe { LocalFree(out_blob.pb_data); }
        Ok(bytes)
    }

    pub fn unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
        let in_blob = DataBlob { cb_data: cipher.len() as u32, pb_data: cipher.as_ptr() as *mut u8 };
        let mut out_blob = DataBlob { cb_data: 0, pb_data: null_mut() };
        let ok = unsafe {
            CryptUnprotectData(&in_blob, null_mut(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out_blob)
        };
        if ok == 0 {
            return Err("Windows DPAPI CryptUnprotectData failed".into());
        }
        let bytes = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize).to_vec() };
        unsafe { LocalFree(out_blob.pb_data); }
        Ok(bytes)
    }
}

#[cfg(not(windows))]
mod dpapi {
    pub fn protect(raw: &[u8]) -> Result<Vec<u8>, String> { Ok(raw.to_vec()) }
    pub fn unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> { Ok(cipher.to_vec()) }
}

#[derive(Clone)]
pub struct TunnelState(pub Arc<Mutex<TunnelManager>>);

fn profile_valid(profile: &str) -> bool {
    !profile.is_empty() && profile.len() <= 64 && profile.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn exe_name() -> &'static str {
    if cfg!(windows) { "tunnel-client.exe" } else { "tunnel-client" }
}

fn discover_executable() -> Option<PathBuf> {
    let target = exe_name();
    if let Some(path) = std::env::var_os("PATH") {
        if let Some(found) = std::env::split_paths(&path).map(|dir| dir.join(target)).find(|p| p.is_file()) {
            return Some(found);
        }
    }
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join(target));
        }
    }
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let base = PathBuf::from(local_app);
        candidates.push(base.join("Programs").join("tunnel-client").join(target));
        candidates.push(base.join("tunnel-client").join(target));
    }
    if let Ok(prog_files) = std::env::var("ProgramFiles") {
        candidates.push(PathBuf::from(prog_files).join("tunnel-client").join(target));
    }
    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        let base = PathBuf::from(home);
        candidates.push(base.join(".local").join("bin").join(target));
        candidates.push(base.join("bin").join(target));
        candidates.push(base.join("Downloads").join(target));
    }
    candidates.into_iter().find(|p| p.is_file())
}

fn find_executable(configured: &str) -> Result<PathBuf, String> {
    let candidate = if configured.trim().is_empty() {
        discover_executable().ok_or("Nie znaleziono pliku tunnel-client.exe w PATH ani standardowych folderach.")?
    } else {
        PathBuf::from(configured.trim())
    };
    let canonical = candidate.canonicalize().map_err(|e| format!("Plik tunnel-client.exe jest niedostępny: {e}"))?;
    if !canonical.is_file() || canonical.file_name().and_then(|name| name.to_str()).is_none_or(|name| !name.eq_ignore_ascii_case(exe_name())) {
        return Err("Wybrany plik musi nazywać się tunnel-client.exe".into());
    }
    Ok(canonical)
}

#[derive(Default)]
struct ProfileInspection {
    found: bool,
    mcp_url: Option<String>,
    url_matches_mcp: Option<bool>,
    issue: Option<String>,
}

#[derive(Deserialize)]
struct TunnelProfileYaml {
    mcp: Option<TunnelProfileMcp>,
}

#[derive(Deserialize)]
struct TunnelProfileMcp {
    server_urls: Option<Vec<TunnelProfileServerUrl>>,
    url: Option<String>,
    backend_url: Option<String>,
}

#[derive(Deserialize)]
struct TunnelProfileServerUrl {
    channel: Option<String>,
    url: Option<String>,
}

fn inspect_profile_content(profile: &str, content: &str, ext: &str, target_port: u16) -> ProfileInspection {
    if ext.eq_ignore_ascii_case("toml") {
        // Legacy fallback for TOML profiles if ever used.
        let mut in_mcp = false;
        let mut found_url: Option<String> = None;
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with('[') {
                in_mcp = trimmed.eq_ignore_ascii_case("[mcp]") || trimmed.to_ascii_lowercase().starts_with("[mcp.");
                continue;
            }
            if in_mcp && (trimmed.starts_with("url") || trimmed.starts_with("backend_url")) {
                if let Some(pos) = trimmed.find("http://").or_else(|| trimmed.find("https://")) {
                    let raw = &trimmed[pos..];
                    let end = raw.find(|c: char| c.is_whitespace() || c == '"' || c == '\'').unwrap_or(raw.len());
                    found_url = Some(raw[..end].trim_end_matches('/').to_string());
                    break;
                }
            }
        }
        let url_matches_mcp = found_url.as_ref().map(|u| {
            let lower = u.to_ascii_lowercase();
            (lower.contains("127.0.0.1") || lower.contains("localhost")) && url_port(u) == Some(target_port)
        });
        let issue = match (&found_url, url_matches_mcp) {
            (Some(url), Some(false)) => Some(format!(
                "Adres MCP w profilu ({url}) różni się od lokalnego serwera MCP (http://127.0.0.1:{target_port}/mcp). Zmień port w Zaawansowanych lub zaktualizuj profil."
            )),
            _ => None,
        };
        return ProfileInspection { found: true, mcp_url: found_url, url_matches_mcp, issue };
    }

    let parsed: TunnelProfileYaml = match serde_yml::from_str(content) {
        Ok(doc) => doc,
        Err(err) => {
            return ProfileInspection {
                found: true,
                mcp_url: None,
                url_matches_mcp: Some(false),
                issue: Some(format!("Nie udało się sparsować profilu YAML „{profile}”: {err}")),
            };
        }
    };

    let Some(mcp) = parsed.mcp else {
        return ProfileInspection {
            found: true,
            mcp_url: None,
            url_matches_mcp: Some(false),
            issue: Some(format!("W profilu „{profile}” brakuje sekcji `mcp.server_urls` z wpisem `channel: main`.")),
        };
    };

    let mcp_url = if let Some(entries) = mcp.server_urls {
        let main_url = entries
            .into_iter()
            .find(|entry| entry.channel.as_deref().map(str::trim) == Some("main"))
            .and_then(|entry| entry.url)
            .map(|u| u.trim().trim_end_matches('/').to_string())
            .filter(|u| !u.is_empty());
        if main_url.is_none() {
            return ProfileInspection {
                found: true,
                mcp_url: None,
                url_matches_mcp: Some(false),
                issue: Some(format!("W profilu „{profile}” brakuje wpisu `channel: main` z adresem `url` w `mcp.server_urls`.")),
            };
        }
        main_url
    } else {
        mcp.url
            .or(mcp.backend_url)
            .map(|u| u.trim().trim_end_matches('/').to_string())
            .filter(|u| !u.is_empty())
    };

    let Some(url) = mcp_url else {
        return ProfileInspection {
            found: true,
            mcp_url: None,
            url_matches_mcp: Some(false),
            issue: Some(format!("W profilu „{profile}” brakuje wpisu `channel: main` z adresem `url` w `mcp.server_urls`.")),
        };
    };

    let lower = url.to_ascii_lowercase();
    let host_ok = lower.contains("127.0.0.1") || lower.contains("localhost");
    let port_ok = url_port(&url) == Some(target_port);
    let matches = host_ok && port_ok;
    let issue = if !matches {
        Some(format!(
            "Adres MCP w profilu ({url}) różni się od lokalnego serwera MCP (http://127.0.0.1:{target_port}/mcp). Zmień port w Zaawansowanych lub zaktualizuj profil."
        ))
    } else {
        None
    };

    ProfileInspection {
        found: true,
        mcp_url: Some(url),
        url_matches_mcp: Some(matches),
        issue,
    }
}

fn url_port(url: &str) -> Option<u16> {
    let after_scheme = url.split("://").nth(1)?;
    let host_port = after_scheme.split('/').next()?;
    let port_str = host_port.rsplit(':').next()?;
    if host_port.contains(':') { port_str.parse::<u16>().ok() } else { None }
}

fn inspect_profile(profile: &str, target_port: u16) -> ProfileInspection {
    if !profile_valid(profile) {
        return ProfileInspection {
            found: false,
            mcp_url: None,
            url_matches_mcp: None,
            issue: Some("Nazwa profilu może zawierać tylko litery, cyfry, myślniki i podkreślenia.".into()),
        };
    }
    let mut dirs: Vec<PathBuf> = Vec::new();
    for env_key in ["APPDATA", "LOCALAPPDATA"] {
        if let Ok(base) = std::env::var(env_key) {
            let root = PathBuf::from(base).join("tunnel-client");
            dirs.push(root.join("profiles"));
            dirs.push(root);
        }
    }
    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        let h = PathBuf::from(home);
        dirs.push(h.join(".tunnel-client").join("profiles"));
        dirs.push(h.join(".tunnel-client"));
        dirs.push(h.join(".config").join("tunnel-client").join("profiles"));
        dirs.push(h.join(".config").join("tunnel-client"));
    }
    let mut found_path: Option<(PathBuf, &'static str)> = None;
    for dir in dirs {
        for ext in ["yaml", "yml", "json", "toml"] {
            let p = dir.join(format!("{profile}.{ext}"));
            if p.is_file() {
                found_path = Some((p, ext));
                break;
            }
        }
        if found_path.is_some() { break; }
    }
    let Some((path, ext)) = found_path else {
        return ProfileInspection {
            found: false,
            mcp_url: None,
            url_matches_mcp: None,
            issue: Some(format!("Nie znaleziono profilu „{profile}”. Utwórz go w tunnel-client lub wskaż istniejący profil w Zaawansowanych.")),
        };
    };
    let content = fs::read_to_string(&path).unwrap_or_default();
    inspect_profile_content(profile, &content, ext, target_port)
}

fn probe_local_mcp(port: u16) -> bool {
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(350)).is_ok()
}

fn logs_indicate_ready(logs: &VecDeque<String>) -> bool {
    let mut ready = false;
    for line in logs {
        let lower = line.to_ascii_lowercase();
        if lower.contains("ready")
            || lower.contains("connected")
            || lower.contains("tunnel established")
            || lower.contains("active polling")
            || lower.contains("listening")
        {
            ready = true;
        }
        if lower.contains("disconnected")
            || lower.contains("unauthorized")
            || lower.contains("forbidden")
            || lower.contains("connection refused")
        {
            ready = false;
        }
    }
    ready
}

fn scrub(line: &str, credential: &str) -> String {
    let lowered = line.to_ascii_lowercase();
    if ["authorization", "api_key", "apikey", "bearer ", "sk-", "secret", "token", "credential"].iter().any(|term| lowered.contains(term))
        || (!credential.is_empty() && line.contains(credential)) {
        return "[sensitive log line redacted]".into();
    }
    line.chars().take(500).collect()
}

fn collect_logs<R: std::io::Read + Send + 'static>(stream: R, logs: Arc<Mutex<VecDeque<String>>>, credential: String) {
    std::thread::spawn(move || {
        for line in BufReader::new(stream).lines() {
            let Ok(line) = line else { break };
            if let Ok(mut logs) = logs.lock() {
                if logs.len() >= 200 { logs.pop_front(); }
                logs.push_back(scrub(&line, &credential));
            }
        }
    });
}

fn read_bounded<R: Read>(mut stream: R) -> Vec<u8> {
    let mut kept = Vec::new();
    let mut buffer = [0_u8; 4096];
    while let Ok(count) = stream.read(&mut buffer) {
        if count == 0 { break; }
        let available = 100_000_usize.saturating_sub(kept.len());
        kept.extend_from_slice(&buffer[..count.min(available)]);
    }
    kept
}

impl TunnelManager {
    pub fn load(app: &tauri::AppHandle) -> Result<Self, String> {
        let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
        let config_path = dir.join("tunnel.json");
        let credential_path = dir.join("tunnel-credential.dpapi");
        let config = if config_path.is_file() {
            serde_json::from_slice(&fs::read(&config_path).map_err(|e| e.to_string())?).map_err(|e| format!("Invalid tunnel settings: {e}"))?
        } else { TunnelConfig::default() };
        Ok(Self { config, child: None, logs: Arc::new(Mutex::new(VecDeque::new())), error: None, wants_running: false, config_path, credential_path })
    }

    fn resolve_credential(&self) -> (Option<String>, &'static str) {
        if let Ok(raw) = fs::read(&self.credential_path) {
            if let Ok(plain) = dpapi::unprotect(&raw) {
                if let Ok(text) = String::from_utf8(plain) {
                    let trimmed = text.trim().to_string();
                    if !trimmed.is_empty() {
                        return (Some(trimmed), "secure_store");
                    }
                }
            }
        }
        if let Ok(env_val) = std::env::var("CONTROL_PLANE_API_KEY") {
            let trimmed = env_val.trim().to_string();
            if !trimmed.is_empty() {
                return (Some(trimmed), "environment");
            }
        }
        (None, "none")
    }

    pub fn set_credential(&mut self, key: String) -> Result<TunnelStatus, String> {
        let trimmed = key.trim();
        if trimmed.is_empty() || trimmed.len() > 512 || trimmed.chars().any(char::is_whitespace) {
            return Err("Enter a valid Tunnel Runtime API Key (CONTROL_PLANE_API_KEY)".into());
        }
        let dir = self.credential_path.parent().ok_or("Invalid credential path")?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let protected = dpapi::protect(trimmed.as_bytes())?;
        let temp = self.credential_path.with_extension("dpapi.tmp");
        fs::write(&temp, protected).map_err(|e| e.to_string())?;
        fs::rename(&temp, &self.credential_path).map_err(|e| e.to_string())?;
        self.error = None;
        Ok(self.status())
    }

    pub fn clear_credential(&mut self) -> Result<TunnelStatus, String> {
        if self.credential_path.is_file() {
            fs::remove_file(&self.credential_path).map_err(|e| e.to_string())?;
        }
        Ok(self.status())
    }

    pub fn save(&mut self, config: TunnelConfig) -> Result<(), String> {
        if !profile_valid(&config.profile) { return Err("Profile must contain 1–64 letters, digits, hyphens, or underscores".into()); }
        if config.mcp_port < 1024 { return Err("MCP port must be between 1024 and 65535".into()); }
        if !config.executable.is_empty() { find_executable(&config.executable)?; }
        let dir = self.config_path.parent().ok_or("Invalid configuration path")?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let content = serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?;
        let temp = self.config_path.with_extension("json.tmp");
        fs::write(&temp, content).map_err(|e| e.to_string())?;
        fs::rename(&temp, &self.config_path).map_err(|e| e.to_string())?;
        self.config = config;
        Ok(())
    }

    pub fn status(&mut self) -> TunnelStatus {
        if let Some(child) = &mut self.child {
            match child.try_wait() {
                Ok(Some(exit)) => {
                    let last_log = self
                        .logs
                        .lock()
                        .ok()
                        .and_then(|q| q.iter().rev().find(|line| !line.trim().is_empty()).cloned());
                    self.error = Some(match last_log {
                        Some(detail) => format!("Tunnel process exited ({exit}): {detail}"),
                        None => format!("Tunnel process exited: {exit}"),
                    });
                    self.child = None;
                }
                Err(error) => {
                    self.error = Some(format!("Tunnel process check failed: {error}"));
                    self.child = None;
                }
                Ok(None) => {}
            }
        }
        let (cred, cred_source) = self.resolve_credential();
        let logs: Vec<String> = self.logs.lock().map(|logs| logs.iter().cloned().collect()).unwrap_or_default();
        let ready = self.child.is_some()
            && self.logs.lock().map(|q| logs_indicate_ready(&q)).unwrap_or(false);
        let detected = find_executable(&self.config.executable).ok();
        let profile_info = inspect_profile(&self.config.profile, self.config.mcp_port);
        let state = if self.child.is_some() {
            if ready { "connected" } else { "starting" }
        } else if self.error.is_some() {
            "error"
        } else {
            "stopped"
        };
        TunnelStatus {
            config: self.config.clone(),
            state,
            ready,
            credential_present: cred.is_some(),
            credential_source: cred_source,
            executable_found: detected.is_some(),
            detected_executable: detected.map(|p| p.display().to_string()),
            profile_found: profile_info.found,
            profile_mcp_url: profile_info.mcp_url,
            profile_url_matches_mcp: profile_info.url_matches_mcp,
            profile_issue: profile_info.issue,
            error: self.error.clone(),
            logs,
        }
    }

    pub fn start(&mut self) -> Result<TunnelStatus, String> {
        let current = self.status();
        if current.state == "connected" || current.state == "starting" {
            return Ok(current);
        }
        let (credential, _) = self.resolve_credential();
        let credential = credential.ok_or("Tunnel Runtime API Key (CONTROL_PLANE_API_KEY) is not configured")?;
        if !profile_valid(&self.config.profile) { return Err("Invalid tunnel profile".into()); }
        let executable = find_executable(&self.config.executable)?;
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let _ = Command::new("taskkill")
                .args(["/F", "/IM", "tunnel-client.exe"])
                .creation_flags(0x08000000)
                .output();
        }
        if let Ok(mut logs) = self.logs.lock() {
            logs.clear();
        }
        let mut command = Command::new(executable);
        command.arg("run").arg("--profile").arg(&self.config.profile)
            .env("CONTROL_PLANE_API_KEY", &credential)
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn().map_err(|e| format!("Tunnel startup failed: {e}"))?;
        if let Some(stdout) = child.stdout.take() { collect_logs(stdout, self.logs.clone(), credential.clone()); }
        if let Some(stderr) = child.stderr.take() { collect_logs(stderr, self.logs.clone(), credential); }
        self.child = Some(child);
        self.error = None;
        self.wants_running = true;
        Ok(self.status())
    }

    pub fn stop(&mut self) -> Result<TunnelStatus, String> {
        self.wants_running = false;
        if let Some(mut child) = self.child.take() {
            child.kill().map_err(|e| format!("Could not stop owned tunnel process: {e}"))?;
            child.wait().map_err(|e| e.to_string())?;
        }
        self.error = None;
        Ok(self.status())
    }

    pub fn diagnose(&self) -> Result<TunnelDiagnoseResult, String> {
        if !profile_valid(&self.config.profile) {
            return Ok(TunnelDiagnoseResult {
                ok: false,
                category: "profile_issue",
                summary: "Nazwa profilu tunelu jest nieprawidłowa.".into(),
                next_step: "Otwórz Zaawansowane i wpisz poprawną nazwę profilu (np. mcp-code).".into(),
                details: "Profil może zawierać tylko litery, cyfry, myślniki i podkreślenia (1–64 znaki).".into(),
                exit_code: None,
            });
        }
        let executable = match find_executable(&self.config.executable) {
            Ok(path) => path,
            Err(err) => {
                return Ok(TunnelDiagnoseResult {
                    ok: false,
                    category: "missing_executable",
                    summary: "Nie znaleziono pliku tunnel-client.exe.".into(),
                    next_step: "Kliknij „Wybierz plik” i wskaż pobrany plik tunnel-client.exe.".into(),
                    details: scrub(&err, ""),
                    exit_code: None,
                });
            }
        };
        let profile_info = inspect_profile(&self.config.profile, self.config.mcp_port);
        if let Some(diag_err) = validate_profile_for_diagnose(profile_info) {
            return Ok(diag_err);
        }
        let (credential, _) = self.resolve_credential();
        let Some(credential) = credential else {
            return Ok(TunnelDiagnoseResult {
                ok: false,
                category: "auth_error",
                summary: "Brak zapisanego klucza Tunnel Runtime API Key.".into(),
                next_step: "Wklej klucz ze strony Runtime API Keys i kliknij „Zapisz klucz”.".into(),
                details: "Nie znaleziono klucza w Windows DPAPI ani zmiennej CONTROL_PLANE_API_KEY.".into(),
                exit_code: None,
            });
        };
        if !probe_local_mcp(self.config.mcp_port) {
            return Ok(TunnelDiagnoseResult {
                ok: false,
                category: "local_mcp_unavailable",
                summary: format!("Lokalny serwer MCP nie odpowiada na porcie {}.", self.config.mcp_port),
                next_step: "Uruchom Local MCP w kroku 1 (lub sprawdź port w Zaawansowanych) i powtórz sprawdzenie.".into(),
                details: format!("Połączenie TCP z 127.0.0.1:{} nie powiodło się.", self.config.mcp_port),
                exit_code: None,
            });
        }
        let mut command = Command::new(&executable);
        command.arg("doctor").arg("--profile").arg(&self.config.profile).arg("--explain")
            .env("CONTROL_PLANE_API_KEY", &credential)
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(err) => {
                return Ok(TunnelDiagnoseResult {
                    ok: false,
                    category: "error",
                    summary: "Nie udało się uruchomić diagnostyki tunnel-client.".into(),
                    next_step: "Sprawdź plik tunnel-client.exe w Zaawansowanych i spróbuj ponownie.".into(),
                    details: scrub(&format!("Spawn failed: {err}"), &credential),
                    exit_code: None,
                });
            }
        };
        let stdout = child.stdout.take().ok_or("Tunnel diagnostics stdout unavailable")?;
        let stderr = child.stderr.take().ok_or("Tunnel diagnostics stderr unavailable")?;
        let stdout_reader = std::thread::spawn(move || read_bounded(stdout));
        let stderr_reader = std::thread::spawn(move || read_bounded(stderr));
        let status = match child.wait_timeout(std::time::Duration::from_secs(20)).map_err(|e| e.to_string())? {
            Some(status) => status,
            None => {
                let _ = child.kill();
                let _ = child.wait();
                return Ok(TunnelDiagnoseResult {
                    ok: false,
                    category: "timeout",
                    summary: "Sprawdzanie konfiguracji przekroczyło limit czasu (20 s).".into(),
                    next_step: "Sprawdź połączenie z internetem oraz dostępność usługi OpenAI i spróbuj ponownie.".into(),
                    details: format!("Polecenie `{} doctor --profile {} --explain` nie zakończyło się w ciągu 20 s.", executable.display(), self.config.profile),
                    exit_code: None,
                });
            }
        };
        let stdout = stdout_reader.join().map_err(|_| "Tunnel stdout reader failed")?;
        let stderr = stderr_reader.join().map_err(|_| "Tunnel stderr reader failed")?;
        let combined = format!("{}\n{}", String::from_utf8_lossy(&stdout), String::from_utf8_lossy(&stderr));
        let scrubbed_body = combined.lines().take(200).map(|line| scrub(line, &credential)).collect::<Vec<_>>().join("\n");
        let code = status.code();
        let details = format!("Exit code: {}\n{}", code.map_or("unknown".into(), |c| c.to_string()), scrubbed_body.trim());
        if status.success() {
            return Ok(TunnelDiagnoseResult {
                ok: true,
                category: "ok",
                summary: "Konfiguracja i klucz tunelu są poprawne.".into(),
                next_step: "Kliknij „Uruchom tunel”, aby nawiązać połączenie.".into(),
                details,
                exit_code: code,
            });
        }
        let lower = scrubbed_body.to_ascii_lowercase();
        let (category, summary, next_step) = if ["401", "403", "unauthorized", "forbidden", "invalid api key", "invalid_api_key", "authentication"]
            .iter().any(|k| lower.contains(k))
        {
            (
                "auth_error",
                "Błąd uwierzytelnienia klucza Tunnel Runtime API Key.".to_string(),
                "Sprawdź, czy klucz ma uprawnienia Tunnels Read + Use, albo wklej nowy klucz i powtórz sprawdzenie.".to_string(),
            )
        } else if lower.contains("profile") && ["not found", "missing", "does not exist", "no such", "invalid", "unknown"]
            .iter().any(|k| lower.contains(k))
        {
            (
                "profile_issue",
                format!("Problem z profilem tunelu „{}”.", self.config.profile),
                "Utwórz profil w tunnel-client lub wskaż poprawną nazwę profilu w Zaawansowanych.".to_string(),
            )
        } else if ["connection refused", "127.0.0.1", "localhost", "upstream", "backend"]
            .iter().any(|k| lower.contains(k))
        {
            (
                "local_mcp_unavailable",
                format!("Lokalny serwer MCP na porcie {} jest niedostępny dla tunelu.", self.config.mcp_port),
                "Upewnij się, że Local MCP działa i port w Zaawansowanych zgadza się z profilem.".to_string(),
            )
        } else {
            (
                "error",
                "Sprawdzenie konfiguracji wykryło błąd.".to_string(),
                "Rozwiń szczegóły techniczne poniżej, popraw konfigurację i uruchom sprawdzenie ponownie.".to_string(),
            )
        };
        Ok(TunnelDiagnoseResult { ok: false, category, summary, next_step, details, exit_code: code })
    }
}

fn validate_profile_for_diagnose(profile_info: ProfileInspection) -> Option<TunnelDiagnoseResult> {
    if profile_info.url_matches_mcp == Some(false) {
        let msg = profile_info.issue.unwrap_or_else(|| "Adres MCP w profilu wymaga poprawy.".into());
        let summary = if profile_info.mcp_url.is_some() {
            "Adres MCP w profilu różni się od lokalnego serwera MCP.".into()
        } else {
            msg.clone()
        };
        let next_step = if profile_info.mcp_url.is_some() {
            "Popraw port w Zaawansowanych albo zaktualizuj URL w profilu tunnel-client.".into()
        } else {
            "Dodaj wpis z `channel: main` i lokalnym `url` w sekcji `mcp.server_urls` profilu.".into()
        };
        return Some(TunnelDiagnoseResult {
            ok: false,
            category: "profile_issue",
            summary,
            next_step,
            details: msg,
            exit_code: None,
        });
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn yaml_profile_reads_main_channel_and_ignores_control_plane_base_url() {
        let yaml = r#"
control_plane:
  base_url: https://api.openai.com
  api_key: env:CONTROL_PLANE_API_KEY
mcp:
  server_urls:
    - channel: preview
      url: "http://127.0.0.1:9999/mcp"
    - channel: main
      url: "http://127.0.0.1:8765/mcp"
"#;
        let ok_info = inspect_profile_content("mcp-code", yaml, "yaml", 8765);
        assert!(ok_info.found);
        assert_eq!(ok_info.mcp_url.as_deref(), Some("http://127.0.0.1:8765/mcp"));
        assert_eq!(ok_info.url_matches_mcp, Some(true));
        assert!(ok_info.issue.is_none());
        assert!(validate_profile_for_diagnose(ok_info).is_none());

        let mismatch_info = inspect_profile_content("mcp-code", yaml, "yaml", 8777);
        assert!(mismatch_info.found);
        assert_eq!(mismatch_info.mcp_url.as_deref(), Some("http://127.0.0.1:8765/mcp"));
        assert_eq!(mismatch_info.url_matches_mcp, Some(false));
        assert!(mismatch_info.issue.is_some());
        let diag = validate_profile_for_diagnose(mismatch_info).expect("expected profile_issue");
        assert_eq!(diag.category, "profile_issue");
        assert!(diag.details.contains("8765"));
        assert!(diag.details.contains("8777"));
    }

    #[test]
    fn yaml_profile_without_main_channel_reports_specific_message() {
        let yaml = r#"
control_plane:
  base_url: https://api.openai.com
mcp:
  server_urls:
    - channel: canary
      url: "http://127.0.0.1:8765/mcp"
"#;
        let missing_main = inspect_profile_content("mcp-code", yaml, "yaml", 8765);
        assert!(missing_main.found);
        assert!(missing_main.mcp_url.is_none());
        assert_eq!(missing_main.url_matches_mcp, Some(false));
        let issue = missing_main.issue.clone().unwrap_or_default();
        assert!(issue.contains("channel: main"));
        let diag = validate_profile_for_diagnose(missing_main).expect("expected profile_issue");
        assert_eq!(diag.category, "profile_issue");
        assert!(diag.summary.contains("channel: main"));
    }
}
