"""Production Zero Friction Desktop connector for the Cloudflare Workers Gateway."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from pathlib import Path
import secrets
import socket
import threading
import time

import uvicorn

from mcp_code.server import create_server
from mcp_code.service import Service
from mcp_code.store import Store

from .desktop_agent import DEFAULT_GATEWAY_URL, DesktopRelayAgent, resolve_gateway_url


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@dataclass(frozen=True)
class GatewaySessionInfo:
    gateway_url: str
    mcp_url: str
    device_id: str
    pairing_code: str
    expires_in: int
    project_path: Path


class LocalGatewayConnector:
    """Binds a local project folder to the production Cloudflare Workers Gateway (read-only)."""

    def __init__(
        self,
        project_path: Path,
        *,
        data_dir: Path,
        gateway_url: str | None = None,
        device_label: str = "MCP Code Desktop",
        allow_staged_writes: bool = False,
    ) -> None:
        self.project_path = Path(project_path).resolve()
        self.data_dir = Path(data_dir).resolve()
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.gateway_url = resolve_gateway_url(gateway_url or DEFAULT_GATEWAY_URL)
        self.device_label = device_label
        self.allow_staged_writes = bool(allow_staged_writes)

        self._local_srv: uvicorn.Server | None = None
        self._local_thread: threading.Thread | None = None
        self.agent: DesktopRelayAgent | None = None
        self.session: GatewaySessionInfo | None = None

    async def start(self, *, ttl_seconds: int = 300) -> GatewaySessionInfo:
        service = Service(Store(self.data_dir / "state.db"))
        existing = [p for p in service.list_projects() if Path(p["root_path"]).resolve() == self.project_path]
        if existing:
            project_id = int(existing[0]["id"])
        else:
            project_id = int(service.add_project(str(self.project_path), name=self.project_path.name)["id"])
        if self.allow_staged_writes:
            service.store.permissions(project_id, can_edit=1)

        local_port = _free_port()
        local_token = f"Bearer {secrets.token_urlsafe(24)}"
        _, local_app, _ = create_server(service, host="127.0.0.1", port=local_port, token=local_token)
        self._local_srv = uvicorn.Server(
            uvicorn.Config(local_app, host="127.0.0.1", port=local_port, log_level="error", access_log=False)
        )
        self._local_thread = threading.Thread(target=self._local_srv.run, daemon=True)
        self._local_thread.start()
        for _ in range(100):
            if self._local_srv.started:
                break
            await asyncio.sleep(0.05)

        self.agent = DesktopRelayAgent(
            gateway_url=self.gateway_url,
            secret_store_path=self.data_dir / "zf_secrets.dpapi",
            bound_project_id=project_id,
            local_mcp_url=f"http://127.0.0.1:{local_port}/mcp",
            local_mcp_token=local_token,
            device_label=self.device_label,
            protocol_mode="workers",
            use_websocket=True,
            allow_staged_writes=self.allow_staged_writes,
        )
        await self.agent.start()
        pairing = await self.agent.request_pairing_code(ttl_seconds=ttl_seconds)
        self.session = GatewaySessionInfo(
            gateway_url=self.gateway_url,
            mcp_url=f"{self.gateway_url}/mcp",
            device_id=self.agent.device_id,
            pairing_code=str(pairing["code"]),
            expires_in=int(pairing["expires_in"]),
            project_path=self.project_path,
        )
        return self.session

    async def stop(self, *, revoke: bool = False) -> None:
        if self.agent is not None:
            if revoke:
                await self.agent.disconnect()
            else:
                await self.agent.stop()
            self.agent = None
        if self._local_srv is not None:
            self._local_srv.should_exit = True
            self._local_srv = None
        if self._local_thread is not None:
            self._local_thread.join(timeout=3)
            self._local_thread = None
