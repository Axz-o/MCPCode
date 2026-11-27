use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::Manager;
use tauri_plugin_updater::UpdaterExt;
mod tunnel;
use tunnel::{TunnelConfig, TunnelDiagnoseResult, TunnelManager, TunnelState, TunnelStatus};

struct BridgeProcess {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    next_id: u64,
}

#[derive(Default)]
struct BridgeState(Arc<Mutex<Option<BridgeProcess>>>);

impl BridgeProcess {
    fn start(app: &tauri::AppHandle) -> Result<Self, String> {
        let mut command = if cfg!(debug_assertions) {
            let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
            let python = root.join(if cfg!(windows) {
                ".venv/Scripts/python.exe"
            } else {
                ".venv/bin/python"
            });
            if !python.is_file() {
                return Err(format!(
                    "Development Python environment is missing: {}",
                    python.display()
                ));
            }
            let mut command = Command::new(python);
            command
                .arg("-m")
                .arg("mcp_code.ui_bridge")
                .current_dir(root);
            command
        } else {
            let sidecar =
                app.path()
                    .resource_dir()
                    .map_err(|e| e.to_string())?
                    .join(if cfg!(windows) {
                        "mcp-code-sidecar.exe"
                    } else {
                        "mcp-code-sidecar"
                    });
            if !sidecar.is_file() {
                return Err(format!("Bundled backend is missing: {}", sidecar.display()));
            }
            Command::new(sidecar)
        };
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // The packaged Python sidecar is a console executable. Keep its console hidden
            // while retaining the same private stdin/stdout bridge and permissions.
            command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("Backend startup failed: {e}"))?;
        let input = child.stdin.take().ok_or("Backend stdin unavailable")?;
        let output = BufReader::new(child.stdout.take().ok_or("Backend stdout unavailable")?);
        Ok(Self {
            child,
            input,
            output,
            next_id: 1,
        })
    }

    fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        let request = json!({ "id": id, "method": method, "params": params });
        serde_json::to_writer(&mut self.input, &request).map_err(|e| e.to_string())?;
        self.input.write_all(b"\n").map_err(|e| e.to_string())?;
        self.input.flush().map_err(|e| e.to_string())?;
        let mut line = String::new();
        if self
            .output
            .read_line(&mut line)
            .map_err(|e| e.to_string())?
            == 0
        {
            return Err("Backend closed the IPC channel".into());
        }
        let response: Value =
            serde_json::from_str(&line).map_err(|e| format!("Invalid backend response: {e}"))?;
        if response["id"] != id {
            return Err("Backend response ID mismatch".into());
        }
        if response["ok"] == true {
            Ok(response["result"].clone())
        } else {
            Err(response["error"]
                .as_str()
                .unwrap_or("Backend request failed")
                .to_string())
        }
    }
}

#[tauri::command]
async fn backend_call(
    app: tauri::AppHandle,
    state: tauri::State<'_, BridgeState>,
    method: String,
    params: Value,
) -> Result<Value, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut guard = shared
            .lock()
            .map_err(|_| "Backend lock poisoned".to_string())?;
        if guard.is_none() {
            *guard = Some(BridgeProcess::start(&app)?);
        }
        let result = guard
            .as_mut()
            .ok_or("Backend unavailable")?
            .call(&method, params);
        if result.is_err()
            && guard
                .as_mut()
                .is_some_and(|process| process.child.try_wait().ok().flatten().is_some())
        {
            *guard = None;
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_status(state: tauri::State<'_, TunnelState>) -> Result<TunnelStatus, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())
            .map(|mut manager| manager.status())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_save(
    state: tauri::State<'_, TunnelState>,
    config: TunnelConfig,
) -> Result<TunnelStatus, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut manager = shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())?;
        manager.save(config)?;
        Ok(manager.status())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_install_official(
    state: tauri::State<'_, TunnelState>,
) -> Result<TunnelStatus, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || TunnelManager::install_official_shared(shared))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_init_profile(
    state: tauri::State<'_, TunnelState>,
    tunnel_id: String,
) -> Result<TunnelStatus, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())?
            .init_profile(tunnel_id)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_start(state: tauri::State<'_, TunnelState>) -> Result<TunnelStatus, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())?
            .start()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_stop(state: tauri::State<'_, TunnelState>) -> Result<TunnelStatus, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())?
            .stop()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_diagnose(
    state: tauri::State<'_, TunnelState>,
) -> Result<TunnelDiagnoseResult, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())?
            .diagnose()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_set_key(
    state: tauri::State<'_, TunnelState>,
    key: String,
) -> Result<TunnelStatus, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())?
            .set_credential(key)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn tunnel_clear_key(state: tauri::State<'_, TunnelState>) -> Result<TunnelStatus, String> {
    let shared = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        shared
            .lock()
            .map_err(|_| "Tunnel lock poisoned".to_string())?
            .clear_credential()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") {
        return Err("Only HTTPS external links are allowed".to_string());
    }
    let allowed_hosts = [
        "chatgpt.com",
        "github.com",
        "axz-o.github.io",
        "ax-labs.github.io",
        "platform.openai.com",
        "developers.openai.com",
    ];
    let after_scheme = &trimmed["https://".len()..];
    let host = after_scheme.split('/').next().unwrap_or("");
    if !allowed_hosts.iter().any(|allowed| host == *allowed) {
        return Err(format!("Host not allowed: {host}"));
    }
    if tauri_plugin_opener::open_url(trimmed, None::<&str>).is_ok() {
        return Ok(());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let mut cmd = Command::new("rundll32.exe");
        cmd.args(["url.dll,FileProtocolHandler", trimmed]);
        cmd.creation_flags(0x0800_0000);
        cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Failed to open external URL".to_string())
    }
}

