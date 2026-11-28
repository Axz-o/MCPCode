"""Private JSON-line desktop bridge. Never bind a management HTTP port."""
from __future__ import annotations

import asyncio
import difflib
import hashlib
import json
import os
import re
import shutil
import socket
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

import uvicorn

from . import __version__
from .server import create_server, local_token
from .service import Service
from .chat import ChatRuntime
from .tasks import TaskRunner, detect
from .zero_friction import DEFAULT_GATEWAY_URL, DesktopRelayAgent, resolve_gateway_url
from .zero_friction.desktop_agent import SecretStore

MAX_REQUEST = 2_500_000
MAX_INSTALLER_BYTES = 250 * 1024 * 1024
MAX_CHECKSUM_BYTES = 4096
RELEASES_API_URL = "https://api.github.com/repos/Axz-o/MCPCode/releases?per_page=10"
RELEASES_PAGE_URL = "https://github.com/Axz-o/MCPCode/releases"
ALLOWED_DOWNLOAD_PREFIXES = (
    "https://github.com/Axz-o/MCPCode/releases/download/",
)


def _parse_semver(tag: str) -> tuple[int, int, int, int, tuple[tuple[int, int | str], ...]]:
    cleaned = tag.strip().lstrip("vV").split("+", 1)[0]
    match = re.match(r"^(\d+)\.(\d+)\.(\d+)(?:-(.+)|([a-zA-Z]+\d+))?$", cleaned)
    if not match:
        return (0, 0, 0, 0, ())
    major, minor, patch = int(match.group(1)), int(match.group(2)), int(match.group(3))
    pre_raw = match.group(4) or match.group(5)
    if not pre_raw:
        return (major, minor, patch, 1, ())
    parts: list[tuple[int, int | str]] = []
    for token in re.split(r"[.-]|(?<=[a-zA-Z])(?=\d)", pre_raw):
        if not token:
            continue
        if token.isdigit():
            parts.append((0, int(token)))
        else:
            parts.append((1, token.lower()))
    return (major, minor, patch, 0, tuple(parts))


def _pick_installer_asset(assets: list[dict[str, Any]]) -> str | None:
    for ext_pattern in (r"setup.*\.exe$", r"\.exe$", r"\.msi$"):
        for asset in assets:
            name = str(asset.get("name") or "")
            url = str(asset.get("browser_download_url") or "")
            if url and re.search(ext_pattern, name, re.IGNORECASE):
                return url
    return None


def _parse_sha256_manifest(raw_text: str, expected_filename: str) -> str:
    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    if len(lines) != 1:
        raise ValueError("Invalid update checksum file format")
    parts = lines[0].split(None, 1)
    if len(parts) != 2:
        raise ValueError("Checksum file must include SHA-256 and installer filename")
    digest_hex, listed_name = parts[0], parts[1].lstrip("*").strip()
    if not re.fullmatch(r"[0-9a-fA-F]{64}", digest_hex):
        raise ValueError("Invalid SHA-256 checksum format")
    if listed_name != expected_filename:
        raise ValueError("Checksum filename does not match installer")
    return digest_hex.lower()


def _validate_update_url(download_url: str) -> tuple[str, str]:
    clean_url = str(download_url or "").strip()
    parsed = urllib.parse.urlparse(clean_url)
    if (
        parsed.scheme != "https"
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
        or not clean_url.startswith(ALLOWED_DOWNLOAD_PREFIXES)
    ):
        raise ValueError("Unsupported update download URL")
    filename = Path(parsed.path).name
    if not filename or ".." in parsed.path.split("/") or not (filename.endswith("-setup.exe") or filename.endswith(".msi")):
        raise ValueError("Update URL must point to a Windows installer")
    return clean_url, filename


