"""Stage 5 tests: Local read-only folder-scoped MCP over real loopback MCP + DPAPI + zero path/payload logs."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
import re
import secrets
import socket
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
import uvicorn

from mcp_code.server import create_server
from mcp_code.service import Service
from mcp_code.store import Store
from mcp_code.zero_friction.desktop_agent import DesktopRelayAgent
from mcp_code.zero_friction.gateway import create_gateway_app
from mcp_code.zero_friction.logging_meta import ALLOWED_META_KEYS


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_stage5_local_readonly_scope_and_log_hygiene(caplog):
    with tempfile.TemporaryDirectory(prefix="mcp_zf_s5_", ignore_cleanup_errors=True) as tmp_str:
        tmp = Path(tmp_str)
        project_dir = tmp / "sample_repo"
        project_dir.mkdir()
        sample_marker = "ZERO_FRICTION_SAMPLE_PAYLOAD_OK_8841"
        env_secret = "ENV_SUPER_SECRET_SHOULD_NEVER_LEAK_9912"
        outside_secret = "OUTSIDE_ROOT_SECRET_7731"

        (project_dir / "sample_notes.txt").write_text(f"Hello!\n{sample_marker}\n", encoding="utf-8")
        (project_dir / ".env").write_text(f"API_KEY={env_secret}\n", encoding="utf-8")
        (tmp / "outside_secret.txt").write_text(outside_secret, encoding="utf-8")

        service = Service(Store(tmp / "state.db"))
        project_id = service.add_project(str(project_dir), name="sample_repo")["id"]
        # Read-only by default (can_edit=False).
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
        assert local_srv.started

        gw_port = _free_port()
        gw_base = f"http://127.0.0.1:{gw_port}"
        gw_app, runtime = create_gateway_app(
            gw_base,
            hmac_key=secrets.token_bytes(32),
            mode="readonly_files",
            allow_loopback_redirects=True,
            poll_wait_seconds=1.0,
        )
        gw_srv = uvicorn.Server(uvicorn.Config(gw_app, host="127.0.0.1", port=gw_port, log_level="error", access_log=False))
        gw_thread = threading.Thread(target=gw_srv.run, daemon=True)
        gw_thread.start()
        for _ in range(100):
            if gw_srv.started:
                break
            time.sleep(0.05)
        assert gw_srv.started

        async def exercise():
            agent = DesktopRelayAgent(
                gateway_url=gw_base,
                secret_store_path=tmp / "zf_stage5.dpapi",
                bound_project_id=project_id,
                local_mcp_url=f"http://127.0.0.1:{local_port}/mcp",
                local_mcp_token=local_token,
                device_label="Stage5 Sample Box",
                poll_wait_seconds=0.8,
            )
            await agent.start()
            try:
                pairing = await agent.request_pairing_code()
                pairing_code = pairing["code"]

                async with httpx.AsyncClient(base_url=gw_base) as client:
                    cb = "http://127.0.0.1:4445/cb"
                    cid = (await client.post("/oauth/register", json={"redirect_uris": [cb]})).json()["client_id"]
                    verifier = secrets.token_urlsafe(48)
                    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
                    page = await client.get(
                        "/oauth/authorize",
                        params={
                            "client_id": cid,
                            "redirect_uri": cb,
                            "response_type": "code",
                            "code_challenge": challenge,
                            "code_challenge_method": "S256",
                            "resource": f"{gw_base}/mcp",
                        },
                    )
                    tx_id = re.search(r'name="tx_id"\s+value="([^"]+)"', page.text).group(1)
                    csrf = re.search(r'name="csrf_token"\s+value="([^"]+)"', page.text).group(1)
                    redir = await client.post(
                        "/oauth/authorize",
                        data={"tx_id": tx_id, "csrf_token": csrf, "pairing_code": pairing_code, "consent": "yes"},
                        follow_redirects=False,
                    )
                    code = parse_qs(urlparse(redir.headers["location"]).query)["code"][0]
                    access_token = (
                        await client.post(
                            "/oauth/token",
                            data={"grant_type": "authorization_code", "code": code, "client_id": cid, "redirect_uri": cb, "code_verifier": verifier},
                        )
                    ).json()["access_token"]

                async with httpx.AsyncClient(headers={"Authorization": f"Bearer {access_token}"}, timeout=15.0) as mcp_http:
                    async with streamable_http_client(f"{gw_base}/mcp", http_client=mcp_http) as (r, w, _):
                        async with ClientSession(r, w) as session:
                            await session.initialize()
                            tools = await session.list_tools()
                            names = {t.name for t in tools.tools}
                            assert names == {"device_status", "get_profile", "list_files", "read_file"}

                            prof = await session.call_tool("get_profile", {})
                            assert not prof.isError
                            assert prof.structuredContent["id"].startswith("usr_")

                            listed = await session.call_tool("list_files", {"path": "."})
                            assert not listed.isError
                            item_names = [item["name"] for item in listed.structuredContent["items"]]
                            assert "sample_notes.txt" in item_names
                            assert ".env" not in item_names

                            read_ok = await session.call_tool("read_file", {"path": "sample_notes.txt"})
                            assert not read_ok.isError
                            assert sample_marker in read_ok.structuredContent["content"]

                            # Negative 1: secret .env file blocked and OS paths never echoed.
                            env_blocked = await session.call_tool("read_file", {"path": ".env"})
                            assert env_blocked.isError
                            err_txt = env_blocked.content[0].text
                            assert env_secret not in err_txt
                            assert str(project_dir) not in err_txt

                            # Negative 2: path traversal outside project blocked cleanly.
                            trav_blocked = await session.call_tool("read_file", {"path": "../outside_secret.txt"})
                            assert trav_blocked.isError
                            assert outside_secret not in trav_blocked.content[0].text
                            assert str(tmp) not in trav_blocked.content[0].text

                # Negative 3: write tool rejected at gateway AND desktop defense-in-depth layer.
                async with httpx.AsyncClient(base_url=gw_base, headers={"Authorization": f"Bearer {access_token}"}) as client:
                    wr = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "write_file", "arguments": {"path": "x.txt", "content": "bad"}}})
                    assert wr.json()["error"]["code"] == -32601
                desktop_wr = await agent._call_local_mcp("write_file", {"path": "x.txt", "content": "bad"})
                assert desktop_wr["isError"] is True
                return pairing_code, access_token
            finally:
                await agent.disconnect()

        try:
            with caplog.at_level(logging.INFO, logger="mcp_code.zero_friction.meta"):
                pairing_code, access_token = asyncio.run(exercise())

            # Audit metadata logs across gateway and capture: ZERO paths, payloads, tokens, or pairing codes!
            records = runtime.logger.snapshot()
            assert records
            serialized_all = repr(records) + caplog.text
            for rec in records:
                assert set(rec.keys()) <= ALLOWED_META_KEYS
            for forbidden in (
                sample_marker,
                env_secret,
                outside_secret,
                "sample_notes.txt",
                str(project_dir),
                str(tmp),
                pairing_code,
                pairing_code.replace("-", ""),
                access_token,
            ):
                assert forbidden not in serialized_all
        finally:
            gw_srv.should_exit = True
            local_srv.should_exit = True
            gw_thread.join(timeout=3)
            local_thread.join(timeout=3)
