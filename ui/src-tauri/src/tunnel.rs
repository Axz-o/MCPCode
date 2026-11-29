use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashSet, VecDeque};
use std::fs;
use std::io::{BufRead, BufReader, Cursor, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::Manager;
use wait_timeout::ChildExt;
use zip::ZipArchive;

// This is deliberately a reviewed, pinned release rather than an opaque
// "latest" download. Updating it requires a code review that changes all
// hashes and the release version.
const OFFICIAL_TUNNEL_VERSION: &str = "0.0.21";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const OFFICIAL_TUNNEL_ARCHIVE_URL: &str = "https://github.com/openai/tunnel-client/releases/download/v0.0.21/tunnel-client-v0.0.21-linux-amd64.zip";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const OFFICIAL_TUNNEL_ARCHIVE_SHA256: &str =
    "9e91a539e3ae1c436d499f216a1d7514b3c86cc7779032f41b2a05821d74b03a";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const OFFICIAL_TUNNEL_BINARY_SHA256: &str =
    "4919b37dc9da3dc6e39a78e271a6b6984c11b6f16b481d603b976f538a9ed87d";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const OFFICIAL_CLOUDFLARED_BINARY_SHA256: &str =
    "4e8de1587bc3b1b605873e8a0682d84a339285f04bd7072258169ccbaf530a66";
#[cfg(not(all(target_os = "linux", target_arch = "x86_64")))]
const OFFICIAL_TUNNEL_ARCHIVE_URL: &str = "https://github.com/openai/tunnel-client/releases/download/v0.0.21/tunnel-client-v0.0.21-windows-amd64.zip";
#[cfg(not(all(target_os = "linux", target_arch = "x86_64")))]
const OFFICIAL_TUNNEL_ARCHIVE_SHA256: &str =
    "2faf80ae62b58485fcef534cd3f78cd8b82e71cb04d14c2a5c73dbb4eb6c575a";
#[cfg(not(all(target_os = "linux", target_arch = "x86_64")))]
const OFFICIAL_TUNNEL_BINARY_SHA256: &str =
    "e0b2f25d08f24a4ddb7a04f3d43b62f88d4b18a5b20f2e478295cd8f353f21e5";
#[cfg(not(all(target_os = "linux", target_arch = "x86_64")))]
const OFFICIAL_CLOUDFLARED_BINARY_SHA256: &str =
    "48932dd962764eab414dd38b8975ae5c04a214aec27312bc6837ea130fc8d9d3";
const OFFICIAL_CLOUDFLARED_MANIFEST_SHA256: &str =
    "04073cfbf4d2603f0054f80a4bef0aa5c07ca059fbe013ee4cbb35667a215164";
const MAX_OFFICIAL_TUNNEL_ARCHIVE_BYTES: u64 = 64 * 1024 * 1024;
const MAX_OFFICIAL_TUNNEL_EXTRACTED_BYTES: u64 = 128 * 1024 * 1024;
const OFFICIAL_ALLOWED_DOWNLOAD_HOSTS: &[&str] = &[
    "github.com",
    "release-assets.githubusercontent.com",
    "objects.githubusercontent.com",
    "github-releases.githubusercontent.com",
];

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
        Self {
            executable: String::new(),
            profile: "mcp-code".into(),
            auto_start_mcp: false,
            auto_start_tunnel: false,
            reconnect: false,
            mcp_port: 8765,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct TunnelInstallProgress {
    pub active: bool,
    pub phase: &'static str,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub attempt: u8,
    pub max_attempts: u8,
    pub version: &'static str,
    pub message: Option<String>,
}

impl Default for TunnelInstallProgress {
    fn default() -> Self {
        Self {
            active: false,
            phase: "idle",
            downloaded_bytes: 0,
            total_bytes: None,
            attempt: 0,
            max_attempts: 2,
            version: OFFICIAL_TUNNEL_VERSION,
            message: None,
        }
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
    pub official_executable_verified: bool,
    pub detected_executable: Option<String>,
    pub profile_found: bool,
    pub profile_mcp_url: Option<String>,
    pub profile_url_matches_mcp: Option<bool>,
    pub profile_issue: Option<String>,
    pub error: Option<String>,
    pub logs: Vec<String>,
    pub install: TunnelInstallProgress,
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
    pub install_progress: Arc<Mutex<TunnelInstallProgress>>,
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
        let in_blob = DataBlob {
            cb_data: raw.len() as u32,
            pb_data: raw.as_ptr() as *mut u8,
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: null_mut(),
        };
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                null(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 {
            return Err("Windows DPAPI CryptProtectData failed".into());
        }
        let bytes = unsafe {
            std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize).to_vec()
        };
        unsafe {
            LocalFree(out_blob.pb_data);
        }
        Ok(bytes)
    }

    pub fn unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
        let in_blob = DataBlob {
            cb_data: cipher.len() as u32,
            pb_data: cipher.as_ptr() as *mut u8,
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: null_mut(),
        };
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                null_mut(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 {
            return Err("Windows DPAPI CryptUnprotectData failed".into());
        }
        let bytes = unsafe {
            std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize).to_vec()
        };
        unsafe {
            LocalFree(out_blob.pb_data);
        }
        Ok(bytes)
    }
}

#[cfg(not(windows))]
mod dpapi {
    pub fn protect(raw: &[u8]) -> Result<Vec<u8>, String> {
        Ok(raw.to_vec())
    }
    pub fn unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
        Ok(cipher.to_vec())
    }
}

#[derive(Clone)]
pub struct TunnelState(pub Arc<Mutex<TunnelManager>>);

fn profile_valid(profile: &str) -> bool {
    !profile.is_empty()
        && profile.len() <= 64
        && profile
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn exe_name() -> &'static str {
    if cfg!(windows) {
        "tunnel-client.exe"
    } else {
        "tunnel-client"
    }
}

fn cloudflared_name() -> &'static str {
    if cfg!(windows) {
        "cloudflared.exe"
    } else {
        "cloudflared"
    }
}

