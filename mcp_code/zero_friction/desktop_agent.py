"""Desktop outbound relay agent with DPAPI key storage and strict read-only local MCP execution."""
from __future__ import annotations

import asyncio
import base64
from pathlib import Path
import secrets
from typing import Any, Awaitable, Callable

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat, PublicFormat
import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from mcp_code.secrets import SecretStore

from .logging_meta import MetadataLogger
from .tls import create_httpx_async_client

ALLOWED_DESKTOP_TOOLS = frozenset({"list_files", "read_file"})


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
    if "outside" in lowered or "symlink" in lowered or "junction" in lowered or "invalid path" in lowered or "directory" in lowered or "exist" in lowered:
        return "Requested path is unavailable or outside the bound project"
    if "permission" in lowered:
        return "Project permission denied"
    return "Local read operation rejected"


class DesktopRelayAgent:
    """Outbound HTTPS desktop connector backed by Windows DPAPI SecretStore."""

    def __init__(
        self,
        *,
        gateway_url: str,
        secret_store_path: Path,
        bound_project_id: int | None = None,
        local_mcp_url: str | None = None,
        local_mcp_token: str | None = None,
        local_executor: Callable[[str, dict[str, Any]], Awaitable[dict[str, Any]]] | None = None,
        device_label: str = "Local Desktop",
        poll_wait_seconds: float = 15.0,
        http_client: httpx.AsyncClient | None = None,
        logger: MetadataLogger | None = None,
    ) -> None:
        self.gateway_url = gateway_url.strip().rstrip("/")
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

        self.device_id, self._priv_key = self._load_or_create_identity()
        self.relay_ticket: str | None = self.secret_store.get("zf_relay_ticket")
        self.session_gen: int = 0
        self._stop_event = asyncio.Event()
        self._loop_task: asyncio.Task[None] | None = None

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
            self._client = create_httpx_async_client(timeout=httpx.Timeout(self.poll_wait_seconds + 10.0, connect=10.0))
        return self._client

    async def connect_once(self) -> dict[str, Any]:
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
            },
        )
        reg_resp.raise_for_status()
        data = reg_resp.json()
        self.relay_ticket = str(data["relay_ticket"])
        self.session_gen = int(data["session_gen"])
        self.secret_store.set("zf_relay_ticket", self.relay_ticket)
        self.logger.log("desktop_relay_registered", status="ok", corr_id=self.device_id[:12], reason_code=f"gen_{self.session_gen}")
        return data

    async def request_pairing_code(self, *, ttl_seconds: int = 300) -> dict[str, Any]:
        if not self.relay_ticket:
            await self.connect_once()
        client = self._http()
        resp = await client.post(
            f"{self.gateway_url}/relay/pairing",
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
        client = self._http()
        resp = await client.post(
            f"{self.gateway_url}/relay/poll",
            json={
                "device_id": self.device_id,
                "relay_ticket": self.relay_ticket,
                "wait_seconds": wait_seconds if wait_seconds is not None else self.poll_wait_seconds,
            },
        )
        if resp.status_code == 204:
            return False
        if resp.status_code in {401, 409}:
            raise RuntimeError(f"relay_poll_{resp.status_code}")
        resp.raise_for_status()
        task = resp.json().get("task")
        if task:
            await self._execute_and_reply(task)
            return True
        return False

    async def _call_local_mcp(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        if tool_name not in ALLOWED_DESKTOP_TOOLS:
            return {"isError": True, "error": "Operation blocked: read-only PoC"}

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
                        raw_msg = result.content[0].text if result.content and hasattr(result.content[0], "text") else "Local MCP error"
                        return {"isError": True, "error": _sanitize_error(raw_msg)}
                    structured = result.structuredContent or {}
                    if tool_name == "read_file" and isinstance(structured.get("content"), str):
                        structured = dict(structured)
                        if len(structured["content"]) > 24_000:
                            structured["content"] = structured["content"][:24_000]
                            structured["truncated_by_poc"] = True
                    return {"isError": False, "data": structured}

    async def _execute_and_reply(self, task: dict[str, Any]) -> None:
        task_id = str(task["task_id"])
        tool_name = str(task["tool"])
        arguments = task.get("arguments") or {}
        try:
            payload = await self._call_local_mcp(tool_name, arguments)
        except Exception as exc:
            payload = {"isError": True, "error": _sanitize_error(str(exc))}

        self.logger.log("desktop_task_executed", status="error" if payload.get("isError") else "ok", corr_id=task_id[:12], reason_code=tool_name)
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

    async def _run_loop(self) -> None:
        backoff = 0.2
        while not self._stop_event.is_set():
            try:
                await self.poll_once()
                backoff = 0.2
            except asyncio.CancelledError:
                break
            except Exception as exc:
                self.logger.log("desktop_relay_reconnect", status="retry", corr_id=self.device_id[:12], reason_code=type(exc).__name__)
                try:
                    await self.connect_once()
                    backoff = 0.2
                except Exception:
                    await asyncio.sleep(min(backoff, 3.0))
                    backoff *= 2.0

    async def start(self) -> None:
        self._stop_event.clear()
        await self.connect_once()
        self._loop_task = asyncio.create_task(self._run_loop())

    async def stop(self) -> None:
        self._stop_event.set()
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

    async def disconnect(self) -> None:
        self._stop_event.set()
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
