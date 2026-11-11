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
    pub credential_present: bool,
    pub error: Option<String>,
    pub logs: Vec<String>,
}

pub struct TunnelManager {
    pub config: TunnelConfig,
    pub child: Option<Child>,
    pub logs: Arc<Mutex<VecDeque<String>>>,
    pub error: Option<String>,
    pub wants_running: bool,
    config_path: PathBuf,
}

#[derive(Clone)]
pub struct TunnelState(pub Arc<Mutex<TunnelManager>>);

fn profile_valid(profile: &str) -> bool {
    !profile.is_empty() && profile.len() <= 64 && profile.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn find_executable(configured: &str) -> Result<PathBuf, String> {
    let candidate = if configured.trim().is_empty() {
        let path = std::env::var_os("PATH").ok_or("PATH is unavailable")?;
        std::env::split_paths(&path)
            .map(|dir| dir.join(if cfg!(windows) { "tunnel-client.exe" } else { "tunnel-client" }))
            .find(|path| path.is_file())
            .ok_or("Choose the official tunnel-client executable in Settings")?
    } else { PathBuf::from(configured) };
    let canonical = candidate.canonicalize().map_err(|e| format!("Tunnel executable unavailable: {e}"))?;
    if !canonical.is_file() || canonical.file_name().and_then(|name| name.to_str()).is_none_or(|name| !name.eq_ignore_ascii_case(if cfg!(windows) { "tunnel-client.exe" } else { "tunnel-client" })) {
        return Err("Selected file must be tunnel-client.exe".into());
    }
    Ok(canonical)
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
        let config = if config_path.is_file() {
            serde_json::from_slice(&fs::read(&config_path).map_err(|e| e.to_string())?).map_err(|e| format!("Invalid tunnel settings: {e}"))?
        } else { TunnelConfig::default() };
        Ok(Self { config, child: None, logs: Arc::new(Mutex::new(VecDeque::new())), error: None, wants_running: false, config_path })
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
                    self.error = Some(format!("Tunnel process exited: {exit}"));
                    self.child = None;
                }
                Err(error) => {
                    self.error = Some(format!("Tunnel process check failed: {error}"));
                    self.child = None;
                }
                Ok(None) => {}
            }
        }
        TunnelStatus {
            config: self.config.clone(),
            state: if self.child.is_some() { "process_running" } else if self.error.is_some() { "error" } else { "stopped" },
            credential_present: std::env::var("CONTROL_PLANE_API_KEY").is_ok_and(|value| !value.trim().is_empty()),
            error: self.error.clone(),
            logs: self.logs.lock().map(|logs| logs.iter().cloned().collect()).unwrap_or_default(),
        }
    }

    pub fn start(&mut self) -> Result<TunnelStatus, String> {
        if self.status().state == "process_running" { return Ok(self.status()); }
        let credential = std::env::var("CONTROL_PLANE_API_KEY").map_err(|_| "CONTROL_PLANE_API_KEY is missing from the application environment")?;
        if credential.trim().is_empty() { return Err("CONTROL_PLANE_API_KEY is empty".into()); }
        if !profile_valid(&self.config.profile) { return Err("Invalid tunnel profile".into()); }
        let executable = find_executable(&self.config.executable)?;
        let mut command = Command::new(executable);
        command.arg("run").arg("--profile").arg(&self.config.profile)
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

    pub fn diagnose(&self) -> Result<String, String> {
        if !profile_valid(&self.config.profile) { return Err("Invalid tunnel profile".into()); }
        let credential = std::env::var("CONTROL_PLANE_API_KEY").map_err(|_| "CONTROL_PLANE_API_KEY is missing from the application environment")?;
        if credential.trim().is_empty() { return Err("CONTROL_PLANE_API_KEY is empty".into()); }
        let executable = find_executable(&self.config.executable)?;
        let mut command = Command::new(executable);
        command.arg("doctor").arg("--profile").arg(&self.config.profile).arg("--explain")
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn().map_err(|e| format!("Tunnel diagnostics failed: {e}"))?;
        let stdout = child.stdout.take().ok_or("Tunnel diagnostics stdout unavailable")?;
        let stderr = child.stderr.take().ok_or("Tunnel diagnostics stderr unavailable")?;
        let stdout_reader = std::thread::spawn(move || read_bounded(stdout));
        let stderr_reader = std::thread::spawn(move || read_bounded(stderr));
        let status = match child.wait_timeout(std::time::Duration::from_secs(20)).map_err(|e| e.to_string())? {
            Some(status) => status,
            None => { let _ = child.kill(); let _ = child.wait(); return Err("Tunnel diagnostics timed out after 20 seconds".into()); }
        };
        let stdout = stdout_reader.join().map_err(|_| "Tunnel stdout reader failed")?;
        let stderr = stderr_reader.join().map_err(|_| "Tunnel stderr reader failed")?;
        let combined = format!("{}\n{}", String::from_utf8_lossy(&stdout), String::from_utf8_lossy(&stderr));
        let result = combined.lines().take(200).map(|line| scrub(line, &credential)).collect::<Vec<_>>().join("\n");
        Ok(format!("Exit code: {}\n{}", status.code().map_or("unknown".into(), |code| code.to_string()), result))
    }
}