fn discover_executable_with_managed(managed_dir: Option<&Path>) -> Option<PathBuf> {
    let target = exe_name();
    if let Some(dir) = managed_dir {
        let managed = dir.join(target);
        if verified_official_tunnel(&managed) {
            return Some(managed);
        }
    }
    if let Some(path) = std::env::var_os("PATH") {
        if let Some(found) = std::env::split_paths(&path)
            .map(|dir| dir.join(target))
            .find(|p| p.is_file())
        {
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

fn find_executable_with_managed(
    configured: &str,
    managed_dir: Option<&Path>,
) -> Result<PathBuf, String> {
    let candidate = if configured.trim().is_empty() {
        discover_executable_with_managed(managed_dir)
            .ok_or("Nie znaleziono pliku tunnel-client.exe w PATH ani standardowych folderach.")?
    } else {
        PathBuf::from(configured.trim())
    };
    let canonical = candidate
        .canonicalize()
        .map_err(|e| format!("Plik tunnel-client.exe jest niedostępny: {e}"))?;
    if !canonical.is_file()
        || canonical
            .file_name()
            .and_then(|name| name.to_str())
            .is_none_or(|name| !name.eq_ignore_ascii_case(exe_name()))
    {
        return Err("Wybrany plik musi nazywać się tunnel-client.exe".into());
    }
    Ok(canonical)
}

fn sha256_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn sha256_file(path: &Path) -> Result<String, String> {
    let mut file =
        fs::File::open(path).map_err(|e| format!("Could not read tunnel client: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 8192];
    loop {
        let count = file
            .read(&mut buffer)
            .map_err(|e| format!("Could not hash tunnel client: {e}"))?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn official_tunnel_install_dir(config_path: &Path) -> Result<PathBuf, String> {
    let root = config_path
        .parent()
        .ok_or("Invalid tunnel configuration path")?;
    Ok(root
        .join("tunnel-client")
        .join(format!("v{OFFICIAL_TUNNEL_VERSION}")))
}

fn verified_official_bundle_with_hashes(
    dir: &Path,
    tunnel_sha: &str,
    cloudflared_sha: &str,
    manifest_sha: &str,
) -> bool {
    let tunnel = dir.join(exe_name());
    let cloudflared = dir.join(cloudflared_name());
    let manifest = dir.join("cloudflared-manifest.json");
    tunnel.is_file()
        && cloudflared.is_file()
        && manifest.is_file()
        && sha256_file(&tunnel).is_ok_and(|h| h.eq_ignore_ascii_case(tunnel_sha))
        && sha256_file(&cloudflared).is_ok_and(|h| h.eq_ignore_ascii_case(cloudflared_sha))
        && sha256_file(&manifest).is_ok_and(|h| h.eq_ignore_ascii_case(manifest_sha))
}

fn verified_official_tunnel(executable: &Path) -> bool {
    executable
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(exe_name()))
        && executable.parent().is_some_and(|dir| {
            verified_official_bundle_with_hashes(
                dir,
                OFFICIAL_TUNNEL_BINARY_SHA256,
                OFFICIAL_CLOUDFLARED_BINARY_SHA256,
                OFFICIAL_CLOUDFLARED_MANIFEST_SHA256,
            )
        })
}

fn ensure_supported_platform() -> Result<(), String> {
    if cfg!(any(
        all(target_os = "windows", target_arch = "x86_64"),
        all(target_os = "linux", target_arch = "x86_64")
    )) {
        Ok(())
    } else {
        Err("Official automatic tunnel client download is supported only on Windows x64 and Linux x64. Select a local tunnel-client binary manually.".into())
    }
}

fn is_managed_official_path(executable: &Path, config_path: &Path) -> bool {
    let Some(root) = config_path.parent() else {
        return false;
    };
    let tunnel_root = root.join("tunnel-client");
    let Ok(canon_root) = tunnel_root.canonicalize() else {
        return false;
    };
    let Some(parent_dir) = executable.parent() else {
        return false;
    };
    let Some(grandparent) = parent_dir.parent() else {
        return false;
    };
    if grandparent != canon_root.as_path() {
        return false;
    }
    parent_dir
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.starts_with('v') && name.len() > 1)
}

fn is_allowed_official_download_url(url: &reqwest::Url) -> bool {
    if url.scheme() != "https" || url.port().is_some() {
        return false;
    }
    let Some(host) = url.host_str().map(str::to_ascii_lowercase) else {
        return false;
    };
    if !OFFICIAL_ALLOWED_DOWNLOAD_HOSTS
        .iter()
        .any(|allowed| host == *allowed)
    {
        return false;
    }
    if host == "github.com" && !url.path().starts_with("/openai/tunnel-client/releases/") {
        return false;
    }
    true
}

fn sanitize_download_error(err: reqwest::Error) -> String {
    scrub(&err.without_url().to_string(), "")
}

fn update_install_progress(
    progress: Option<&Arc<Mutex<TunnelInstallProgress>>>,
    update: impl FnOnce(&mut TunnelInstallProgress),
) {
    if let Some(shared) = progress {
        if let Ok(mut guard) = shared.lock() {
            update(&mut guard);
        }
    }
}

fn download_official_archive(
    url: &str,
    progress: Option<&Arc<Mutex<TunnelInstallProgress>>>,
) -> Result<Vec<u8>, String> {
    let parsed = reqwest::Url::parse(url)
        .map_err(|_| "Refusing to download tunnel client from an invalid URL".to_string())?;
    if !is_allowed_official_download_url(&parsed) {
        return Err("Refusing to download tunnel client from a non-official URL".into());
    }
    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many redirects while downloading official tunnel client");
        }
        if !is_allowed_official_download_url(attempt.url()) {
            return attempt.error("Blocked redirect to untrusted download host");
        }
        attempt.follow()
    });
    let client = reqwest::blocking::Client::builder()
        .https_only(true)
        .redirect(redirect_policy)
        .user_agent("MCP-Code-Tunnel-Installer/0.3")
        .connect_timeout(std::time::Duration::from_secs(20))
        .timeout(std::time::Duration::from_secs(180))
        .build()
        .map_err(|e| {
            format!(
                "Could not prepare official tunnel download: {}",
                sanitize_download_error(e)
            )
        })?;

    let mut last_error = String::new();
    for attempt in 1_u8..=2_u8 {
        update_install_progress(progress, |p| {
            p.active = true;
            p.phase = "downloading";
            p.attempt = attempt;
            p.max_attempts = 2;
            p.downloaded_bytes = 0;
            p.total_bytes = None;
            p.message = Some(if attempt == 1 {
                format!("Downloading official client v{OFFICIAL_TUNNEL_VERSION}…")
            } else {
                format!("Retrying official download ({attempt}/2)…")
            });
        });

        match client
            .get(parsed.clone())
            .send()
            .and_then(|r| r.error_for_status())
        {
            Ok(mut response) => {
                let total = response.content_length();
                if total.is_some_and(|size| size > MAX_OFFICIAL_TUNNEL_ARCHIVE_BYTES) {
                    return Err("Official tunnel download exceeds the permitted size".into());
                }
                update_install_progress(progress, |p| {
                    p.total_bytes = total;
                });

                let mut bytes = Vec::with_capacity(
                    total
                        .and_then(|n| usize::try_from(n).ok())
                        .unwrap_or(0)
                        .min(MAX_OFFICIAL_TUNNEL_ARCHIVE_BYTES as usize),
                );
                let mut buf = [0_u8; 64 * 1024];
                let mut read_err: Option<String> = None;
                loop {
                    match response.read(&mut buf) {
                        Ok(0) => break,
                        Ok(count) => {
                            let next_len = bytes.len() as u64 + count as u64;
                            if next_len > MAX_OFFICIAL_TUNNEL_ARCHIVE_BYTES {
                                return Err(
                                    "Official tunnel download exceeds the permitted size".into()
                                );
                            }
                            bytes.extend_from_slice(&buf[..count]);
                            let downloaded = bytes.len() as u64;
                            update_install_progress(progress, |p| {
                                p.downloaded_bytes = downloaded;
                            });
                        }
                        Err(err) => {
                            read_err = Some(format!(
                                "Could not read official tunnel download (attempt {attempt}/2): {}",
                                scrub(&err.to_string(), "")
                            ));
                            break;
                        }
                    }
                }
                if let Some(err) = read_err {
                    last_error = err;
                    if attempt < 2 {
                        std::thread::sleep(std::time::Duration::from_millis(750));
                        continue;
                    }
                    break;
                }
                return Ok(bytes);
            }
            Err(err) => {
                last_error = format!(
                    "Could not download the official tunnel client (attempt {attempt}/2): {}",
                    sanitize_download_error(err)
                );
                if attempt < 2 {
                    std::thread::sleep(std::time::Duration::from_millis(750));
                }
            }
        }
    }
    Err(last_error)
}

const OFFICIAL_ALLOWED_BUNDLE_FILES: &[&str] = &[
    "tunnel-client.exe",
    "tunnel-client",
    "cloudflared.exe",
    "cloudflared",
    "cloudflared-manifest.json",
    "license",
    "notice",
    "tunnel-client-v0.0.21-windows-amd64-licenses.txt",
    "tunnel-client-v0.0.21-windows-amd64.spdx.json",
    "tunnel-client-v0.0.21-linux-amd64-licenses.txt",
    "tunnel-client-v0.0.21-linux-amd64.spdx.json",
];

fn is_allowed_bundle_filename(lower: &str) -> bool {
    OFFICIAL_ALLOWED_BUNDLE_FILES.contains(&lower)
}

fn extract_official_tunnel(archive_bytes: &[u8], destination: &Path) -> Result<PathBuf, String> {
    let mut archive = ZipArchive::new(Cursor::new(archive_bytes))
        .map_err(|e| format!("Official tunnel archive is invalid: {e}"))?;
    fs::create_dir_all(destination)
        .map_err(|e| format!("Could not prepare tunnel install directory: {e}"))?;

    let mut seen_names: HashSet<String> = HashSet::new();
    let mut total_extracted: u64 = 0;

    for index in 0..archive.len() {
        let entry = archive
            .by_index(index)
            .map_err(|e| format!("Could not read official tunnel archive: {e}"))?;
        if entry.is_dir() || !entry.is_file() {
            return Err(
                "Official tunnel archive contains unsupported directory or irregular entry".into(),
            );
        }
        if let Some(mode) = entry.unix_mode() {
            let file_type = mode & 0o170000;
            if file_type == 0o120000 || (file_type != 0 && file_type != 0o100000) {
                return Err(
                    "Official tunnel archive contains unsupported symbolic links or special files"
                        .into(),
                );
            }
        }
        let Some(relative) = entry.enclosed_name() else {
            return Err("Official tunnel archive contains an unsafe entry path".into());
        };
        if relative.components().count() != 1 {
            return Err("Official tunnel archive contains unexpected nested entries".into());
        }
        let Some(file_name) = relative.file_name().and_then(|n| n.to_str()) else {
            return Err("Official tunnel archive contains an invalid filename".into());
        };
        if file_name.contains(':')
            || file_name.contains('\\')
            || file_name.contains('/')
            || file_name.chars().any(char::is_control)
        {
            return Err(format!(
                "Official tunnel archive contains unsafe filename: {file_name}"
            ));
        }
        let lower = file_name.to_ascii_lowercase();
        if !is_allowed_bundle_filename(&lower) {
            return Err(format!(
                "Official tunnel archive contains unexpected file: {file_name}"
            ));
        }
        if !seen_names.insert(lower) {
            return Err(format!(
                "Official tunnel archive contains duplicate entry: {file_name}"
            ));
        }
        let remaining = MAX_OFFICIAL_TUNNEL_EXTRACTED_BYTES.saturating_sub(total_extracted);
        if remaining == 0 {
            return Err("Official tunnel archive exceeds the permitted extracted size".into());
        }
        let output = destination.join(file_name);
        let mut file = fs::File::create(&output)
            .map_err(|e| format!("Could not write extracted tunnel file: {e}"))?;
        let mut limited = entry.take(remaining + 1);
        let written = std::io::copy(&mut limited, &mut file)
            .map_err(|e| format!("Could not extract official tunnel bundle: {e}"))?;
        total_extracted += written;
        if total_extracted > MAX_OFFICIAL_TUNNEL_EXTRACTED_BYTES {
            return Err("Official tunnel archive exceeds the permitted extracted size".into());
        }
        file.flush()
            .map_err(|e| format!("Could not finalize extracted tunnel file: {e}"))?;
        #[cfg(unix)]
        if file_name.eq_ignore_ascii_case("tunnel-client")
            || file_name.eq_ignore_ascii_case("cloudflared")
        {
            use std::os::unix::fs::PermissionsExt;
            let mut perms = fs::metadata(&output)
                .map_err(|e| format!("Could not read extracted tunnel file permissions: {e}"))?
                .permissions();
            perms.set_mode(0o755);
            fs::set_permissions(&output, perms)
                .map_err(|e| format!("Could not mark extracted tunnel binary executable: {e}"))?;
        }
    }

    let tunnel_exe = destination.join(exe_name());
    let cloudflared_exe = destination.join(cloudflared_name());
    let manifest_json = destination.join("cloudflared-manifest.json");
    if !seen_names.contains(&exe_name().to_ascii_lowercase()) || !tunnel_exe.is_file() {
        return Err(format!("Official tunnel archive does not contain {}", exe_name()));
    }
    if !seen_names.contains(&cloudflared_name().to_ascii_lowercase()) || !cloudflared_exe.is_file() {
        return Err(format!("Official tunnel archive does not contain {}", cloudflared_name()));
    }
    if !seen_names.contains("cloudflared-manifest.json") || !manifest_json.is_file() {
        return Err("Official tunnel archive does not contain cloudflared-manifest.json".into());
    }
    Ok(tunnel_exe)
}

#[derive(Default)]
struct ProfileInspection {
    found: bool,
    tunnel_id: Option<String>,
    mcp_url: Option<String>,
    url_matches_mcp: Option<bool>,
    issue: Option<String>,
}

#[derive(Deserialize)]
struct TunnelProfileYaml {
    tunnel_id: Option<String>,
    control_plane: Option<TunnelProfileControlPlane>,
    mcp: Option<TunnelProfileMcp>,
}

#[derive(Deserialize)]
struct TunnelProfileControlPlane {
    tunnel_id: Option<String>,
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

fn is_valid_local_mcp_url(raw: &str, target_port: u16) -> bool {
    let Ok(parsed) = reqwest::Url::parse(raw) else {
        return false;
    };
    parsed.scheme() == "http"
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && parsed.host_str().is_some_and(|h| {
            h.eq_ignore_ascii_case("127.0.0.1") || h.eq_ignore_ascii_case("localhost")
        })
        && parsed.port() == Some(target_port)
        && parsed.path() == "/mcp"
        && parsed.query().is_none()
        && parsed.fragment().is_none()
}

fn inspect_profile_content(
    profile: &str,
    content: &str,
    ext: &str,
    target_port: u16,
) -> ProfileInspection {
    if ext.eq_ignore_ascii_case("toml") {
        // Legacy fallback for TOML profiles if ever used.
        let mut in_mcp = false;
        let mut found_url: Option<String> = None;
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with('[') {
                in_mcp = trimmed.eq_ignore_ascii_case("[mcp]")
                    || trimmed.to_ascii_lowercase().starts_with("[mcp.");
                continue;
            }
            if in_mcp && (trimmed.starts_with("url") || trimmed.starts_with("backend_url")) {
                if let Some(pos) = trimmed.find("http://").or_else(|| trimmed.find("https://")) {
                    let raw = &trimmed[pos..];
                    let end = raw
                        .find(|c: char| c.is_whitespace() || c == '"' || c == '\'')
                        .unwrap_or(raw.len());
                    found_url = Some(raw[..end].trim_end_matches('/').to_string());
                    break;
                }
            }
        }
        let url_matches_mcp = found_url
            .as_ref()
            .map(|u| is_valid_local_mcp_url(u, target_port));
        let issue = match (&found_url, url_matches_mcp) {
            (Some(url), Some(false)) => Some(format!(
                "Adres MCP w profilu ({url}) różni się od lokalnego serwera MCP (http://127.0.0.1:{target_port}/mcp). Zmień port w Zaawansowanych lub zaktualizuj profil."
            )),
            _ => None,
        };
        return ProfileInspection {
            found: true,
            tunnel_id: None,
            mcp_url: found_url,
            url_matches_mcp,
            issue,
        };
    }

    let parsed: TunnelProfileYaml = match serde_yml::from_str(content) {
        Ok(doc) => doc,
        Err(err) => {
            return ProfileInspection {
                found: true,
                tunnel_id: None,
                mcp_url: None,
                url_matches_mcp: Some(false),
                issue: Some(format!(
                    "Nie udało się sparsować profilu YAML „{profile}”: {err}"
                )),
            };
        }
    };

    let tunnel_id = parsed
        .control_plane
        .and_then(|cp| cp.tunnel_id)
        .or(parsed.tunnel_id)
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty());

    let Some(mcp) = parsed.mcp else {
        return ProfileInspection {
            found: true,
            tunnel_id,
            mcp_url: None,
            url_matches_mcp: Some(false),
            issue: Some(format!(
                "W profilu „{profile}” brakuje sekcji `mcp.server_urls` z wpisem `channel: main`."
            )),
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
                tunnel_id,
                mcp_url: None,
                url_matches_mcp: Some(false),
                issue: Some(format!(
                    "W profilu „{profile}” brakuje wpisu `channel: main` z adresem `url` w `mcp.server_urls`."
                )),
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
            tunnel_id,
            mcp_url: None,
            url_matches_mcp: Some(false),
            issue: Some(format!(
                "W profilu „{profile}” brakuje wpisu `channel: main` z adresem `url` w `mcp.server_urls`."
            )),
        };
    };

    let matches = is_valid_local_mcp_url(&url, target_port);
    let issue = if !matches {
        Some(format!(
            "Adres MCP w profilu ({url}) różni się od lokalnego serwera MCP (http://127.0.0.1:{target_port}/mcp). Zmień port w Zaawansowanych lub zaktualizuj profil."
        ))
    } else {
        None
    };

    ProfileInspection {
        found: true,
        tunnel_id,
        mcp_url: Some(url),
        url_matches_mcp: Some(matches),
        issue,
    }
}

fn non_empty_env(get_env: &impl Fn(&str) -> Option<String>, key: &str) -> Option<PathBuf> {
    get_env(key)
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

fn resolve_profile_dir_from_env<F>(get_env: F) -> Option<PathBuf>
where
    F: Fn(&str) -> Option<String>,
{
    if let Some(dir) = non_empty_env(&get_env, "TUNNEL_CLIENT_PROFILE_DIR") {
        return Some(dir);
    }
    if let Some(xdg) = non_empty_env(&get_env, "XDG_CONFIG_HOME") {
        return Some(xdg.join("tunnel-client"));
    }
    if let Some(home) = non_empty_env(&get_env, "HOME") {
        return Some(home.join(".config").join("tunnel-client"));
    }
    if cfg!(windows) {
        if let Some(appdata) = non_empty_env(&get_env, "APPDATA") {
            return Some(appdata.join("tunnel-client"));
        }
    }
    None
}

fn inspect_profile_in_dir(profile: &str, dir: &Path, target_port: u16) -> ProfileInspection {
    let mut found_path: Option<(PathBuf, &'static str)> = None;
    for ext in ["yaml", "yml", "json", "toml"] {
        let p = dir.join(format!("{profile}.{ext}"));
        if p.is_file() {
            found_path = Some((p, ext));
            break;
        }
    }
    let Some((path, ext)) = found_path else {
        return ProfileInspection {
            found: false,
            tunnel_id: None,
            mcp_url: None,
            url_matches_mcp: None,
            issue: Some(format!(
                "Nie znaleziono profilu „{profile}” w {}. Utwórz go w MCP Code lub wskaż prawidłowy profil.",
                dir.display()
            )),
        };
    };
    let content = fs::read_to_string(&path).unwrap_or_default();
    inspect_profile_content(profile, &content, ext, target_port)
}

fn inspect_profile(profile: &str, target_port: u16) -> ProfileInspection {
    if !profile_valid(profile) {
        return ProfileInspection {
            found: false,
            tunnel_id: None,
            mcp_url: None,
            url_matches_mcp: None,
            issue: Some(
                "Nazwa profilu może zawierać tylko litery, cyfry, myślniki i podkreślenia.".into(),
            ),
        };
    }
    let Some(dir) = resolve_profile_dir_from_env(|key| std::env::var(key).ok()) else {
        return ProfileInspection {
            found: false,
            tunnel_id: None,
            mcp_url: None,
            url_matches_mcp: None,
            issue: Some(format!(
                "Nie udało się ustalić katalogu profili dla „{profile}”."
            )),
        };
    };
    inspect_profile_in_dir(profile, &dir, target_port)
}

fn validate_tunnel_id(raw: &str) -> Result<String, String> {
    if raw.is_empty()
        || raw.len() > 64
        || !raw.is_ascii()
        || raw.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err("Enter a valid Tunnel ID (e.g. tunnel_<32 chars> or tunnel_<ns>_<32 chars>) without spaces.".into());
    }
    let Some(rest) = raw.strip_prefix("tunnel_") else {
        return Err("Tunnel ID must start with `tunnel_`.".into());
    };
    let is_lower_alnum = |s: &str| {
        s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    };
    let valid = if let Some((ns, id)) = rest.split_once('_') {
        ns.len() == 4 && is_lower_alnum(ns) && id.len() == 32 && is_lower_alnum(id)
    } else {
        rest.len() == 32 && is_lower_alnum(rest)
    };
    if !valid {
        return Err("Tunnel ID must match `tunnel_<32 lowercase alphanumeric>` or `tunnel_<4-char namespace>_<32 lowercase alphanumeric>`.".into());
    }
    Ok(raw.to_string())
}

fn build_tunnel_init_command(
    executable: &Path,
    profile: &str,
    tunnel_id: &str,
    mcp_url: &str,
    credential: &str,
) -> Command {
    let mut command = Command::new(executable);
    command
        .arg("init")
        .arg("--sample")
        .arg("sample_mcp_remote_no_auth")
        .arg("--profile")
        .arg(profile)
        .arg("--tunnel-id")
        .arg(tunnel_id)
        .arg("--mcp-server-url")
        .arg(mcp_url)
        .env_remove("OPENAI_API_KEY")
        .env("CONTROL_PLANE_API_KEY", credential)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    command
}

fn run_command_with_timeout(
    mut command: Command,
    credential: &str,
    timeout: std::time::Duration,
) -> Result<(), String> {
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|e| {
        format!(
            "Failed to start tunnel-client init: {}",
            scrub(&e.to_string(), credential)
        )
    })?;
    let stdout = child
        .stdout
        .take()
        .ok_or("Tunnel init stdout unavailable")?;
    let stderr = child
        .stderr
        .take()
        .ok_or("Tunnel init stderr unavailable")?;
    let stdout_reader = std::thread::spawn(move || read_bounded(stdout));
    let stderr_reader = std::thread::spawn(move || read_bounded(stderr));
    let status = match child
        .wait_timeout(timeout)
        .map_err(|e| scrub(&e.to_string(), credential))?
    {
        Some(status) => status,
        None => {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Creating the mcp-code profile timed out after 30s.".into());
        }
    };
    let out = stdout_reader
        .join()
        .map_err(|_| "Tunnel init stdout reader failed")?;
    let err = stderr_reader
        .join()
        .map_err(|_| "Tunnel init stderr reader failed")?;
    if status.success() {
        return Ok(());
    }
    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out),
        String::from_utf8_lossy(&err)
    );
    let scrubbed = combined
        .lines()
        .take(50)
        .map(|line| scrub(line, credential))
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(500)
        .collect::<String>();
    if scrubbed.trim().is_empty() {
        Err(format!(
            "tunnel-client init failed with exit code {:?}.",
            status.code()
        ))
    } else {
        Err(format!("tunnel-client init failed: {}", scrubbed.trim()))
    }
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
    if [
        "authorization",
        "api_key",
        "apikey",
        "bearer ",
        "sk-",
        "secret",
        "token",
        "credential",
        "sig=",
        "jwt=",
        "x-amz-signature",
    ]
    .iter()
    .any(|term| lowered.contains(term))
        || (!credential.is_empty() && line.contains(credential))
    {
        return "[sensitive log line redacted]".into();
    }
    line.chars().take(500).collect()
}