struct PreparedUpdate {
    update: tauri_plugin_updater::Update,
    bytes: Vec<u8>,
}

#[derive(Default)]
struct UpdaterState {
    in_flight: Arc<AtomicBool>,
    prepared: Arc<Mutex<Option<PreparedUpdate>>>,
}

fn stop_active_services(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<TunnelState>() {
        if let Ok(mut manager) = state.0.lock() {
            let _ = manager.stop();
        }
    }
    if let Some(state) = app.try_state::<BridgeState>() {
        if let Ok(mut guard) = state.0.lock() {
            if let Some(mut process) = guard.take() {
                let _ = process.call("close", json!({}));
                let _ = process.child.kill();
                let _ = process.child.wait();
            }
        }
    }
}

#[tauri::command]
async fn smart_updater_prepare(
    app: tauri::AppHandle,
    state: tauri::State<'_, UpdaterState>,
) -> Result<Value, String> {
    if let Ok(guard) = state.prepared.lock() {
        if let Some(existing) = guard.as_ref() {
            return Ok(json!({
                "available": true,
                "ready": true,
                "version": existing.update.version,
                "current_version": existing.update.current_version,
            }));
        }
    }
    if state
        .in_flight
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Ok(json!({ "available": false, "ready": false, "in_flight": true }));
    }

    let in_flight = state.in_flight.clone();
    let prepared_lock = state.prepared.clone();

    let result = async {
        let mut builder = app.updater_builder();
        if let Ok(override_url) = std::env::var("MCP_CODE_UPDATER_ENDPOINT") {
            let trimmed = override_url.trim();
            if !trimmed.is_empty() {
                let url = tauri::Url::parse(trimmed).map_err(|e| e.to_string())?;
                builder = builder.endpoints(vec![url]).map_err(|e| e.to_string())?;
            }
        }
        let updater = builder.build().map_err(|e| e.to_string())?;
        let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
            return Ok(json!({ "available": false, "ready": false }));
        };
        let version = update.version.clone();
        let current_version = update.current_version.clone();
        let bytes = update
            .download(|_, _| {}, || {})
            .await
            .map_err(|e| e.to_string())?;
        if let Ok(mut guard) = prepared_lock.lock() {
            *guard = Some(PreparedUpdate { update, bytes });
        }
        Ok(json!({
            "available": true,
            "ready": true,
            "version": version,
            "current_version": current_version,
        }))
    }
    .await;

    in_flight.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
async fn smart_updater_install(
    app: tauri::AppHandle,
    state: tauri::State<'_, UpdaterState>,
) -> Result<(), String> {
    let prepared = {
        let mut guard = state.prepared.lock().map_err(|_| "Updater state lock failed".to_string())?;
        guard.take()
    };
    let Some(item) = prepared else {
        return Err("No verified update is ready to install".into());
    };
    stop_active_services(&app);
    item.update.install(item.bytes).map_err(|e| e.to_string())?;
    app.restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(BridgeState::default())
        .manage(UpdaterState::default())
        .invoke_handler(tauri::generate_handler![
            backend_call,
            tunnel_status,
            tunnel_save,
            tunnel_install_official,
            tunnel_init_profile,
            tunnel_start,
            tunnel_stop,
            tunnel_diagnose,
            tunnel_set_key,
            tunnel_clear_key,
            open_external_url,
            smart_updater_prepare,
            smart_updater_install
        ])
        .setup(|app| {
            let manager = TunnelManager::load(app.handle()).map_err(std::io::Error::other)?;
            let config = manager.config.clone();
            app.manage(TunnelState(Arc::new(Mutex::new(manager))));
            let bridge = app.state::<BridgeState>().0.clone();
            let tunnel = app.state::<TunnelState>().0.clone();
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                if config.auto_start_mcp {
                    if let Ok(mut guard) = bridge.lock() {
                        let result = BridgeProcess::start(&handle).and_then(|mut process| {
                            let response =
                                process.call("start_mcp", json!({ "port": config.mcp_port }))?;
                            *guard = Some(process);
                            Ok(response)
                        });
                        if let Err(error) = result {
                            eprintln!("MCP auto-start failed: {error}");
                        }
                    }
                }
                if config.auto_start_tunnel {
                    if let Ok(mut manager) = tunnel.lock() {
                        if let Err(error) = manager.start() {
                            manager.error = Some(error);
                        }
                    }
                }
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(5));
                    let Ok(mut manager) = tunnel.lock() else {
                        break;
                    };
                    let status = manager.status();
                    if manager.wants_running && manager.config.reconnect && status.state == "error"
                    {
                        if let Err(error) = manager.start() {
                            manager.error = Some(error);
                        }
                    }
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app.try_state::<TunnelState>() {
                    if let Ok(mut manager) = state.0.lock() {
                        let _ = manager.stop();
                    }
                }
                if let Some(state) = app.try_state::<BridgeState>() {
                    if let Ok(mut guard) = state.0.lock() {
                        if let Some(mut process) = guard.take() {
                            let _ = process.child.kill();
                            let _ = process.child.wait();
                        }
                    }
                }
            }
        });
}
