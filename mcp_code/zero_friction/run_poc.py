"""Feature-flagged runner exposing an ephemeral sample project over public HTTPS for ChatGPT Developer Mode PoC."""
from __future__ import annotations

import asyncio
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time

import httpx
import uvicorn

from mcp_code.server import create_server
from mcp_code.service import Service
from mcp_code.store import Store

from . import is_zero_friction_enabled
from .desktop_agent import DesktopRelayAgent
from .gateway import create_gateway_app
from .tls import create_httpx_async_client

DEFAULT_CLOUDFLARED_PATH = (
    Path.home() / "AppData" / "Roaming" / "dev.mcpcode.liquid" / "tunnel-client" / "v0.0.21" / "cloudflared.exe"
)
_TRYCLOUDFLARE_RE = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def start_trycloudflare_tunnel(local_url: str, cloudflared_path: Path = DEFAULT_CLOUDFLARED_PATH, timeout_s: float = 25.0):
    if not cloudflared_path.is_file():
        raise FileNotFoundError(f"cloudflared.exe not found at {cloudflared_path}")
    proc = subprocess.Popen(
        [str(cloudflared_path), "tunnel", "--url", local_url, "--no-autoupdate"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    deadline = time.monotonic() + timeout_s
    found_url: list[str] = []

    def _reader() -> None:
        assert proc.stdout is not None
        for line in proc.stdout:
            m = _TRYCLOUDFLARE_RE.search(line)
            if m and not found_url:
                found_url.append(m.group(0))

    thread = threading.Thread(target=_reader, daemon=True)
    thread.start()
    while time.monotonic() < deadline:
        if found_url:
            return proc, found_url[0]
        if proc.poll() is not None:
            raise RuntimeError(f"cloudflared exited unexpectedly with code {proc.returncode}")
        time.sleep(0.2)
    proc.terminate()
    raise TimeoutError("Timed out waiting for trycloudflare.com URL")


async def _serve_poc() -> int:
    if not is_zero_friction_enabled():
        print("Set MCP_CODE_ZERO_FRICTION=1 to run the Zero Friction PoC.", file=sys.stderr)
        return 2

    with tempfile.TemporaryDirectory(prefix="mcp_zf_poc_") as tmp_str:
        tmp = Path(tmp_str)
        sample_dir = tmp / "sample_project"
        sample_dir.mkdir()
        (sample_dir / "README.md").write_text("# Sample Zero Friction Project\nRead-only PoC workspace.\n", encoding="utf-8")
        (sample_dir / "sample_notes.txt").write_text("Zero Friction PoC OK: sample local file read via public MCP gateway.\n", encoding="utf-8")
        (sample_dir / ".env").write_text("DUMMY_SECRET=do_not_expose\n", encoding="utf-8")

        service = Service(Store(tmp / "state.db"))
        project_id = service.add_project(str(sample_dir), name="sample_project")["id"]

        local_port = _free_port()
        local_token = f"Bearer {secrets.token_urlsafe(24)}"
        _, local_app, _ = create_server(service, host="127.0.0.1", port=local_port, token=local_token)
        local_srv = uvicorn.Server(uvicorn.Config(local_app, host="127.0.0.1", port=local_port, log_level="error", access_log=False))
        local_thread = threading.Thread(target=local_srv.run, daemon=True)
        local_thread.start()
        for _ in range(100):
            if local_srv.started:
                break
            time.sleep(0.05)

        gw_port = _free_port()
        gw_app, runtime = create_gateway_app(
            f"http://127.0.0.1:{gw_port}",
            hmac_key=secrets.token_bytes(32),
            mode="readonly_files",
        )
        gw_srv = uvicorn.Server(uvicorn.Config(gw_app, host="127.0.0.1", port=gw_port, log_level="error", access_log=False))
        gw_thread = threading.Thread(target=gw_srv.run, daemon=True)
        gw_thread.start()
        for _ in range(100):
            if gw_srv.started:
                break
            time.sleep(0.05)

        tunnel_proc = None
        agent = None
        try:
            tunnel_proc, public_url = start_trycloudflare_tunnel(f"http://127.0.0.1:{gw_port}")
            runtime.set_public_base_url(public_url)

            # Wait for public HTTPS healthz propagation.
            async with create_httpx_async_client(timeout=5.0) as client:
                for _ in range(30):
                    try:
                        r = await client.get(f"{public_url}/healthz")
                        if r.status_code == 200:
                            break
                    except Exception:
                        pass
                    await asyncio.sleep(0.5)

            agent = DesktopRelayAgent(
                gateway_url=public_url,
                secret_store_path=tmp / "zf_secrets.dpapi",
                bound_project_id=project_id,
                local_mcp_url=f"http://127.0.0.1:{local_port}/mcp",
                local_mcp_token=local_token,
                device_label="MCP Code PoC Sample",
            )
            await agent.start()
            pairing = await agent.request_pairing_code(ttl_seconds=300)

            print("=== MCP CODE ZERO FRICTION POC READY ===")
            print(f"MCP Server URL (paste into ChatGPT Developer Mode -> OAuth): {public_url}/mcp")
            print(f"One-time pairing code (valid {pairing['expires_in']}s, enter ONLY on authorize page): {pairing['code']}")
            print("Press Ctrl+C to stop and revoke.")
            while True:
                await asyncio.sleep(1.0)
        except KeyboardInterrupt:
            return 0
        finally:
            if agent is not None:
                await agent.disconnect()
            if tunnel_proc is not None and tunnel_proc.poll() is None:
                tunnel_proc.terminate()
                try:
                    tunnel_proc.wait(timeout=5)
                except Exception:
                    tunnel_proc.kill()
            gw_srv.should_exit = True
            local_srv.should_exit = True
            gw_thread.join(timeout=3)
            local_thread.join(timeout=3)


if __name__ == "__main__":
    os.environ.setdefault("MCP_CODE_ZERO_FRICTION", "1")
    raise SystemExit(asyncio.run(_serve_poc()))