fn collect_logs<R: std::io::Read + Send + 'static>(
    stream: R,
    logs: Arc<Mutex<VecDeque<String>>>,
    credential: String,
) {
    std::thread::spawn(move || {
        for line in BufReader::new(stream).lines() {
            let Ok(line) = line else { break };
            if let Ok(mut logs) = logs.lock() {
                if logs.len() >= 200 {
                    logs.pop_front();
                }
                logs.push_back(scrub(&line, &credential));
            }
        }
    });
}

fn read_bounded<R: Read>(mut stream: R) -> Vec<u8> {
    let mut kept = Vec::new();
    let mut buffer = [0_u8; 4096];
    while let Ok(count) = stream.read(&mut buffer) {
        if count == 0 {
            break;
        }
        let available = 100_000_usize.saturating_sub(kept.len());
        kept.extend_from_slice(&buffer[..count.min(available)]);
    }
    kept
}

fn stage_official_bundle_with_hashes<F>(
    install_dir: &Path,
    executable: &Path,
    tunnel_sha: &str,
    cloudflared_sha: &str,
    manifest_sha: &str,
    archive_sha: &str,
    progress: Option<&Arc<Mutex<TunnelInstallProgress>>>,
    fetcher: F,
) -> Result<Option<PathBuf>, String>
where
    F: FnOnce(&str, Option<&Arc<Mutex<TunnelInstallProgress>>>) -> Result<Vec<u8>, String>,
{
    let already_verified = executable
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(exe_name()))
        && executable.parent().is_some_and(|dir| {
            verified_official_bundle_with_hashes(dir, tunnel_sha, cloudflared_sha, manifest_sha)
        });
    if already_verified {
        return Ok(None);
    }
    let bytes = match fetcher(OFFICIAL_TUNNEL_ARCHIVE_URL, progress) {
        Ok(bytes) => bytes,
        Err(err) => {
            let safe_err = scrub(&err, "");
            update_install_progress(progress, |p| {
                p.active = false;
                p.phase = "error";
                p.message = Some(safe_err.clone());
            });
            return Err(safe_err);
        }
    };

    update_install_progress(progress, |p| {
        p.phase = "verifying";
        p.message = Some("Verifying archive SHA-256…".into());
    });
    if !sha256_hex(&bytes).eq_ignore_ascii_case(archive_sha) {
        let err = "Official tunnel download failed integrity verification and was not installed"
            .to_string();
        update_install_progress(progress, |p| {
            p.active = false;
            p.phase = "error";
            p.message = Some(err.clone());
        });
        return Err(err);
    }

    let staging = install_dir.with_extension("downloading");
    if staging.exists() {
        if let Err(e) = fs::remove_dir_all(&staging) {
            let err = format!("Could not clear incomplete tunnel download: {e}");
            update_install_progress(progress, |p| {
                p.active = false;
                p.phase = "error";
                p.message = Some(err.clone());
            });
            return Err(err);
        }
    }

    update_install_progress(progress, |p| {
        p.phase = "extracting";
        p.message = Some("Extracting verified bundle…".into());
    });
    let staged_executable = match extract_official_tunnel(&bytes, &staging) {
        Ok(path) => path,
        Err(err) => {
            let _ = fs::remove_dir_all(&staging);
            update_install_progress(progress, |p| {
                p.active = false;
                p.phase = "error";
                p.message = Some(err.clone());
            });
            return Err(err);
        }
    };

    update_install_progress(progress, |p| {
        p.phase = "verifying";
        p.message = Some("Verifying extracted binaries (SHA-256)…".into());
    });
    let staged_ok = staged_executable.parent().is_some_and(|dir| {
        verified_official_bundle_with_hashes(dir, tunnel_sha, cloudflared_sha, manifest_sha)
    });
    if !staged_ok {
        let _ = fs::remove_dir_all(&staging);
        let err = "Official tunnel bundle failed integrity verification and was not installed"
            .to_string();
        update_install_progress(progress, |p| {
            p.active = false;
            p.phase = "error";
            p.message = Some(err.clone());
        });
        return Err(err);
    }
    Ok(Some(staging))
}