class DesktopBridge:
    def __init__(self, service: Service | None = None):
        self.service = service or Service()
        self.tasks = TaskRunner(self.service)
        self.chat = ChatRuntime(self.service.store)
        self.server: uvicorn.Server | None = None
        self.server_thread: threading.Thread | None = None
        self.port: int | None = None
        self.guard = None
        self.server_error: str | None = None
        self._zf_lock = threading.Lock()
        self._zf_loop: asyncio.AbstractEventLoop | None = None
        self._zf_thread: threading.Thread | None = None
        self._zf_agent: DesktopRelayAgent | None = None
        self._zf_project_id: int | None = None
        self._zf_pairing_code: str | None = None
        self._zf_pairing_expires_at: float | None = None
        self._zf_error: str | None = None
        self._zf_resume_attempted: bool = False

    def status(self) -> dict[str, Any]:
        running = bool(self.server and self.server_thread and self.server_thread.is_alive() and self.server.started)
        state = "running" if running else ("error" if self.server and not self.server.should_exit else "stopped")
        return {"state": state, "port": self.port if running else None,
                "endpoint": f"http://127.0.0.1:{self.port}/mcp" if running else None,
                "client_seen": bool(running and self.guard and self.guard.last_seen),
                "error": self.server_error if state == "error" else None}

    def start_mcp(self, port: int = 8765) -> dict[str, Any]:
        if not 1024 <= port <= 65535:
            raise ValueError("Port must be between 1024 and 65535")
        if self.server_thread and self.server_thread.is_alive():
            if self.port != port:
                raise ValueError("Stop the current MCP server before changing ports")
            return self.status()
        with socket.socket() as check:
            try:
                check.bind(("127.0.0.1", port))
            except OSError as exc:
                raise RuntimeError(f"Local port {port} is unavailable") from exc
        _, app, _ = create_server(self.service, port=port)
        self.guard = app
        self.server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port,
                                                    log_level="warning", access_log=False,
                                                    use_colors=False))
        self.server_thread = threading.Thread(target=self.server.run, name="mcp-http", daemon=True)
        self.server_thread.start()
        self.port = port
        self.server_error = "MCP server stopped unexpectedly"
        for _ in range(40):
            if self.server.started:
                return self.status()
            if not self.server_thread.is_alive():
                raise RuntimeError("MCP server failed during startup")
            time.sleep(0.05)
        return {"state": "starting", "port": port, "endpoint": f"http://127.0.0.1:{port}/mcp", "error": None}

    def stop_mcp(self) -> dict[str, Any]:
        if self.server:
            self.server.should_exit = True
        if self.server_thread:
            self.server_thread.join(timeout=5)
            if self.server_thread.is_alive():
                raise RuntimeError("MCP server did not stop within five seconds")
        self.server = None
        self.server_thread = None
        self.guard = None
        self.port = None
        self.server_error = None
        return self.status()

    @staticmethod
    def _change_line_stats(row: dict[str, Any]) -> tuple[int, int]:
        kind = row.get("kind")
        if kind in {"mkdir", "rename", "rollback"}:
            return 0, 0
        before_raw = row.get("before") or b""
        before_lines = before_raw.decode("utf-8", errors="replace").splitlines()
        after_lines = [] if kind == "delete" else (row.get("after_text") or "").splitlines()
        matcher = difflib.SequenceMatcher(a=before_lines, b=after_lines, autojunk=False)
        added = 0
        removed = 0
        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag == "replace":
                removed += i2 - i1
                added += j2 - j1
            elif tag == "delete":
                removed += i2 - i1
            elif tag == "insert":
                added += j2 - j1
        return added, removed

    def snapshot(self) -> dict[str, Any]:
        store = self.service.store
        projects = store.list_projects()
        changes = []
        for row in store.changes(limit=100):
            added, removed = self._change_line_stats(row)
            item = {k: row[k] for k in ("id", "project_id", "kind", "path", "destination", "status", "command_id", "created_at", "decided_at")}
            item["added_lines"] = added
            item["removed_lines"] = removed
            changes.append(item)
        tasks = store.tasks(limit=100)
        return {"version": __version__, "server": self.status(), "projects": projects,
                "changes": changes, "tasks": tasks, "events": store.events(limit=40),
                "summary": store.workspace_summary()}

    def dispatch(self, method: str, params: dict[str, Any] | None = None) -> Any:
        p = params or {}
        if not isinstance(p, dict):
            raise ValueError("Parameters must be an object")
        service, store = self.service, self.service.store
        methods = {
            "snapshot": lambda: self.snapshot(),
            "server_status": lambda: self.status(),
            "start_mcp": lambda port=8765: self.start_mcp(port),
            "stop_mcp": lambda: self.stop_mcp(),
            "add_project": lambda root, name=None: service.add_project(root, name),
            "remove_project": lambda project_id: service.remove_project(project_id),
            "set_active": lambda project_id: store.set_active(project_id),
            "rename_project": lambda project_id, name: store.rename_project(project_id, name),
            "chat_status": self.chat.status,
            "chat_set_key": self.chat.set_key,
            "chat_verify_key": self.chat.verify_key,
            "chat_clear_key": self.chat.clear_key,
            "chat_set_selection": self.chat.set_selection,
            "chat_history": self.chat.history,
            "chat_send": self.chat.send,
            "mico_bridge_status": self._mico_bridge_status,
            "mico_create_pairing": store.create_mico_pairing,
            "mico_revoke_pairing": store.revoke_mico_pairing,
            "mico_enqueue_command": store.enqueue_mico_command,
            "set_permissions": self._set_permissions,
            "set_interpreter": self._set_interpreter,
            "list_files": service.list_files,
            "read_file": service.read_file,
            "search_files": service.search_files,
            "search_code": service.search_code,
            "structure": service.structure,
            "detect_project_type": lambda project_id: {"types": detect(Path(service._project(project_id)["root"]))},
            "list_available_tasks": lambda project_id: {"tasks": self.tasks.list_tasks(project_id)},
            "get_change_diff": self._change_diff,
            "approve_change": service.approve,
            "reject_change": service.reject,
            "rollback_change": service.rollback,
            "request_task": self.tasks.request,
            "approve_task": self.tasks.approve,
            "reject_task": self.tasks.reject,
            "cancel_task": self.tasks.cancel,
            "get_task": store.task,
            "git_status": service.git,
            "check_app_update": self.check_app_update,
            "launch_app_update": self.launch_app_update,
            "zf_status": self.zf_status,
            "zf_connect": self.zf_connect,
            "zf_new_pairing_code": self.zf_new_pairing_code,
            "zf_disconnect": self.zf_disconnect,
        }
        action = methods.get(method)
        if action is None:
            raise ValueError("Unsupported desktop method")
        return action(**p)

    def _mico_bridge_status(self, project_id: int) -> dict[str, Any]:
        return {
            "pairing": self.service.store.active_pairing_for_project(project_id),
            "commands": self.service.store.list_mico_commands(project_id),
        }

    def _set_permissions(self, project_id: int, permissions: dict[str, bool]) -> None:
        self.service.store.project(project_id)
        if not permissions or set(permissions) - {"can_read", "can_edit", "can_delete", "can_build"}:
            raise ValueError("Invalid permission update")
        self.service.store.permissions(project_id, **permissions)

    def _change_diff(self, change_id: int) -> dict[str, Any]:
        row = self.service.store.change(change_id)
        self.service._project(row["project_id"])
        return {"change_id": change_id, "status": row["status"], "diff": self.service.diff(change_id)}

    def _set_interpreter(self, project_id: int, path: str | None) -> None:
        self.service.store.project(project_id)
        if path:
            from .tasks import _safe_interpreter
            target = Path(path)
            if not target.is_absolute() or not _safe_interpreter(target):
                raise ValueError("Choose an existing Python executable")
        self.service.store.set_interpreter(project_id, str(Path(path).resolve()) if path else None)

    def check_app_update(self) -> dict[str, Any]:
        req = urllib.request.Request(
            RELEASES_API_URL,
            headers={
                "Accept": "application/vnd.github+json",
                "User-Agent": f"MCPCode/{__version__}",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=4) as resp:
                releases = json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, ValueError, OSError) as exc:
            return {
                "checked": False,
                "update_available": False,
                "current_version": __version__,
                "latest_version": None,
                "download_url": None,
                "release_url": RELEASES_PAGE_URL,
                "prerelease": False,
                "error": str(exc)[:200],
            }

        if not isinstance(releases, list):
            releases = []

        candidates = [r for r in releases if isinstance(r, dict) and not r.get("draft")]
        if not candidates:
            return {
                "checked": True,
                "update_available": False,
                "current_version": __version__,
                "latest_version": None,
                "download_url": None,
                "release_url": RELEASES_PAGE_URL,
                "prerelease": False,
                "error": None,
            }

        best = max(candidates, key=lambda r: _parse_semver(str(r.get("tag_name") or "")))
        latest_tag = str(best.get("tag_name") or "")
        current_tuple = _parse_semver(__version__)
        latest_tuple = _parse_semver(latest_tag)
        update_available = latest_tuple > current_tuple
        major_update = update_available and (latest_tuple[:2] > current_tuple[:2])
        assets = best.get("assets") if isinstance(best.get("assets"), list) else []
        release_url = str(best.get("html_url") or RELEASES_PAGE_URL)
        download_url = _pick_installer_asset(assets) or release_url

        return {
            "checked": True,
            "update_available": update_available,
            "major_update": major_update,
            "current_version": __version__,
            "latest_version": latest_tag or None,
            "download_url": download_url,
            "release_url": release_url,
            "prerelease": bool(best.get("prerelease")),
            "error": None,
        }

    def launch_app_update(self, download_url: str) -> dict[str, Any]:
        clean_url, filename = _validate_update_url(download_url)
        checksum_url = f"{clean_url}.sha256"
        checksum_req = urllib.request.Request(
            checksum_url,
            headers={"User-Agent": f"MCPCode/{__version__}"},
        )
        try:
            with urllib.request.urlopen(checksum_req, timeout=20) as resp:
                checksum_raw = resp.read(MAX_CHECKSUM_BYTES + 1)
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise ValueError(f"Could not fetch installer checksum (.sha256): {exc}") from exc
        if len(checksum_raw) > MAX_CHECKSUM_BYTES:
            raise ValueError("Installer checksum file is too large")
        expected_sha256 = _parse_sha256_manifest(checksum_raw.decode("utf-8", errors="strict"), filename)

        safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", filename)
        private_dir = Path(tempfile.mkdtemp(prefix="mcpcode-update-"))
        part_path = private_dir / f"{safe_name}.part"
        dest = private_dir / safe_name
        req = urllib.request.Request(
            clean_url,
            headers={"User-Agent": f"MCPCode/{__version__}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                content_length = None
                headers = getattr(resp, "headers", None)
                if headers is not None and hasattr(headers, "get"):
                    content_length = headers.get("Content-Length")
                if content_length is not None:
                    try:
                        if int(content_length) > MAX_INSTALLER_BYTES:
                            raise ValueError("Installer exceeds maximum allowed size (250 MiB)")
                    except ValueError as exc:
                        if "250 MiB" in str(exc):
                            raise
                hasher = hashlib.sha256()
                total_read = 0
                with part_path.open("wb") as handle:
                    while True:
                        chunk = resp.read(64 * 1024)
                        if not chunk:
                            break
                        total_read += len(chunk)
                        if total_read > MAX_INSTALLER_BYTES:
                            raise ValueError("Installer exceeds maximum allowed size (250 MiB)")
                        hasher.update(chunk)
                        handle.write(chunk)
            if total_read == 0:
                raise ValueError("Downloaded installer is empty")
            if hasher.hexdigest().lower() != expected_sha256:
                raise ValueError("Installer SHA-256 verification failed")
            os.replace(part_path, dest)
        except Exception:
            shutil.rmtree(private_dir, ignore_errors=True)
            raise

        if os.name == "nt":
            os.startfile(str(dest))  # type: ignore[attr-defined]
        return {"launched": True, "path": str(dest), "sha256": expected_sha256}

    def _zf_secret_store(self) -> SecretStore:
        return SecretStore(Path(self.service.store.path).with_name("zf_secrets.dpapi"))

    def _clear_zf_persisted_session(self, store: SecretStore | None = None) -> None:
        sec = store or self._zf_secret_store()
        for key in ("zf_auto_reconnect", "zf_bound_project_id", "zf_allow_staged_writes"):
            sec.delete(key)

    def _ensure_zf_local_mcp_endpoint(self) -> str:
        mcp_stat = self.status()
        if mcp_stat["state"] != "running":
            preferred_port = self.port or 8765
            try:
                mcp_stat = self.start_mcp(preferred_port)
            except RuntimeError as exc:
                # Zero Friction only needs a private loopback endpoint. A stale MCP Code
                # process or another local tool must not block the connection flow.
                if "is unavailable" not in str(exc):
                    raise
                with socket.socket() as fallback:
                    fallback.bind(("127.0.0.1", 0))
                    fallback_port = int(fallback.getsockname()[1])
                mcp_stat = self.start_mcp(fallback_port)
        return str(mcp_stat.get("endpoint") or f"http://127.0.0.1:{self.port or 8765}/mcp")

    def _zf_maybe_resume(self) -> None:
        with self._zf_lock:
            if self._zf_agent is not None or self._zf_resume_attempted:
                return
            self._zf_resume_attempted = True

        sec = self._zf_secret_store()
        if sec.get("zf_auto_reconnect") != "1" or not sec.get("zf_relay_ticket"):
            return
        raw_pid = sec.get("zf_bound_project_id")
        if not raw_pid or not raw_pid.isdigit():
            self._clear_zf_persisted_session(sec)
            return
        project_id = int(raw_pid)
        try:
            self.service.store.project(project_id)
        except Exception:
            self._clear_zf_persisted_session(sec)
            return

        allow_staged = sec.get("zf_allow_staged_writes") == "1"
        try:
            endpoint = self._ensure_zf_local_mcp_endpoint()
            loop = self._ensure_zf_loop()
            agent = DesktopRelayAgent(
                gateway_url=resolve_gateway_url(DEFAULT_GATEWAY_URL),
                secret_store_path=Path(self.service.store.path).with_name("zf_secrets.dpapi"),
                bound_project_id=project_id,
                local_mcp_url=endpoint,
                local_mcp_token=local_token(),
                device_label="MCP Code Desktop",
                protocol_mode="workers",
                use_websocket=True,
                allow_staged_writes=allow_staged,
            )
            asyncio.run_coroutine_threadsafe(agent.start(allow_transient_reconnect=True), loop).result(timeout=15.0)
            with self._zf_lock:
                self._zf_agent = agent
                self._zf_project_id = project_id
                self._zf_error = None
        except Exception as exc:
            if "revoked" in str(exc).lower():
                self._clear_zf_persisted_session(sec)
            with self._zf_lock:
                self._zf_agent = None
                self._zf_project_id = project_id
                self._zf_error = str(exc)[:300]

    def zf_status(self) -> dict[str, Any]:
        self._zf_maybe_resume()
        with self._zf_lock:
            agent = self._zf_agent
            if agent is not None and agent.connection_state == "disconnected" and not agent.secret_store.get("zf_relay_ticket"):
                # Device was revoked on the Gateway; clear persisted auto-reconnect and keep disconnected.
                self._zf_agent = None
                self._clear_zf_persisted_session(agent.secret_store)
                agent = None
            project_id = self._zf_project_id
            pairing_code = self._zf_pairing_code
            expires_at = self._zf_pairing_expires_at
            error = self._zf_error

        project = None
        if project_id is not None:
            try:
                project = self.service.store.project(project_id)
            except Exception:
                project = None

        now = time.monotonic()
        expires_in = max(0, int(expires_at - now)) if expires_at is not None else None
        if expires_in == 0:
            pairing_code = None

        state = agent.connection_state if agent is not None else ("error" if error else "disconnected")
        return {
            "state": state,
            "project_id": project_id,
            "project_name": project["name"] if project else None,
            "project_root": project["root"] if project else None,
            "pairing_code": pairing_code,
            "pairing_expires_in": expires_in,
            "mcp_url": f"{resolve_gateway_url(DEFAULT_GATEWAY_URL)}/mcp",
            "error": error,
            "read_only": not bool(getattr(agent, "allow_staged_writes", False)) if agent is not None else True,
        }

    def _ensure_zf_loop(self) -> asyncio.AbstractEventLoop:
        if self._zf_loop is not None and self._zf_thread is not None and self._zf_thread.is_alive():
            return self._zf_loop
        loop = asyncio.new_event_loop()
        ready = threading.Event()

        def _runner() -> None:
            asyncio.set_event_loop(loop)
            ready.set()
            loop.run_forever()

        thread = threading.Thread(target=_runner, name="zf-gateway-loop", daemon=True)
        thread.start()
        ready.wait(timeout=5.0)
        self._zf_loop = loop
        self._zf_thread = thread
        return loop

    def zf_connect(self, project_id: int, allow_staged_writes: bool = False) -> dict[str, Any]:
        self.service.store.project(project_id)
        if allow_staged_writes:
            self.service.store.permissions(project_id, can_edit=1)
        endpoint = self._ensure_zf_local_mcp_endpoint()

        self.zf_disconnect(revoke=False, clear_persisted=False)
        loop = self._ensure_zf_loop()
        secret_path = Path(self.service.store.path).with_name("zf_secrets.dpapi")
        agent = DesktopRelayAgent(
            gateway_url=resolve_gateway_url(DEFAULT_GATEWAY_URL),
            secret_store_path=secret_path,
            bound_project_id=project_id,
            local_mcp_url=endpoint,
            local_mcp_token=local_token(),
            device_label="MCP Code Desktop",
            protocol_mode="workers",
            use_websocket=True,
            allow_staged_writes=bool(allow_staged_writes),
        )

        async def _boot() -> dict[str, Any]:
            await agent.start()
            return await agent.request_pairing_code(ttl_seconds=300)

        try:
            pairing = asyncio.run_coroutine_threadsafe(_boot(), loop).result(timeout=20.0)
            sec = self._zf_secret_store()
            sec.set("zf_auto_reconnect", "1")
            sec.set("zf_bound_project_id", str(project_id))
            sec.set("zf_allow_staged_writes", "1" if allow_staged_writes else "0")
            with self._zf_lock:
                self._zf_agent = agent
                self._zf_project_id = project_id
                self._zf_pairing_code = str(pairing["code"])
                self._zf_pairing_expires_at = time.monotonic() + int(pairing.get("expires_in", 300))
                self._zf_error = None
                self._zf_resume_attempted = True
        except Exception as exc:
            try:
                asyncio.run_coroutine_threadsafe(agent.stop(), loop).result(timeout=5.0)
            except Exception:
                pass
            with self._zf_lock:
                self._zf_agent = None
                self._zf_project_id = project_id
                self._zf_pairing_code = None
                self._zf_pairing_expires_at = None
                self._zf_error = str(exc)[:300]
            raise
        return self.zf_status()

    def zf_new_pairing_code(self) -> dict[str, Any]:
        with self._zf_lock:
            agent = self._zf_agent
            loop = self._zf_loop
        if agent is None or loop is None:
            raise RuntimeError("Connect a project first")
        pairing = asyncio.run_coroutine_threadsafe(agent.request_pairing_code(ttl_seconds=300), loop).result(timeout=15.0)
        with self._zf_lock:
            self._zf_pairing_code = str(pairing["code"])
            self._zf_pairing_expires_at = time.monotonic() + int(pairing.get("expires_in", 300))
            self._zf_error = None
        return self.zf_status()

    def zf_disconnect(self, revoke: bool = False, clear_persisted: bool = True) -> dict[str, Any]:
        if clear_persisted:
            self._clear_zf_persisted_session()
        with self._zf_lock:
            agent = self._zf_agent
            loop = self._zf_loop
            self._zf_agent = None
            self._zf_pairing_code = None
            self._zf_pairing_expires_at = None
            self._zf_error = None
            if clear_persisted:
                self._zf_resume_attempted = True
        if agent is not None and loop is not None and loop.is_running():
            try:
                coro = agent.disconnect() if revoke else agent.stop()
                asyncio.run_coroutine_threadsafe(coro, loop).result(timeout=8.0)
            except Exception:
                pass
        return self.zf_status()

    def close(self) -> None:
        self.zf_disconnect(revoke=False, clear_persisted=False)
        with self._zf_lock:
            loop = self._zf_loop
            thread = self._zf_thread
            self._zf_loop = None
            self._zf_thread = None
        if loop is not None and loop.is_running():
            loop.call_soon_threadsafe(loop.stop)
        if thread is not None and thread.is_alive():
            thread.join(timeout=2)
        self.stop_mcp()


def main() -> int:
    bridge = DesktopBridge()
    try:
        for line in iter(lambda: sys.stdin.buffer.readline(MAX_REQUEST + 1), b""):
            if len(line) > MAX_REQUEST or not line.endswith(b"\n"):
                response = {"id": None, "ok": False, "error": "Request too large or incomplete"}
            else:
                request = None
                try:
                    request = json.loads(line)
                    if not isinstance(request, dict) or not isinstance(request.get("id"), int) or not isinstance(request.get("method"), str):
                        raise ValueError("Invalid request")
                    response = {"id": request["id"], "ok": True,
                                "result": bridge.dispatch(request["method"], request.get("params"))}
                except Exception as exc:
                    response = {"id": request.get("id") if isinstance(request, dict) else None,
                                "ok": False, "error": str(exc)[:500]}
            payload = (json.dumps(response, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
            sys.stdout.buffer.write(payload)
            sys.stdout.buffer.flush()
    finally:
        bridge.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
