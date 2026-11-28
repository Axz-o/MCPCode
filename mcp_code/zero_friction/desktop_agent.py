"""Desktop outbound relay agent with DPAPI key storage, Workers Hibernation WS, and strict read-only local MCP execution."""
from __future__ import annotations

import asyncio
import base64
import json
import os
from pathlib import Path
import random
import secrets
import time
from typing import Any, Awaitable, Callable, Literal

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat, PublicFormat
import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from mcp_code.secrets import SecretStore

from .logging_meta import MetadataLogger
from .tls import create_httpx_async_client
from .ws_client import AsyncWebSocketClient, WebSocketClosedError, WebSocketHandshakeError

ALLOWED_DESKTOP_TOOLS = frozenset({"list_files", "read_file", "read_app_chat"})
CHAT_REPLY_TOOLS = frozenset({"reply_app_chat"})
STAGED_WRITE_TOOLS = frozenset({"write_file"})
DEFAULT_GATEWAY_URL = "https://mcp-code-gateway.axooff.workers.dev"

ProtocolMode = Literal["auto", "workers", "poc"]
ConnectionState = Literal["disconnected", "connecting", "connected", "reconnecting"]


def resolve_gateway_url(explicit_url: str | None = None) -> str:
    """Resolve the Gateway URL from explicit argument, MCP_CODE_GATEWAY_URL, or production default."""
    raw = explicit_url if explicit_url is not None else os.environ.get("MCP_CODE_GATEWAY_URL", "")
    cleaned = raw.strip().rstrip("/")
    return cleaned or DEFAULT_GATEWAY_URL


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(val: str) -> bytes:
    padded = val + "=" * (-len(val) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _sanitize_error(message: str) -> str:
    """Avoid leaking local OS directory paths across remote relay responses."""
    lowered = message.lower()
    if "secret" in lowered:
        return "Access to secret files is blocked"
    if (
        "outside" in lowered
        or "symlink" in lowered
        or "junction" in lowered
        or "invalid path" in lowered
        or "directory" in lowered
        or "exist" in lowered
    ):
        return "Requested path is unavailable or outside the bound project"
    if "permission" in lowered:
        return "Project permission denied"
    return "Local read operation rejected"


def _to_workers_outcome(payload: dict[str, Any]) -> dict[str, Any]:
    if payload.get("isError"):
        return {"ok": False, "error": str(payload.get("error") or "Local read operation rejected")}
    return {"ok": True, "result": payload.get("data") if isinstance(payload.get("data"), dict) else {}}


class DesktopRelayAgent:
    """Outbound HTTPS/WSS desktop connector backed by Windows DPAPI SecretStore."""

    def __init__(
        self,
        *,
        gateway_url: str | None = None,
        secret_store_path: Path,
        bound_project_id: int | None = None,
        local_mcp_url: str | None = None,
        local_mcp_token: str | None = None,
        local_executor: Callable[[str, dict[str, Any]], Awaitable[dict[str, Any]]] | None = None,
        device_label: str = "Local Desktop",
        poll_wait_seconds: float = 15.0,
        http_client: httpx.AsyncClient | None = None,
        logger: MetadataLogger | None = None,
        protocol_mode: ProtocolMode = "auto",
        use_websocket: bool = True,
        heartbeat_interval_seconds: float = 45.0,
        max_backoff_seconds: float = 30.0,
        allow_staged_writes: bool = False,
        on_state_change: Callable[[ConnectionState], None] | None = None,
    ) -> None:
        self.gateway_url = resolve_gateway_url(gateway_url)
        self.secret_store = SecretStore(secret_store_path)
        self.bound_project_id = bound_project_id
        self.local_mcp_url = local_mcp_url
        self.local_mcp_token = local_mcp_token
        self._local_executor = local_executor
        self.device_label = device_label[:48]
        self.poll_wait_seconds = float(poll_wait_seconds)
        self._external_client = http_client
        self._owns_client = http_client is None
        self._client: httpx.AsyncClient | None = http_client
        self.logger = logger or MetadataLogger(emit_python_log=False)
        self.protocol_mode: ProtocolMode = protocol_mode
        self._resolved_protocol: Literal["workers", "poc"] | None = (
            None if protocol_mode == "auto" else protocol_mode
        )
        self.use_websocket = bool(use_websocket)
        self.heartbeat_interval_seconds = max(5.0, float(heartbeat_interval_seconds))
        self.max_backoff_seconds = max(1.0, float(max_backoff_seconds))
        self.allow_staged_writes = bool(allow_staged_writes)
        self._on_state_change = on_state_change

        self.device_id, self._priv_key = self._load_or_create_identity()
        self.relay_ticket: str | None = self.secret_store.get("zf_relay_ticket")
        self.session_gen: int = 0
        self.connection_state: ConnectionState = "disconnected"
        self.reconnect_attempts: int = 0
        self.last_connected_at: float | None = None
        self._stop_event = asyncio.Event()
        self._loop_task: asyncio.Task[None] | None = None
        self._ws: AsyncWebSocketClient | None = None

    def _set_state(self, state: ConnectionState) -> None:
        if self.connection_state == state:
            return
        self.connection_state = state
        if state == "connected":
            self.last_connected_at = time.monotonic()
            self.reconnect_attempts = 0
        if self._on_state_change is not None:
            try:
                self._on_state_change(state)
            except Exception:
                pass

    def _load_or_create_identity(self) -> tuple[str, Ed25519PrivateKey]:
        device_id = self.secret_store.get("zf_device_id")
        priv_b64 = self.secret_store.get("zf_ed25519_priv_b64")
        if device_id and priv_b64:
            priv_key = Ed25519PrivateKey.from_private_bytes(_b64url_decode(priv_b64))
            return device_id, priv_key
        device_id = f"dev_{secrets.token_hex(12)}"
        priv_key = Ed25519PrivateKey.generate()
        raw_priv = priv_key.private_bytes(Encoding.Raw, PrivateFormat.Raw, NoEncryption())
        self.secret_store.set("zf_device_id", device_id)
        self.secret_store.set("zf_ed25519_priv_b64", _b64url_encode(raw_priv))
        return device_id, priv_key

    @property
    def public_key_b64(self) -> str:
        raw_pub = self._priv_key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
        return _b64url_encode(raw_pub)

    def _http(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = create_httpx_async_client(
                timeout=httpx.Timeout(self.poll_wait_seconds + 10.0, connect=10.0)
            )
        return self._client

    async def _detect_protocol(self) -> Literal["workers", "poc"]:
        if self._resolved_protocol is not None:
            return self._resolved_protocol
        if self._external_client is not None and isinstance(
            getattr(self._external_client, "_transport", None), httpx.ASGITransport
        ):
            self._resolved_protocol = "poc"
            return "poc"
        try:
            resp = await self._http().get(f"{self.gateway_url}/healthz")
            if resp.status_code == 200:
                body = resp.json()
                if isinstance(body, dict) and body.get("runtime") == "cloudflare_workers_free":
                    self._resolved_protocol = "workers"
                    return "workers"
        except Exception:
            if self.gateway_url == DEFAULT_GATEWAY_URL:
                self._resolved_protocol = "workers"
                return "workers"
        self._resolved_protocol = "poc"
        return "poc"

    def _ws_url(self) -> str:
        if self.gateway_url.startswith("https://"):
            return "wss://" + self.gateway_url[len("https://") :] + "/relay/ws"
        if self.gateway_url.startswith("http://"):
            return "ws://" + self.gateway_url[len("http://") :] + "/relay/ws"
        raise ValueError(f"Invalid gateway_url scheme: {self.gateway_url}")

    async def connect_once(self) -> dict[str, Any]:
        self._set_state("connecting")
        await self._detect_protocol()
        client = self._http()
        ch_resp = await client.post(f"{self.gateway_url}/relay/challenge", json={"device_id": self.device_id})
        ch_resp.raise_for_status()
        nonce = ch_resp.json()["nonce"]
        sig_bytes = self._priv_key.sign(f"mcp-zf-register:{self.device_id}:{nonce}".encode("utf-8"))
        reg_resp = await client.post(
            f"{self.gateway_url}/relay/register",
            json={
                "device_id": self.device_id,
                "public_key_b64": self.public_key_b64,
                "nonce": nonce,
                "signature_b64": _b64url_encode(sig_bytes),
                "label": self.device_label,
                "allow_staged_writes": self.allow_staged_writes,
            },
        )
        reg_resp.raise_for_status()
        data = reg_resp.json()
        self.relay_ticket = str(data["relay_ticket"])
        self.session_gen = int(data["session_gen"])
        self.secret_store.set("zf_relay_ticket", self.relay_ticket)
        self.logger.log(
            "desktop_relay_registered",
            status="ok",
            corr_id=self.device_id[:12],
            reason_code=f"gen_{self.session_gen}",
        )
        return data

    async def request_pairing_code(self, *, ttl_seconds: int = 300) -> dict[str, Any]:
        if not self.relay_ticket:
            await self.connect_once()
        proto = await self._detect_protocol()
        endpoint = "/relay/pairing-code" if proto == "workers" else "/relay/pairing"
        client = self._http()
        resp = await client.post(
            f"{self.gateway_url}{endpoint}",
            json={
                "device_id": self.device_id,
                "relay_ticket": self.relay_ticket,
                "ttl_seconds": ttl_seconds,
            },
        )
        if resp.status_code == 401:
            await self.connect_once()
            resp = await client.post(
                f"{self.gateway_url}{endpoint}",
                json={
                    "device_id": self.device_id,
                    "relay_ticket": self.relay_ticket,
                    "ttl_seconds": ttl_seconds,
                },
            )
        resp.raise_for_status()
        return resp.json()

    async def poll_once(self, *, wait_seconds: float | None = None) -> bool:
        if not self.relay_ticket:
            await self.connect_once()
        proto = await self._detect_protocol()
        client = self._http()
        body: dict[str, Any] = {
            "device_id": self.device_id,
            "relay_ticket": self.relay_ticket,
        }
        if proto == "poc":
            body["wait_seconds"] = wait_seconds if wait_seconds is not None else self.poll_wait_seconds

        resp = await client.post(f"{self.gateway_url}/relay/poll", json=body)
        if resp.status_code == 204:
            self._set_state("connected")
            return False
        if resp.status_code in {401, 409}:
            err_code = ""
            try:
                err_code = str(resp.json().get("error") or "")
            except Exception:
                pass
            if err_code == "device_revoked":
                raise RuntimeError("relay_device_revoked")
            raise RuntimeError(f"relay_poll_{resp.status_code}")
        resp.raise_for_status()
        self._set_state("connected")
        payload = resp.json()
        if proto == "workers":
            cmd = payload.get("command")
            if cmd:
                await self._execute_and_reply_workers(cmd)
                return True
            return False
        task = payload.get("task")
        if task:
            await self._execute_and_reply(task)
            return True
        return False

    async def _call_local_mcp(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        is_ro = tool_name in ALLOWED_DESKTOP_TOOLS
        is_chat = tool_name in CHAT_REPLY_TOOLS
        is_sw = tool_name in STAGED_WRITE_TOOLS
        if not is_ro and not is_chat and not is_sw:
            return {"isError": True, "error": "Operation blocked: read-only"}
        if is_sw and not self.allow_staged_writes:
            return {"isError": True, "error": "Operation blocked: read-only"}

        if self._local_executor is not None:
            return await self._local_executor(tool_name, arguments)

        if self.bound_project_id is None or not self.local_mcp_url or not self.local_mcp_token:
            return {"isError": True, "error": "Local MCP project binding is not configured"}

        # Always inject bound_project_id locally; never accept remote project_id overrides.
        if tool_name == "list_files":
            mcp_args = {
                "project_id": self.bound_project_id,
                "path": str(arguments.get("path", ".")),
                "offset": max(0, int(arguments.get("offset", 0))),
                "limit": max(1, min(int(arguments.get("limit", 50)), 100)),
            }
        elif tool_name == "read_app_chat":
            mcp_args = {
                "project_id": self.bound_project_id,
                "limit": max(1, min(int(arguments.get("limit", 20)), 50)),
            }
        elif tool_name == "reply_app_chat":
            mcp_args = {
                "project_id": self.bound_project_id,
                "command_id": str(arguments["command_id"]),
                "text": str(arguments["text"]),
            }
        elif tool_name == "write_file":
            mcp_args = {
                "project_id": self.bound_project_id,
                "path": str(arguments["path"]),
                "content": str(arguments["content"]),
            }
        else:
            mcp_args = {
                "project_id": self.bound_project_id,
                "path": str(arguments["path"]),
                "start_line": max(1, int(arguments.get("start_line", 1))),
                "max_lines": max(1, min(int(arguments.get("max_lines", 120)), 200)),
            }

        async with create_httpx_async_client(headers={"Authorization": self.local_mcp_token}, timeout=15.0) as local_http:
            async with streamable_http_client(
                self.local_mcp_url,
                http_client=local_http,
                terminate_on_close=False,
            ) as (read_s, write_s, _):
                async with ClientSession(read_s, write_s) as session:
                    await session.initialize()
                    result = await session.call_tool(tool_name, mcp_args)
                    if result.isError:
                        raw_msg = (
                            result.content[0].text
                            if result.content and hasattr(result.content[0], "text")
                            else "Local MCP error"
                        )
                        return {"isError": True, "error": _sanitize_error(raw_msg)}
                    structured = result.structuredContent or {}
                    if tool_name == "read_file" and isinstance(structured.get("content"), str):
                        structured = dict(structured)
                        if len(structured["content"]) > 24_000:
                            structured["content"] = structured["content"][:24_000]
                            structured["truncated_by_poc"] = True
                    return {"isError": False, "data": structured}

    async def _execute_local(self, cmd_id: str, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        try:
            payload = await self._call_local_mcp(tool_name, arguments)
        except Exception as exc:
            payload = {"isError": True, "error": _sanitize_error(str(exc))}

        self.logger.log(
            "desktop_task_executed",
            status="error" if payload.get("isError") else "ok",
            corr_id=cmd_id[:12],
            reason_code=tool_name,
        )
        return payload

    async def _execute_and_reply(self, task: dict[str, Any]) -> None:
        task_id = str(task["task_id"])
        tool_name = str(task["tool"])
        arguments = task.get("arguments") or {}
        payload = await self._execute_local(task_id, tool_name, arguments)
        client = self._http()
        resp = await client.post(
            f"{self.gateway_url}/relay/response",
            json={
                "device_id": self.device_id,
                "relay_ticket": self.relay_ticket,
                "task_id": task_id,
                "payload": payload,
            },
        )
        resp.raise_for_status()

    async def _execute_and_reply_workers(
        self,
        cmd: dict[str, Any],
        ws: AsyncWebSocketClient | None = None,
    ) -> None:
        cmd_id = str(cmd["cmd_id"])
        tool_name = str(cmd["tool_name"])
        arguments = cmd.get("arguments") or {}
        payload = await self._execute_local(cmd_id, tool_name, arguments)
        outcome = _to_workers_outcome(payload)

        if ws is not None and not ws.closed:
            try:
                await ws.send_text(
                    json.dumps(
                        {
                            "type": "response",
                            "cmd_id": cmd_id,
                            "outcome": outcome,
                        }
                    )
                )
                return
            except Exception:
                pass

        client = self._http()
        resp = await client.post(
            f"{self.gateway_url}/relay/respond",
            json={
                "device_id": self.device_id,
                "relay_ticket": self.relay_ticket,
                "cmd_id": cmd_id,
                "outcome": outcome,
            },
        )
        resp.raise_for_status()

    async def _drain_pending_workers_http(self) -> None:
        """Drain any commands queued before WebSocket upgrade completed."""
        while not self._stop_event.is_set():
            did_work = await self.poll_once()
            if not did_work:
                break

    async def _run_workers_ws_session(self) -> None:
        if not self.relay_ticket:
            await self.connect_once()
        ws = await AsyncWebSocketClient.connect(
            self._ws_url(),
            headers={
                "x-device-id": self.device_id,
                "x-relay-ticket": str(self.relay_ticket),
            },
        )
        self._ws = ws
        self._set_state("connected")
        self.logger.log("desktop_ws_connected", status="ok", corr_id=self.device_id[:12], reason_code="ws_open")
        try:
            await self._drain_pending_workers_http()
            while not self._stop_event.is_set():
                try:
                    raw = await ws.recv_text(timeout=self.heartbeat_interval_seconds)
                except asyncio.TimeoutError:
                    await ws.send_text(json.dumps({"type": "ping"}))
                    raw = await ws.recv_text(timeout=10.0)

                msg = json.loads(raw)
                msg_type = msg.get("type")
                if msg_type == "command" and isinstance(msg.get("command"), dict):
                    await self._execute_and_reply_workers(msg["command"], ws=ws)
                elif msg_type == "pong":
                    continue
        finally:
            self._ws = None
            await ws.close()

    async def _run_loop(self) -> None:
        backoff = 0.5
        proto = await self._detect_protocol()
        while not self._stop_event.is_set():
            try:
                if proto == "workers" and self.use_websocket and self._external_client is None:
                    await self._run_workers_ws_session()
                else:
                    did_work = await self.poll_once()
                    if proto == "workers" and not did_work:
                        await asyncio.sleep(min(2.5, max(0.5, self.poll_wait_seconds)))
                backoff = 0.5
            except asyncio.CancelledError:
                break
            except Exception as exc:
                if "relay_device_revoked" in str(exc):
                    self.relay_ticket = None
                    self.secret_store.delete("zf_relay_ticket")
                    self._set_state("disconnected")
                    break
                if isinstance(exc, WebSocketHandshakeError) and exc.status_code == 401 and self.relay_ticket:
                    # Distinguish expired ticket from explicit device revocation before re-registering.
                    try:
                        chk = await self._http().post(
                            f"{self.gateway_url}/relay/poll",
                            json={"device_id": self.device_id, "relay_ticket": self.relay_ticket},
                        )
                        if chk.status_code == 401 and chk.json().get("error") == "device_revoked":
                            self.relay_ticket = None
                            self.secret_store.delete("zf_relay_ticket")
                            self._set_state("disconnected")
                            break
                    except Exception:
                        pass
                self._set_state("reconnecting")
                self.reconnect_attempts += 1
                self.logger.log(
                    "desktop_relay_reconnect",
                    status="retry",
                    corr_id=self.device_id[:12],
                    reason_code=type(exc).__name__,
                )
                need_reregister = (
                    isinstance(exc, WebSocketHandshakeError) and exc.status_code in {401, 403, 409}
                ) or (isinstance(exc, WebSocketClosedError) and exc.code in {1008, 4001}) or (
                    "401" in str(exc) or "409" in str(exc)
                )
                try:
                    if need_reregister or not self.relay_ticket:
                        await self.connect_once()
                    jitter = random.uniform(0.8, 1.2)
                    await asyncio.sleep(min(backoff, self.max_backoff_seconds) * jitter)
                    backoff = min(backoff * 2.0, self.max_backoff_seconds)
                except Exception:
                    jitter = random.uniform(0.8, 1.2)
                    await asyncio.sleep(min(backoff, self.max_backoff_seconds) * jitter)
                    backoff = min(backoff * 2.0, self.max_backoff_seconds)

    async def start(self, *, allow_transient_reconnect: bool = False) -> None:
        self._stop_event.clear()
        try:
            await self.connect_once()
        except Exception as exc:
            if "relay_device_revoked" in str(exc) or "device_revoked" in str(exc):
                self.relay_ticket = None
                self.secret_store.delete("zf_relay_ticket")
                self._set_state("disconnected")
                raise
            if not allow_transient_reconnect:
                raise
            self._set_state("reconnecting")
        self._loop_task = asyncio.create_task(self._run_loop())

    async def stop(self) -> None:
        self._stop_event.set()
        if self._ws is not None:
            await self._ws.close()
            self._ws = None
        if self._loop_task is not None:
            self._loop_task.cancel()
            try:
                await self._loop_task
            except asyncio.CancelledError:
                pass
            self._loop_task = None
        if self._owns_client and self._client is not None:
            await self._client.aclose()
            self._client = None
        self._set_state("disconnected")

    async def disconnect(self) -> None:
        self._stop_event.set()
        if self._ws is not None:
            await self._ws.close()
            self._ws = None
        ticket = self.relay_ticket
        if ticket:
            try:
                client = self._http()
                await client.post(
                    f"{self.gateway_url}/relay/disconnect",
                    json={"device_id": self.device_id, "relay_ticket": ticket},
                )
            except Exception:
                pass
        if self._loop_task is not None:
            self._loop_task.cancel()
            try:
                await self._loop_task
            except asyncio.CancelledError:
                pass
            self._loop_task = None
        self.relay_ticket = None
        self.secret_store.delete("zf_relay_ticket")
        if self._owns_client and self._client is not None:
            await self._client.aclose()
            self._client = None
        self._set_state("disconnected")