fn stage_official_bundle_with_fetcher<F>(
    install_dir: &Path,
    executable: &Path,
    progress: Option<&Arc<Mutex<TunnelInstallProgress>>>,
    fetcher: F,
) -> Result<Option<PathBuf>, String>
where
    F: FnOnce(&str, Option<&Arc<Mutex<TunnelInstallProgress>>>) -> Result<Vec<u8>, String>,
{
    stage_official_bundle_with_hashes(
        install_dir,
        executable,
        OFFICIAL_TUNNEL_BINARY_SHA256,
        OFFICIAL_CLOUDFLARED_BINARY_SHA256,
        OFFICIAL_CLOUDFLARED_MANIFEST_SHA256,
        OFFICIAL_TUNNEL_ARCHIVE_SHA256,
        progress,
        fetcher,
    )
}

impl TunnelManager {
    pub fn load(app: &tauri::AppHandle) -> Result<Self, String> {
        let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
        let config_path = dir.join("tunnel.json");
        let credential_path = dir.join("tunnel-credential.dpapi");
        let config = if config_path.is_file() {
            serde_json::from_slice(&fs::read(&config_path).map_err(|e| e.to_string())?)
                .map_err(|e| format!("Invalid tunnel settings: {e}"))?
        } else {
            TunnelConfig::default()
        };
        Ok(Self {
            config,
            child: None,
            logs: Arc::new(Mutex::new(VecDeque::new())),
            error: None,
            wants_running: false,
            install_progress: Arc::new(Mutex::new(TunnelInstallProgress::default())),
            config_path,
            credential_path,
        })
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
        let dir = self
            .credential_path
            .parent()
            .ok_or("Invalid credential path")?;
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
        if !profile_valid(&config.profile) {
            return Err(
                "Profile must contain 1–64 letters, digits, hyphens, or underscores".into(),
            );
        }
        if config.mcp_port < 1024 {
            return Err("MCP port must be between 1024 and 65535".into());
        }
        if !config.executable.is_empty() {
            find_executable_with_managed(&config.executable, None)?;
        }
        let dir = self
            .config_path
            .parent()
            .ok_or("Invalid configuration path")?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let content = serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?;
        let temp = self.config_path.with_extension("json.tmp");
        fs::write(&temp, content).map_err(|e| e.to_string())?;
        fs::rename(&temp, &self.config_path).map_err(|e| e.to_string())?;
        self.config = config;
        Ok(())
    }

    pub fn install_official_shared(
        shared: Arc<Mutex<TunnelManager>>,
    ) -> Result<TunnelStatus, String> {
        ensure_supported_platform()?;
        let (config_path, install_progress) = {
            let guard = shared
                .lock()
                .map_err(|_| "Tunnel lock poisoned".to_string())?;
            if guard.child.is_some() {
                return Err(
                    "Stop the running tunnel before installing or updating its client".into(),
                );
            }
            {
                let mut progress = guard
                    .install_progress
                    .lock()
                    .map_err(|_| "Tunnel progress lock poisoned".to_string())?;
                if progress.active {
                    return Err("Official tunnel client download is already in progress.".into());
                }
                *progress = TunnelInstallProgress {
                    active: true,
                    phase: "downloading",
                    downloaded_bytes: 0,
                    total_bytes: None,
                    attempt: 1,
                    max_attempts: 2,
                    version: OFFICIAL_TUNNEL_VERSION,
                    message: Some("Connecting to official GitHub release…".into()),
                };
            }
            (guard.config_path.clone(), guard.install_progress.clone())
        };

        let install_dir = match official_tunnel_install_dir(&config_path) {
            Ok(dir) => dir,
            Err(err) => {
                update_install_progress(Some(&install_progress), |p| {
                    p.active = false;
                    p.phase = "error";
                    p.message = Some(err.clone());
                });
                return Err(err);
            }
        };
        let executable = install_dir.join(exe_name());
        let staging_to_commit = stage_official_bundle_with_fetcher(
            &install_dir,
            &executable,
            Some(&install_progress),
            download_official_archive,
        )?;

        let mut manager = shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())?;
        if manager.child.is_some() {
            if let Some(staging) = staging_to_commit {
                let _ = fs::remove_dir_all(&staging);
            }
            let err =
                "Stop the running tunnel before installing or updating its client".to_string();
            update_install_progress(Some(&install_progress), |p| {
                p.active = false;
                p.phase = "error";
                p.message = Some(err.clone());
            });
            return Err(err);
        }
        if let Some(staging) = staging_to_commit {
            if install_dir.exists() {
                if let Err(e) = fs::remove_dir_all(&install_dir) {
                    let _ = fs::remove_dir_all(&staging);
                    let err = format!("Could not replace unverified tunnel installation: {e}");
                    update_install_progress(Some(&install_progress), |p| {
                        p.active = false;
                        p.phase = "error";
                        p.message = Some(err.clone());
                    });
                    return Err(err);
                }
            }
            if let Err(e) = fs::rename(&staging, &install_dir) {
                let _ = fs::remove_dir_all(&staging);
                let err = format!("Could not finalize tunnel installation: {e}");
                update_install_progress(Some(&install_progress), |p| {
                    p.active = false;
                    p.phase = "error";
                    p.message = Some(err.clone());
                });
                return Err(err);
            }
        }
        let mut config = manager.config.clone();
        config.executable = executable.display().to_string();
        if let Err(err) = manager.save(config) {
            update_install_progress(Some(&install_progress), |p| {
                p.active = false;
                p.phase = "error";
                p.message = Some(err.clone());
            });
            return Err(err);
        }
        manager.error = None;
        update_install_progress(Some(&install_progress), |p| {
            p.active = false;
            p.phase = "ready";
            p.message = None;
        });
        Ok(manager.status())
    }

    pub fn status(&mut self) -> TunnelStatus {
        if let Some(child) = &mut self.child {
            match child.try_wait() {
                Ok(Some(exit)) => {
                    let last_log =
                        self.logs.lock().ok().and_then(|q| {
                            q.iter().rev().find(|line| !line.trim().is_empty()).cloned()
                        });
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
        let logs: Vec<String> = self
            .logs
            .lock()
            .map(|logs| logs.iter().cloned().collect())
            .unwrap_or_default();
        let ready = self.child.is_some()
            && self
                .logs
                .lock()
                .map(|q| logs_indicate_ready(&q))
                .unwrap_or(false);
        let managed_dir = official_tunnel_install_dir(&self.config_path).ok();
        let mut detected =
            find_executable_with_managed(&self.config.executable, managed_dir.as_deref()).ok();
        if detected.as_ref().is_some_and(|p| {
            is_managed_official_path(p, &self.config_path) && !verified_official_tunnel(p)
        }) {
            detected = None;
        }
        let official_verified = detected.as_ref().is_some_and(|p| {
            is_managed_official_path(p, &self.config_path) && verified_official_tunnel(p)
        });
        let profile_info = inspect_profile(&self.config.profile, self.config.mcp_port);
        let install = self
            .install_progress
            .lock()
            .map(|p| p.clone())
            .unwrap_or_default();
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
            official_executable_verified: official_verified,
            detected_executable: detected.map(|p| p.display().to_string()),
            profile_found: profile_info.found,
            profile_mcp_url: profile_info.mcp_url,
            profile_url_matches_mcp: profile_info.url_matches_mcp,
            profile_issue: profile_info.issue,
            error: self.error.clone(),
            logs,
            install,
        }
    }

    pub fn start(&mut self) -> Result<TunnelStatus, String> {
        let current = self.status();
        if current.state == "connected" || current.state == "starting" {
            return Ok(current);
        }
        let (credential, _) = self.resolve_credential();
        let credential =
            credential.ok_or("Tunnel Runtime API Key (CONTROL_PLANE_API_KEY) is not configured")?;
        if !profile_valid(&self.config.profile) {
            return Err("Invalid tunnel profile".into());
        }
        let managed_dir = official_tunnel_install_dir(&self.config_path).ok();
        let executable =
            find_executable_with_managed(&self.config.executable, managed_dir.as_deref())?;
        if is_managed_official_path(&executable, &self.config_path)
            && !verified_official_tunnel(&executable)
        {
            return Err("Managed official tunnel client failed integrity verification. Click Download official client to reinstall.".into());
        }
        if let Ok(mut logs) = self.logs.lock() {
            logs.clear();
        }
        let mut command = Command::new(executable);
        command
            .arg("run")
            .arg("--profile")
            .arg(&self.config.profile)
            .env("CONTROL_PLANE_API_KEY", &credential)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command
            .spawn()
            .map_err(|e| format!("Tunnel startup failed: {e}"))?;
        if let Some(stdout) = child.stdout.take() {
            collect_logs(stdout, self.logs.clone(), credential.clone());
        }
        if let Some(stderr) = child.stderr.take() {
            collect_logs(stderr, self.logs.clone(), credential);
        }
        self.child = Some(child);
        self.error = None;
        self.wants_running = true;
        Ok(self.status())
    }

    pub fn stop(&mut self) -> Result<TunnelStatus, String> {
        self.wants_running = false;
        if let Some(mut child) = self.child.take() {
            child
                .kill()
                .map_err(|e| format!("Could not stop owned tunnel process: {e}"))?;
            child.wait().map_err(|e| e.to_string())?;
        }
        self.error = None;
        Ok(self.status())
    }

    fn init_profile_with_ops<I, R>(
        &self,
        tunnel_id: &str,
        official_exe: &Path,
        official_verified: bool,
        inspector: I,
        runner: R,
    ) -> Result<(), String>
    where
        I: Fn(&str, u16) -> ProfileInspection,
        R: FnOnce(&Path, &str, &str, &str, &str) -> Result<(), String>,
    {
        let validated_id = validate_tunnel_id(tunnel_id)?;
        if !official_verified {
            return Err("Official managed tunnel-client.exe must be downloaded and SHA-256 verified before creating the mcp-code profile.".into());
        }
        let (credential, _) = self.resolve_credential();
        let credential = credential
            .ok_or("Tunnel Runtime API Key (CONTROL_PLANE_API_KEY) must be saved first.")?;
        let mcp_url = format!("http://127.0.0.1:{}/mcp", self.config.mcp_port);

        let existing = inspector("mcp-code", self.config.mcp_port);
        if existing.found {
            if existing.url_matches_mcp == Some(true)
                && existing.tunnel_id.as_deref() == Some(validated_id.as_str())
            {
                return Ok(());
            }
            return Err(format!(
                "Profile conflict: an existing mcp-code profile has a different Tunnel ID or MCP URL ({}). MCP Code will not overwrite it.",
                existing.mcp_url.as_deref().unwrap_or("unknown")
            ));
        }

        runner(
            official_exe,
            "mcp-code",
            &validated_id,
            &mcp_url,
            &credential,
        )?;

        let created = inspector("mcp-code", self.config.mcp_port);
        if !created.found
            || created.url_matches_mcp != Some(true)
            || created.tunnel_id.as_deref() != Some(validated_id.as_str())
        {
            return Err("tunnel-client init exited cleanly, but the mcp-code profile could not be verified with the expected Tunnel ID and local MCP URL.".into());
        }
        Ok(())
    }

    pub fn init_profile(&mut self, tunnel_id: String) -> Result<TunnelStatus, String> {
        let install_dir = official_tunnel_install_dir(&self.config_path)?;
        let official_exe = install_dir.join(exe_name());
        let official_verified = verified_official_tunnel(&official_exe);
        self.init_profile_with_ops(
            &tunnel_id,
            &official_exe,
            official_verified,
            inspect_profile,
            |exe, profile, tid, url, cred| {
                let cmd = build_tunnel_init_command(exe, profile, tid, url, cred);
                run_command_with_timeout(cmd, cred, std::time::Duration::from_secs(30))
            },
        )?;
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
        let managed_dir = official_tunnel_install_dir(&self.config_path).ok();
        let executable = match find_executable_with_managed(
            &self.config.executable,
            managed_dir.as_deref(),
        ) {
            Ok(path) => path,
            Err(err) => {
                return Ok(TunnelDiagnoseResult {
                    ok: false,
                    category: "missing_executable",
                    summary: "Nie znaleziono pliku tunnel-client.exe.".into(),
                    next_step: "Kliknij „Download official client” lub „Wybierz plik”, aby zainstalować albo wskazać tunnel-client.exe.".into(),
                    details: scrub(&err, ""),
                    exit_code: None,
                });
            }
        };
        if is_managed_official_path(&executable, &self.config_path)
            && !verified_official_tunnel(&executable)
        {
            return Ok(TunnelDiagnoseResult {
                ok: false,
                category: "missing_executable",
                summary: "Zainstalowany plik tunnel-client.exe nie przeszedł weryfikacji integralności SHA-256.".into(),
                next_step: "Kliknij „Download official client”, aby pobrać i zweryfikować oficjalną wersję ponownie.".into(),
                details: "Managed official tunnel binary checksum mismatch.".into(),
                exit_code: None,
            });
        }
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
                next_step: "Wklej klucz ze strony Runtime API Keys i kliknij „Zapisz klucz”."
                    .into(),
                details:
                    "Nie znaleziono klucza w Windows DPAPI ani zmiennej CONTROL_PLANE_API_KEY."
                        .into(),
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
        command
            .arg("doctor")
            .arg("--profile")
            .arg(&self.config.profile)
            .arg("--explain")
            .env("CONTROL_PLANE_API_KEY", &credential)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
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
                    next_step:
                        "Sprawdź plik tunnel-client.exe w Zaawansowanych i spróbuj ponownie.".into(),
                    details: scrub(&format!("Spawn failed: {err}"), &credential),
                    exit_code: None,
                });
            }
        };
        let stdout = child
            .stdout
            .take()
            .ok_or("Tunnel diagnostics stdout unavailable")?;
        let stderr = child
            .stderr
            .take()
            .ok_or("Tunnel diagnostics stderr unavailable")?;
        let stdout_reader = std::thread::spawn(move || read_bounded(stdout));
        let stderr_reader = std::thread::spawn(move || read_bounded(stderr));
        let status = match child
            .wait_timeout(std::time::Duration::from_secs(20))
            .map_err(|e| e.to_string())?
        {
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
        let stdout = stdout_reader
            .join()
            .map_err(|_| "Tunnel stdout reader failed")?;
        let stderr = stderr_reader
            .join()
            .map_err(|_| "Tunnel stderr reader failed")?;
        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&stdout),
            String::from_utf8_lossy(&stderr)
        );
        let scrubbed_body = combined
            .lines()
            .take(200)
            .map(|line| scrub(line, &credential))
            .collect::<Vec<_>>()
            .join("\n");
        let code = status.code();
        let details = format!(
            "Exit code: {}\n{}",
            code.map_or("unknown".into(), |c| c.to_string()),
            scrubbed_body.trim()
        );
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
        let (category, summary, next_step) = if [
            "401",
            "403",
            "unauthorized",
            "forbidden",
            "invalid api key",
            "invalid_api_key",
            "authentication",
        ]
        .iter()
        .any(|k| lower.contains(k))
        {
            (
                "auth_error",
                "Błąd uwierzytelnienia klucza Tunnel Runtime API Key.".to_string(),
                "Sprawdź, czy klucz ma uprawnienia Tunnels Read + Use, albo wklej nowy klucz i powtórz sprawdzenie.".to_string(),
            )
        } else if lower.contains("profile")
            && [
                "not found",
                "missing",
                "does not exist",
                "no such",
                "invalid",
                "unknown",
            ]
            .iter()
            .any(|k| lower.contains(k))
        {
            (
                "profile_issue",
                format!("Problem z profilem tunelu „{}”.", self.config.profile),
                "Utwórz profil w tunnel-client lub wskaż poprawną nazwę profilu w Zaawansowanych."
                    .to_string(),
            )
        } else if [
            "connection refused",
            "127.0.0.1",
            "localhost",
            "upstream",
            "backend",
        ]
        .iter()
        .any(|k| lower.contains(k))
        {
            (
                "local_mcp_unavailable",
                format!(
                    "Lokalny serwer MCP na porcie {} jest niedostępny dla tunelu.",
                    self.config.mcp_port
                ),
                "Upewnij się, że Local MCP działa i port w Zaawansowanych zgadza się z profilem."
                    .to_string(),
            )
        } else {
            (
                "error",
                "Sprawdzenie konfiguracji wykryło błąd.".to_string(),
                "Rozwiń szczegóły techniczne poniżej, popraw konfigurację i uruchom sprawdzenie ponownie.".to_string(),
            )
        };
        Ok(TunnelDiagnoseResult {
            ok: false,
            category,
            summary,
            next_step,
            details,
            exit_code: code,
        })
    }
}

fn validate_profile_for_diagnose(profile_info: ProfileInspection) -> Option<TunnelDiagnoseResult> {
    if profile_info.url_matches_mcp == Some(false) {
        let msg = profile_info
            .issue
            .unwrap_or_else(|| "Adres MCP w profilu wymaga poprawy.".into());
        let summary = if profile_info.mcp_url.is_some() {
            "Adres MCP w profilu różni się od lokalnego serwera MCP.".into()
        } else {
            msg.clone()
        };
        let next_step = if profile_info.mcp_url.is_some() {
            "Popraw port w Zaawansowanych albo zaktualizuj URL w profilu tunnel-client.".into()
        } else {
            "Dodaj wpis z `channel: main` i lokalnym `url` w sekcji `mcp.server_urls` profilu."
                .into()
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
    fn official_tunnel_release_is_pinned_to_openai_and_has_hashes() {
        assert!(
            OFFICIAL_TUNNEL_ARCHIVE_URL
                .starts_with("https://github.com/openai/tunnel-client/releases/download/")
        );
        assert_eq!(OFFICIAL_TUNNEL_VERSION, "0.0.21");
        for hash in [
            OFFICIAL_TUNNEL_ARCHIVE_SHA256,
            OFFICIAL_TUNNEL_BINARY_SHA256,
            OFFICIAL_CLOUDFLARED_BINARY_SHA256,
            OFFICIAL_CLOUDFLARED_MANIFEST_SHA256,
        ] {
            assert_eq!(hash.len(), 64);
            assert!(hash.chars().all(|c| c.is_ascii_hexdigit()));
        }
    }

    #[test]
    fn allowed_official_download_url_enforces_https_and_host_allowlist() {
        let valid_github = reqwest::Url::parse(OFFICIAL_TUNNEL_ARCHIVE_URL).unwrap();
        let valid_cdn = reqwest::Url::parse("https://release-assets.githubusercontent.com/github-production-release-asset/123/tunnel-client.zip?sig=secret").unwrap();
        let http_url = reqwest::Url::parse(
            "http://github.com/openai/tunnel-client/releases/download/v0.0.21/file.zip",
        )
        .unwrap();
        let wrong_repo = reqwest::Url::parse(
            "https://github.com/evil/tunnel-client/releases/download/v0.0.21/file.zip",
        )
        .unwrap();
        let wrong_host = reqwest::Url::parse("https://example.com/tunnel-client.zip").unwrap();

        assert!(is_allowed_official_download_url(&valid_github));
        assert!(is_allowed_official_download_url(&valid_cdn));
        assert!(!is_allowed_official_download_url(&http_url));
        assert!(!is_allowed_official_download_url(&wrong_repo));
        assert!(!is_allowed_official_download_url(&wrong_host));
    }

    #[test]
    fn sha256_helper_matches_known_value() {
        assert_eq!(
            sha256_hex(b"mcp-code"),
            "77a77125efcdbd23e7450f0ab00786a1903b42d47b28bfc43d77183756654229"
        );
    }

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
        assert_eq!(
            ok_info.mcp_url.as_deref(),
            Some("http://127.0.0.1:8765/mcp")
        );
        assert_eq!(ok_info.url_matches_mcp, Some(true));
        assert!(ok_info.issue.is_none());
        assert!(validate_profile_for_diagnose(ok_info).is_none());

        let mismatch_info = inspect_profile_content("mcp-code", yaml, "yaml", 8777);
        assert!(mismatch_info.found);
        assert_eq!(
            mismatch_info.mcp_url.as_deref(),
            Some("http://127.0.0.1:8765/mcp")
        );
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

    fn build_zip_bytes(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut buf = Cursor::new(Vec::new());
        {
            let mut writer = zip::ZipWriter::new(&mut buf);
            let options = zip::write::SimpleFileOptions::default();
            for (name, data) in entries {
                writer.start_file(*name, options).expect("start zip entry");
                writer.write_all(data).expect("write zip entry");
            }
            writer.finish().expect("finish zip");
        }
        buf.into_inner()
    }

    fn temp_test_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "mcp-code-tunnel-test-{}-{}",
            label,
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp test dir");
        dir
    }

    #[test]
    fn extract_official_tunnel_extracts_valid_zip_and_rejects_invalid() {
        let dest = temp_test_dir("extract-ok");
        let valid_zip = build_zip_bytes(&[
            (exe_name(), b"dummy-tunnel-exe"),
            (cloudflared_name(), b"dummy-cloudflared-exe"),
            ("cloudflared-manifest.json", b"{\"version\":\"2026.10.2\"}"),
            ("LICENSE", b"Apache-2.0"),
            ("NOTICE", b"Copyright OpenAI"),
            (
                "tunnel-client-v0.0.21-windows-amd64-licenses.txt",
                b"licenses",
            ),
            ("tunnel-client-v0.0.21-windows-amd64.spdx.json", b"{}"),
        ]);
        let extracted =
            extract_official_tunnel(&valid_zip, &dest).expect("valid bundle zip should extract");
        assert!(extracted.is_file());
        assert_eq!(
            fs::read(&extracted).expect("read tunnel-client"),
            b"dummy-tunnel-exe"
        );
        assert_eq!(
            fs::read(dest.join(cloudflared_name())).expect("read cloudflared"),
            b"dummy-cloudflared-exe"
        );
        assert!(dest.join("cloudflared-manifest.json").is_file());
        assert!(dest.join("LICENSE").is_file());
        assert!(dest.join("NOTICE").is_file());
        assert!(
            dest.join("tunnel-client-v0.0.21-windows-amd64-licenses.txt")
                .is_file()
        );
        assert!(
            dest.join("tunnel-client-v0.0.21-windows-amd64.spdx.json")
                .is_file()
        );
        let _ = fs::remove_dir_all(&dest);

        let unknown_txt = build_zip_bytes(&[
            (exe_name(), b"tc"),
            (cloudflared_name(), b"cf"),
            ("cloudflared-manifest.json", b"{}"),
            ("extra.txt", b"nope"),
        ]);
        let unknown_json = build_zip_bytes(&[
            (exe_name(), b"tc"),
            (cloudflared_name(), b"cf"),
            ("cloudflared-manifest.json", b"{}"),
            ("extra.json", b"{}"),
        ]);
        let ads_entry = build_zip_bytes(&[
            (exe_name(), b"tc"),
            (cloudflared_name(), b"cf"),
            ("cloudflared-manifest.json", b"{}"),
            ("tunnel-client.exe:evil", b"ads"),
        ]);
        let mut symlink_buf = Cursor::new(Vec::new());
        {
            let mut writer = zip::ZipWriter::new(&mut symlink_buf);
            let regular = zip::write::SimpleFileOptions::default();
            writer.start_file(exe_name(), regular).unwrap();
            writer.write_all(b"tc").unwrap();
            writer.start_file(cloudflared_name(), regular).unwrap();
            writer.write_all(b"cf").unwrap();
            writer
                .start_file("cloudflared-manifest.json", regular)
                .unwrap();
            writer.write_all(b"{}").unwrap();
            writer
                .add_symlink("LICENSE", "/etc/passwd", regular)
                .unwrap();
            writer.finish().unwrap();
        }
        let symlink_zip = symlink_buf.into_inner();

        let mut dir_buf = Cursor::new(Vec::new());
        {
            let mut writer = zip::ZipWriter::new(&mut dir_buf);
            let regular = zip::write::SimpleFileOptions::default();
            writer.add_directory("subdir/", regular).unwrap();
            writer.start_file(exe_name(), regular).unwrap();
            writer.write_all(b"tc").unwrap();
            writer.start_file(cloudflared_name(), regular).unwrap();
            writer.write_all(b"cf").unwrap();
            writer
                .start_file("cloudflared-manifest.json", regular)
                .unwrap();
            writer.write_all(b"{}").unwrap();
            writer.finish().unwrap();
        }
        let dir_zip = dir_buf.into_inner();

        let missing_tunnel = build_zip_bytes(&[
            (cloudflared_name(), b"cf"),
            ("cloudflared-manifest.json", b"{}"),
        ]);
        let missing_cloudflared =
            build_zip_bytes(&[(exe_name(), b"tc"), ("cloudflared-manifest.json", b"{}")]);
        let missing_manifest = build_zip_bytes(&[(exe_name(), b"tc"), (cloudflared_name(), b"cf")]);
        let unexpected_exe = build_zip_bytes(&[
            (exe_name(), b"tc"),
            (cloudflared_name(), b"cf"),
            ("cloudflared-manifest.json", b"{}"),
            ("evil.exe", b"bad"),
        ]);
        let nested_entry = build_zip_bytes(&[
            (&format!("sub/{}", exe_name()), b"tc"),
            (cloudflared_name(), b"cf"),
            ("cloudflared-manifest.json", b"{}"),
        ]);
        let traversal_entry = build_zip_bytes(&[
            ("../tunnel-client.exe", b"tc"),
            (cloudflared_name(), b"cf"),
            ("cloudflared-manifest.json", b"{}"),
        ]);
        let duplicate_entry = build_zip_bytes(&[
            (exe_name(), b"one"),
            (&exe_name().to_ascii_uppercase(), b"two"),
            (cloudflared_name(), b"cf"),
            ("cloudflared-manifest.json", b"{}"),
        ]);

        for (label, bad_zip) in [
            ("missing_tunnel", missing_tunnel),
            ("missing_cloudflared", missing_cloudflared),
            ("missing_manifest", missing_manifest),
            ("unexpected_exe", unexpected_exe),
            ("unknown_txt", unknown_txt),
            ("unknown_json", unknown_json),
            ("ads_entry", ads_entry),
            ("symlink_zip", symlink_zip),
            ("dir_zip", dir_zip),
            ("nested_entry", nested_entry),
            ("traversal_entry", traversal_entry),
            ("duplicate_entry", duplicate_entry),
            ("not_a_zip", b"not-a-zip".to_vec()),
        ] {
            let dest_bad = temp_test_dir("extract-bad");
            assert!(
                extract_official_tunnel(&bad_zip, &dest_bad).is_err(),
                "expected error for {label}"
            );
            let _ = fs::remove_dir_all(&dest_bad);
        }
    }

    #[test]
    fn verified_official_tunnel_rejects_tampered_binary() {
        let dir = temp_test_dir("verify");
        let exe_path = dir.join(exe_name());
        let cf_path = dir.join(cloudflared_name());
        let manifest_path = dir.join("cloudflared-manifest.json");
        fs::write(&exe_path, b"tunnel-v1").expect("write tunnel");
        fs::write(&cf_path, b"cloudflared-v1").expect("write cloudflared");
        fs::write(&manifest_path, b"manifest-v1").expect("write manifest");

        let tc_hash = sha256_hex(b"tunnel-v1");
        let cf_hash = sha256_hex(b"cloudflared-v1");
        let mf_hash = sha256_hex(b"manifest-v1");
        assert!(verified_official_bundle_with_hashes(
            &dir, &tc_hash, &cf_hash, &mf_hash
        ));

        // Tampering any of the three verified bundle files fails verification
        fs::write(&cf_path, b"tampered-cloudflared").expect("tamper cloudflared");
        assert!(!verified_official_bundle_with_hashes(
            &dir, &tc_hash, &cf_hash, &mf_hash
        ));
        fs::write(&cf_path, b"cloudflared-v1").expect("restore cloudflared");

        fs::write(&manifest_path, b"tampered-manifest").expect("tamper manifest");
        assert!(!verified_official_bundle_with_hashes(
            &dir, &tc_hash, &cf_hash, &mf_hash
        ));
        fs::remove_file(&cf_path).expect("remove cloudflared");
        assert!(!verified_official_bundle_with_hashes(
            &dir, &tc_hash, &cf_hash, &mf_hash
        ));

        assert!(!verified_official_tunnel(&exe_path));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn supported_platform_and_non_official_url_are_enforced() {
        assert_eq!(
            ensure_supported_platform().is_ok(),
            cfg!(any(
                all(target_os = "windows", target_arch = "x86_64"),
                all(target_os = "linux", target_arch = "x86_64")
            ))
        );
        let err = download_official_archive("https://example.com/tunnel-client.zip", None)
            .expect_err("non-official URL must be rejected");
        assert!(err.contains("non-official"));
    }

    #[test]
    fn scrub_redacts_secrets_and_credentials() {
        let cred = "my-super-secret-runtime-key";
        assert_eq!(
            scrub("Authorization: Bearer abc", cred),
            "[sensitive log line redacted]"
        );
        assert_eq!(
            scrub("using key my-super-secret-runtime-key now", cred),
            "[sensitive log line redacted]"
        );
        assert_eq!(
            scrub(
                "https://release-assets.githubusercontent.com/file?sig=signedvalue",
                cred
            ),
            "[sensitive log line redacted]"
        );
        assert_eq!(
            scrub(
                "https://release-assets.githubusercontent.com/file?jwt=eyJhbGciOi",
                cred
            ),
            "[sensitive log line redacted]"
        );
        assert_eq!(
            scrub("tunnel connected on port 8765", cred),
            "tunnel connected on port 8765"
        );
    }

    #[test]
    fn discover_and_find_executable_work_with_managed_dir_and_reject_wrong_name() {
        let root = temp_test_dir("discover");
        let config_path = root.join("tunnel.json");
        let install_dir = official_tunnel_install_dir(&config_path).expect("install dir");
        fs::create_dir_all(&install_dir).expect("create install dir");
        let managed_exe = install_dir.join(exe_name());
        fs::write(&managed_exe, b"unverified-exe").expect("write unverified managed exe");

        // Unverified managed directory must NOT be auto-discovered when PATH/standard dirs are empty
        if let Some(found) = discover_executable_with_managed(Some(&install_dir)) {
            assert_ne!(
                found.canonicalize().ok(),
                managed_exe.canonicalize().ok(),
                "unverified managed exe must not be auto-discovered"
            );
        }

        // Explicitly configured path inside managed dir is recognized as managed and fails verification
        let explicit =
            find_executable_with_managed(managed_exe.to_str().unwrap(), Some(&install_dir))
                .expect("explicit file exists");
        assert!(is_managed_official_path(&explicit, &config_path));
        assert!(!verified_official_tunnel(&explicit));

        let wrong_file = root.join("not-tunnel.exe");
        fs::write(&wrong_file, b"nope").expect("write wrong file");
        assert!(find_executable_with_managed(wrong_file.to_str().unwrap(), None).is_err());

        let valid_custom_dir = root.join("custom");
        fs::create_dir_all(&valid_custom_dir).expect("create custom dir");
        let valid_custom = valid_custom_dir.join(exe_name());
        fs::write(&valid_custom, b"custom-exe").expect("write valid custom exe");
        let found_custom = find_executable_with_managed(valid_custom.to_str().unwrap(), None)
            .expect("valid custom tunnel-client.exe accepted");
        assert_eq!(found_custom, valid_custom.canonicalize().expect("canon"));
        assert!(!is_managed_official_path(&found_custom, &config_path));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn previous_managed_version_dir_is_recognized_without_accepting_manual_files() {
        let root = temp_test_dir("prev-managed");
        let config_path = root.join("tunnel.json");
        let prev_dir = root.join("tunnel-client").join("v0.0.20");
        fs::create_dir_all(&prev_dir).expect("create previous managed dir");
        let prev_exe = prev_dir.join(exe_name());
        fs::write(&prev_exe, b"old-managed-exe").expect("write old managed exe");
        let canon_prev = prev_exe.canonicalize().expect("canon prev");

        assert!(is_managed_official_path(&canon_prev, &config_path));
        assert!(!verified_official_tunnel(&canon_prev));

        // Arbitrary manual file outside <app_config_dir>/tunnel-client/v*/ is NOT managed or official
        let manual_dir = root.join("custom");
        fs::create_dir_all(&manual_dir).expect("create manual dir");
        let manual_exe = manual_dir.join(exe_name());
        fs::write(&manual_exe, b"manual-exe").expect("write manual exe");
        let canon_manual = manual_exe.canonicalize().expect("canon manual");
        assert!(!is_managed_official_path(&canon_manual, &config_path));
        assert!(!verified_official_tunnel(&canon_manual));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn reinstall_skips_download_and_preserves_verified_files() {
        let root = temp_test_dir("reinstall-skip");
        let install_dir = root
            .join("tunnel-client")
            .join(format!("v{OFFICIAL_TUNNEL_VERSION}"));
        fs::create_dir_all(&install_dir).expect("create install dir");
        let exe_path = install_dir.join(exe_name());
        let cf_path = install_dir.join(cloudflared_name());
        let mf_path = install_dir.join("cloudflared-manifest.json");
        fs::write(&exe_path, b"tc").expect("write tc");
        fs::write(&cf_path, b"cf").expect("write cf");
        fs::write(&mf_path, b"mf").expect("write mf");

        let tc_hash = sha256_hex(b"tc");
        let cf_hash = sha256_hex(b"cf");
        let mf_hash = sha256_hex(b"mf");
        assert!(verified_official_bundle_with_hashes(
            &install_dir,
            &tc_hash,
            &cf_hash,
            &mf_hash
        ));

        // When bundle is already verified, stage_official_bundle_with_hashes must NOT invoke fetcher or overwrite files.
        let mut skipped_fetcher_called = false;
        let skip_res = stage_official_bundle_with_hashes(
            &install_dir,
            &exe_path,
            &tc_hash,
            &cf_hash,
            &mf_hash,
            &sha256_hex(b"unused"),
            None,
            |_url, _prog| {
                skipped_fetcher_called = true;
                Ok(b"should-not-fetch".to_vec())
            },
        )
        .expect("verified bundle should succeed without fetching");
        assert!(skip_res.is_none());
        assert!(!skipped_fetcher_called);

        // When bundle is unverified, a failing/bad download must not overwrite existing files
        let mut fetcher_called = false;
        let res =
            stage_official_bundle_with_fetcher(&install_dir, &exe_path, None, |_url, _prog| {
                fetcher_called = true;
                Ok(b"bad-zip".to_vec())
            });
        assert!(fetcher_called);
        assert!(res.is_err());
        assert_eq!(fs::read(&exe_path).expect("read tc"), b"tc");
        assert_eq!(fs::read(&cf_path).expect("read cf"), b"cf");
        assert_eq!(fs::read(&mf_path).expect("read mf"), b"mf");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn tunnel_does_not_invoke_global_process_kill() {
        let src = include_str!("tunnel.rs");
        assert!(
            !src.contains(concat!("task", "kill")),
            "tunnel.rs must only stop its owned child handle, never kill processes globally"
        );
    }

    #[test]
    fn validate_tunnel_id_accepts_standard_and_namespaced_and_rejects_invalid() {
        let std_id = "tunnel_0123456789abcdef0123456789abcdef";
        let ns_id = "tunnel_org1_0123456789abcdef0123456789abcdef";
        assert_eq!(validate_tunnel_id(std_id).as_deref(), Ok(std_id));
        assert_eq!(validate_tunnel_id(ns_id).as_deref(), Ok(ns_id));

        let too_long = format!("tunnel_{}", "a".repeat(60));
        for bad in [
            "",
            "tunnel_",
            "not_a_tunnel_0123456789abcdef01234567",
            "tunnel_0123456789abcdef",
            "tunnel_ORG1_0123456789abcdef0123456789abcdef",
            "tunnel_0123456789abcdef0123456789abcde ",
            " tunnel_0123456789abcdef0123456789abcdef",
            "tunnel_0123456789abcdef0123456789abcde\n",
            "tunnel_0123456789abcdef0123456789abcde\x00",
            "tunnel_0123456789abcdef0123456789abcd$f",
            too_long.as_str(),
        ] {
            assert!(
                validate_tunnel_id(bad).is_err(),
                "expected error for {bad:?}"
            );
        }
    }

    #[test]
    fn build_tunnel_init_command_passes_key_in_env_only_without_shell() {
        let exe = PathBuf::from(
            r"C:\Users\dev\AppData\Roaming\dev.mcpcode.liquid\tunnel-client\v0.0.21\tunnel-client.exe",
        );
        let secret = "sk-runtime-secret-value";
        let tid = "tunnel_0123456789abcdef0123456789abcdef";
        let cmd =
            build_tunnel_init_command(&exe, "mcp-code", tid, "http://127.0.0.1:8765/mcp", secret);

        let prog = cmd.get_program().to_string_lossy().to_string();
        assert!(!prog.to_ascii_lowercase().contains("cmd"));
        assert!(!prog.to_ascii_lowercase().contains("powershell"));
        assert!(!prog.to_ascii_lowercase().contains("pwsh"));

        let args: Vec<String> = cmd
            .get_args()
            .map(|a| a.to_string_lossy().to_string())
            .collect();
        assert_eq!(
            args,
            vec![
                "init",
                "--sample",
                "sample_mcp_remote_no_auth",
                "--profile",
                "mcp-code",
                "--tunnel-id",
                tid,
                "--mcp-server-url",
                "http://127.0.0.1:8765/mcp",
            ]
        );
        assert!(!args.iter().any(|a| a.contains(secret)));

        let envs: Vec<(String, Option<String>)> = cmd
            .get_envs()
            .map(|(k, v)| {
                (
                    k.to_string_lossy().to_string(),
                    v.map(|val| val.to_string_lossy().to_string()),
                )
            })
            .collect();
        assert!(
            envs.iter()
                .any(|(k, v)| k == "CONTROL_PLANE_API_KEY" && v.as_deref() == Some(secret))
        );
        assert!(
            envs.iter()
                .any(|(k, v)| k == "OPENAI_API_KEY" && v.is_none())
        );
    }

    #[test]
    fn init_profile_creates_missing_is_idempotent_and_rejects_conflicts_and_fake_success() {
        let root = temp_test_dir("init-profile");
        let cred_path = root.join("tunnel-credential.dpapi");
        let config_path = root.join("tunnel.json");
        let secret = "sk-test-runtime-key";
        let protected = dpapi::protect(secret.as_bytes()).expect("protect key");
        fs::write(&cred_path, protected).expect("write cred");

        let manager = TunnelManager {
            config: TunnelConfig::default(),
            child: None,
            logs: Arc::new(Mutex::new(VecDeque::new())),
            error: None,
            wants_running: false,
            install_progress: Arc::new(Mutex::new(TunnelInstallProgress::default())),
            config_path,
            credential_path: cred_path,
        };

        let official_exe = root.join("tunnel-client").join("v0.0.21").join(exe_name());
        let tid = "tunnel_0123456789abcdef0123456789abcdef";
        let other_tid = "tunnel_fedcba9876543210fedcba9876543210";

        // Unverified / manual binary must be rejected before running
        let unverified = manager.init_profile_with_ops(
            tid,
            &official_exe,
            false,
            |_, _| ProfileInspection::default(),
            |_, _, _, _, _| panic!("runner must not execute unverified binary"),
        );
        assert!(unverified.is_err());

        // Missing profile -> runner creates profile -> re-inspection passes
        let profile_yaml = Arc::new(Mutex::new(None::<String>));
        let py_create = profile_yaml.clone();
        let py_inspect = profile_yaml.clone();
        let created = manager.init_profile_with_ops(
            tid,
            &official_exe,
            true,
            move |name, port| {
                let guard = py_inspect.lock().unwrap();
                match guard.as_deref() {
                    Some(content) => inspect_profile_content(name, content, "yaml", port),
                    None => ProfileInspection::default(),
                }
            },
            move |_exe, _profile, run_tid, run_url, _cred| {
                let yaml = format!(
                    "config_version: 1\ncontrol_plane:\n  tunnel_id: {run_tid}\n  api_key: env:CONTROL_PLANE_API_KEY\nmcp:\n  server_urls:\n    - channel: main\n      url: {run_url}\n"
                );
                assert!(!yaml.contains(secret));
                *py_create.lock().unwrap() = Some(yaml);
                Ok(())
            },
        );
        assert!(created.is_ok());

        // Idempotent when same tunnel_id and URL already exist -> runner is NOT called
        let py_idem = profile_yaml.clone();
        let idempotent = manager.init_profile_with_ops(
            tid,
            &official_exe,
            true,
            move |name, port| {
                let guard = py_idem.lock().unwrap();
                inspect_profile_content(name, guard.as_deref().unwrap(), "yaml", port)
            },
            |_, _, _, _, _| panic!("idempotent call must not spawn process"),
        );
        assert!(idempotent.is_ok());

        // Conflict on different tunnel_id -> does NOT overwrite existing profile
        let py_conflict_id = profile_yaml.clone();
        let before_yaml = profile_yaml.lock().unwrap().clone();
        let conflict_tid = manager.init_profile_with_ops(
            other_tid,
            &official_exe,
            true,
            move |name, port| {
                let guard = py_conflict_id.lock().unwrap();
                inspect_profile_content(name, guard.as_deref().unwrap(), "yaml", port)
            },
            |_, _, _, _, _| panic!("conflict must not spawn process"),
        );
        assert!(conflict_tid.is_err());
        assert_eq!(*profile_yaml.lock().unwrap(), before_yaml);

        // Conflict on different port/URL -> does NOT overwrite existing profile
        let wrong_port_yaml = format!(
            "config_version: 1\ncontrol_plane:\n  tunnel_id: {tid}\nmcp:\n  server_urls:\n    - channel: main\n      url: http://127.0.0.1:9999/mcp\n"
        );
        let conflict_port = manager.init_profile_with_ops(
            tid,
            &official_exe,
            true,
            move |name, port| inspect_profile_content(name, &wrong_port_yaml, "yaml", port),
            |_, _, _, _, _| panic!("port conflict must not spawn process"),
        );
        assert!(conflict_port.is_err());

        // Exit 0 without creating a valid profile must return error
        let fake_ok = manager.init_profile_with_ops(
            tid,
            &official_exe,
            true,
            |_, _| ProfileInspection::default(),
            |_, _, _, _, _| Ok(()),
        );
        assert!(fake_ok.is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn run_command_with_timeout_kills_only_own_child_and_scrubs_output() {
        let secret = "sk-super-secret-value";
        // Bounded + scrubbed output on non-zero exit
        let fail_cmd = if cfg!(windows) {
            let mut c = Command::new("cmd");
            c.args(["/C", &format!("echo error token {secret} && exit /b 2")]);
            c
        } else {
            let mut c = Command::new("sh");
            c.args(["-c", &format!("echo error token {secret}; exit 2")]);
            c
        };
        let err = run_command_with_timeout(fail_cmd, secret, std::time::Duration::from_secs(5))
            .expect_err("non-zero command should fail");
        assert!(!err.contains(secret), "secret leaked in error: {err}");
        assert!(err.contains("[sensitive log line redacted]"));

        // Timeout kills own child
        let slow_cmd = if cfg!(windows) {
            let mut c = Command::new("ping");
            c.args(["-n", "10", "127.0.0.1"]);
            c
        } else {
            let mut c = Command::new("sleep");
            c.arg("10");
            c
        };
        let timeout_err =
            run_command_with_timeout(slow_cmd, secret, std::time::Duration::from_millis(100))
                .expect_err("slow command should time out");
        assert!(timeout_err.contains("timed out"));
    }

    #[test]
    fn inspect_profile_content_strictly_validates_local_mcp_url() {
        for valid_url in ["http://127.0.0.1:8765/mcp", "http://localhost:8765/mcp"] {
            let yaml =
                format!("mcp:\n  server_urls:\n    - channel: main\n      url: \"{valid_url}\"\n");
            let info = inspect_profile_content("mcp-code", &yaml, "yaml", 8765);
            assert_eq!(
                info.url_matches_mcp,
                Some(true),
                "expected valid for {valid_url}"
            );
        }

        for bad_url in [
            "http://evil-localhost.com:8765/mcp",
            "http://127.0.0.1.evil.example:8765/mcp",
            "http://127.0.0.1:8765/other",
            "https://127.0.0.1:8765/mcp",
            "http://127.0.0.1:8765/mcp?token=1",
            "http://127.0.0.1:8765/mcp#frag",
            "http://user:pass@127.0.0.1:8765/mcp",
        ] {
            let yaml =
                format!("mcp:\n  server_urls:\n    - channel: main\n      url: \"{bad_url}\"\n");
            let info = inspect_profile_content("mcp-code", &yaml, "yaml", 8765);
            assert_eq!(
                info.url_matches_mcp,
                Some(false),
                "expected rejection for {bad_url}"
            );
        }
    }

    #[test]
    fn resolve_profile_dir_follows_official_precedence_and_uses_single_dir() {
        let env_from = |pairs: &[(&str, &str)]| {
            let map: std::collections::HashMap<String, String> = pairs
                .iter()
                .map(|(k, v)| ((*k).to_string(), (*v).to_string()))
                .collect();
            move |key: &str| map.get(key).cloned()
        };

        // 1. TUNNEL_CLIENT_PROFILE_DIR wins over all others
        let d1 = resolve_profile_dir_from_env(env_from(&[
            ("TUNNEL_CLIENT_PROFILE_DIR", r"C:\custom\profiles"),
            ("XDG_CONFIG_HOME", r"C:\xdg"),
            ("HOME", r"C:\home"),
            ("APPDATA", r"C:\appdata"),
        ]));
        assert_eq!(d1, Some(PathBuf::from(r"C:\custom\profiles")));

        // 2. XDG_CONFIG_HOME/tunnel-client wins when TUNNEL_CLIENT_PROFILE_DIR is unset/empty
        let d2 = resolve_profile_dir_from_env(env_from(&[
            ("TUNNEL_CLIENT_PROFILE_DIR", "  "),
            ("XDG_CONFIG_HOME", r"C:\xdg"),
            ("HOME", r"C:\home"),
            ("APPDATA", r"C:\appdata"),
        ]));
        assert_eq!(d2, Some(PathBuf::from(r"C:\xdg").join("tunnel-client")));

        // 3. HOME/.config/tunnel-client wins when XDG_CONFIG_HOME is unset
        let d3 = resolve_profile_dir_from_env(env_from(&[
            ("HOME", r"C:\home"),
            ("APPDATA", r"C:\appdata"),
        ]));
        assert_eq!(
            d3,
            Some(
                PathBuf::from(r"C:\home")
                    .join(".config")
                    .join("tunnel-client")
            )
        );

        // 4. %APPDATA%\tunnel-client on Windows when only APPDATA is set
        let d4 = resolve_profile_dir_from_env(env_from(&[("APPDATA", r"C:\appdata")]));
        if cfg!(windows) {
            assert_eq!(d4, Some(PathBuf::from(r"C:\appdata").join("tunnel-client")));
        }

        // Single-directory inspection does NOT fall back to another directory
        let root = temp_test_dir("single-dir-profile");
        let chosen_dir = root.join("chosen");
        let fallback_dir = root.join("fallback");
        fs::create_dir_all(&chosen_dir).unwrap();
        fs::create_dir_all(&fallback_dir).unwrap();
        fs::write(
            fallback_dir.join("mcp-code.yaml"),
            "mcp:\n  server_urls:\n    - channel: main\n      url: http://127.0.0.1:8765/mcp\n",
        )
        .unwrap();
        let res = inspect_profile_in_dir("mcp-code", &chosen_dir, 8765);
        assert!(!res.found);
        let _ = fs::remove_dir_all(&root);
    }
}
