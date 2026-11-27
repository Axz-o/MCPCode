"""P2-M2 tests: DesktopRelayAgent Workers integration, WebSocket client, reconnect backoff, and live Workers E2E."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import html as html_lib
import json
import os
from pathlib import Path
import re
import secrets
import struct
import tempfile
from urllib.parse import parse_qs, urlparse

import pytest

from mcp_code.zero_friction import (
    DEFAULT_GATEWAY_URL,
    AsyncWebSocketClient,
    DesktopRelayAgent,
    LocalGatewayConnector,
    create_httpx_async_client,
    resolve_gateway_url,
)
from mcp_code.zero_friction.ws_client import WebSocketHandshakeError

_WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def test_resolve_gateway_url_default_and_env(monkeypatch):
    monkeypatch.delenv("MCP_CODE_GATEWAY_URL", raising=False)
    assert resolve_gateway_url() == DEFAULT_GATEWAY_URL
    assert resolve_gateway_url("  https://example.workers.dev/  ") == "https://example.workers.dev"
    monkeypatch.setenv("MCP_CODE_GATEWAY_URL", "https://override.workers.dev/")
    assert resolve_gateway_url() == "https://override.workers.dev"


def test_desktop_agent_blocks_write_tools():
    async def exercise():
        with tempfile.TemporaryDirectory(prefix="mcp_zf_ro_") as tmp_str:
            agent = DesktopRelayAgent(
                gateway_url=DEFAULT_GATEWAY_URL,
                secret_store_path=Path(tmp_str) / "secrets.dpapi",
                protocol_mode="workers",
            )
            res = await agent._call_local_mcp("write_file", {"path": "a.txt", "content": "x"})
            assert res["isError"] is True
            assert "read-only" in res["error"].lower()

    asyncio.run(exercise())


def test_ws_client_rfc6455_roundtrip_loopback():
    async def exercise():
        received_server: list[str] = []

        async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
            raw_req = await reader.readuntil(b"\r\n\r\n")
            lines = raw_req.decode("latin-1").split("\r\n")
            headers = {}
            for line in lines[1:]:
                if ":" in line:
                    k, v = line.split(":", 1)
                    headers[k.strip().lower()] = v.strip()
            assert headers.get("x-device-id") == "dev_test"
            accept = base64.b64encode(
                hashlib.sha1(f"{headers['sec-websocket-key']}{_WS_GUID}".encode("ascii")).digest()
            ).decode("ascii")
            writer.write(
                (
                    "HTTP/1.1 101 Switching Protocols\r\n"
                    "Upgrade: websocket\r\n"
                    "Connection: Upgrade\r\n"
                    f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
                ).encode("ascii")
            )
            await writer.drain()

            # Read masked client text frame
            b1, b2 = await reader.readexactly(2)
            assert (b1 & 0x0F) == 0x1
            assert (b2 & 0x80) != 0
            length = b2 & 0x7F
            mask = await reader.readexactly(4)
            payload = bytes(b ^ mask[i % 4] for i, b in enumerate(await reader.readexactly(length)))
            received_server.append(payload.decode("utf-8"))

            # Send unmasked server text frame
            reply = b'{"type":"pong"}'
            writer.write(bytes([0x81, len(reply)]) + reply)
            await writer.drain()
            await asyncio.sleep(0.05)
            writer.close()

        server = await asyncio.start_server(handle_client, "127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]
        try:
            ws = await AsyncWebSocketClient.connect(
                f"ws://127.0.0.1:{port}/relay/ws",
                headers={"x-device-id": "dev_test", "x-relay-ticket": "tkt_test"},
            )
            await ws.send_text('{"type":"ping"}')
            msg = await ws.recv_text(timeout=3.0)
            assert json.loads(msg) == {"type": "pong"}
            assert received_server == ['{"type":"ping"}']
            await ws.close()
        finally:
            server.close()
            await server.wait_closed()

    asyncio.run(exercise())


def test_desktop_agent_reconnect_backoff_reregisters_on_401(monkeypatch):
    async def exercise():
        with tempfile.TemporaryDirectory(prefix="mcp_zf_reconn_") as tmp_str:
            states: list[str] = []
            agent = DesktopRelayAgent(
                gateway_url="https://example.workers.dev",
                secret_store_path=Path(tmp_str) / "secrets.dpapi",
                protocol_mode="workers",
                use_websocket=True,
                max_backoff_seconds=1.0,
                on_state_change=states.append,
            )

            connect_calls = 0

            async def fake_connect_once():
                nonlocal connect_calls
                connect_calls += 1
                agent.relay_ticket = f"ticket_{connect_calls}"
                return {"relay_ticket": agent.relay_ticket, "session_gen": connect_calls}

            ws_attempts = 0

            async def fake_ws_session():
                nonlocal ws_attempts
                ws_attempts += 1
                if ws_attempts == 1:
                    raise WebSocketHandshakeError(401, "Unauthorized")
                agent._set_state("connected")
                agent._stop_event.set()

            monkeypatch.setattr(agent, "connect_once", fake_connect_once)
            monkeypatch.setattr(agent, "_run_workers_ws_session", fake_ws_session)

            await agent.start()
            assert agent._loop_task is not None
            await asyncio.wait_for(agent._loop_task, timeout=5.0)
            assert connect_calls == 2
            assert ws_attempts == 2
            assert "reconnecting" in states
            assert "connected" in states
            await agent.stop()

    asyncio.run(exercise())


@pytest.mark.skipif(
    os.environ.get("MCP_CODE_RUN_LIVE_GATEWAY_E2E") != "1",
    reason="Set MCP_CODE_RUN_LIVE_GATEWAY_E2E=1 to run live E2E against deployed Cloudflare Workers Gateway",
)
def test_live_workers_gateway_e2e_and_isolation():
    async def exercise():
        with tempfile.TemporaryDirectory(prefix="mcp_zf_live_", ignore_cleanup_errors=True) as tmp_str:
            tmp = Path(tmp_str)
            project_dir = tmp / "sample_project"
            project_dir.mkdir()
            (project_dir / "README.md").write_text("# Sample Project\nLive Workers E2E\n", encoding="utf-8")
            (project_dir / "sample_notes.txt").write_text(
                "Workers P2-M2 OK: sample local file read via wss://mcp-code-gateway.\n",
                encoding="utf-8",
            )
            (project_dir / ".env").write_text("SECRET_KEY=must_not_leak\n", encoding="utf-8")

            connector = LocalGatewayConnector(
                project_dir,
                data_dir=tmp / "desktop_data",
                gateway_url=DEFAULT_GATEWAY_URL,
                device_label="P2-M2 Live Test",
            )
            session = await connector.start(ttl_seconds=120)
            try:
                assert connector.agent is not None
                # Wait briefly for WebSocket handshake to reach connected state
                for _ in range(30):
                    if connector.agent.connection_state == "connected":
                        break
                    await asyncio.sleep(0.1)
                assert connector.agent.connection_state == "connected"

                async with create_httpx_async_client(timeout=20.0, follow_redirects=False) as client:
                    # 1. Dynamic client registration
                    redirect_uri = "https://chatgpt.com/connector_platform_oauth_redirect"
                    reg = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/oauth/register",
                        json={"client_name": "P2-M2 E2E Client", "redirect_uris": [redirect_uri]},
                    )
                    assert reg.status_code == 201, reg.text
                    client_id = reg.json()["client_id"]

                    # 2. PKCE authorize GET -> CSRF + tx_id
                    verifier = secrets.token_urlsafe(32)
                    challenge = (
                        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest())
                        .rstrip(b"=")
                        .decode("ascii")
                    )
                    auth_get = await client.get(
                        f"{DEFAULT_GATEWAY_URL}/oauth/authorize",
                        params={
                            "client_id": client_id,
                            "redirect_uri": redirect_uri,
                            "response_type": "code",
                            "code_challenge": challenge,
                            "code_challenge_method": "S256",
                            "scope": "mcp:read",
                            "state": "st_p2m2",
                        },
                    )
                    assert auth_get.status_code == 200
                    tx_match = re.search(r'name="tx_id" value="([^"]+)"', auth_get.text)
                    csrf_match = re.search(r'name="csrf_token" value="([^"]+)"', auth_get.text)
                    assert tx_match and csrf_match
                    tx_id = html_lib.unescape(tx_match.group(1))
                    csrf_token = html_lib.unescape(csrf_match.group(1))

                    # 3. Foreign attacker with wrong pairing code must fail
                    bad_post = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/oauth/authorize",
                        data={
                            "tx_id": tx_id,
                            "csrf_token": csrf_token,
                            "pairing_code": "XXXX-XXXX-XXXX",
                            "consent": "yes",
                            "decision": "approve",
                        },
                    )
                    assert bad_post.status_code in {400, 403}

                    # Fresh authorize tx for legitimate pairing code
                    auth_get2 = await client.get(
                        f"{DEFAULT_GATEWAY_URL}/oauth/authorize",
                        params={
                            "client_id": client_id,
                            "redirect_uri": redirect_uri,
                            "response_type": "code",
                            "code_challenge": challenge,
                            "code_challenge_method": "S256",
                            "scope": "mcp:read",
                            "state": "st_p2m2",
                        },
                    )
                    tx_id2 = html_lib.unescape(re.search(r'name="tx_id" value="([^"]+)"', auth_get2.text).group(1))
                    csrf_token2 = html_lib.unescape(re.search(r'name="csrf_token" value="([^"]+)"', auth_get2.text).group(1))

                    auth_post = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/oauth/authorize",
                        data={
                            "tx_id": tx_id2,
                            "csrf_token": csrf_token2,
                            "pairing_code": session.pairing_code,
                            "consent": "yes",
                            "decision": "approve",
                        },
                    )
                    assert auth_post.status_code == 302, auth_post.text
                    loc = urlparse(auth_post.headers["location"])
                    qs = parse_qs(loc.query)
                    auth_code = qs["code"][0]

                    # 4. Exchange code for Bearer token
                    tok_resp = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/oauth/token",
                        data={
                            "grant_type": "authorization_code",
                            "code": auth_code,
                            "client_id": client_id,
                            "redirect_uri": redirect_uri,
                            "code_verifier": verifier,
                        },
                    )
                    assert tok_resp.status_code == 200, tok_resp.text
                    access_token = tok_resp.json()["access_token"]
                    headers = {"Authorization": f"Bearer {access_token}"}

                    # 5. Unauthenticated /mcp must return 401
                    async with client.stream(
                        "POST",
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
                    ) as unauth:
                        assert unauth.status_code == 401

                    # 6. device_status -> connected
                    status_resp = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 2,
                            "method": "tools/call",
                            "params": {"name": "device_status", "arguments": {}},
                        },
                    )
                    assert status_resp.status_code == 200, status_resp.text
                    assert status_resp.json()["result"]["structuredContent"]["connected"] is True

                    # 7. list_files
                    list_resp = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 3,
                            "method": "tools/call",
                            "params": {"name": "list_files", "arguments": {"path": "."}},
                        },
                    )
                    assert list_resp.status_code == 200, list_resp.text
                    list_res = list_resp.json()["result"]
                    assert list_res["isError"] is False
                    entries = [e["name"] for e in list_res["structuredContent"]["items"]]
                    assert "sample_notes.txt" in entries

                    # 8. read_file sample_notes.txt
                    read_resp = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 4,
                            "method": "tools/call",
                            "params": {"name": "read_file", "arguments": {"path": "sample_notes.txt"}},
                        },
                    )
                    assert read_resp.status_code == 200, read_resp.text
                    read_res = read_resp.json()["result"]
                    assert read_res["isError"] is False
                    assert "Workers P2-M2 OK" in read_res["structuredContent"]["content"]

                    # 9. Secret file .env must be blocked
                    env_resp = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 5,
                            "method": "tools/call",
                            "params": {"name": "read_file", "arguments": {"path": ".env"}},
                        },
                    )
                    assert env_resp.status_code == 200
                    assert env_resp.json()["result"]["isError"] is True
                    assert "must_not_leak" not in env_resp.text

                    # 10. Write tool must be blocked (read-only)
                    write_resp = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 6,
                            "method": "tools/call",
                            "params": {"name": "write_file", "arguments": {"path": "x.txt", "content": "x"}},
                        },
                    )
                    assert write_resp.status_code == 200
                    assert write_resp.json()["result"]["isError"] is True

                # 11. Disconnect + revoke -> token must be rejected
                await connector.stop(revoke=True)
                async with create_httpx_async_client(timeout=10.0) as client:
                    async with client.stream(
                        "POST",
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={"jsonrpc": "2.0", "id": 7, "method": "tools/list"},
                    ) as after_revoke:
                        assert after_revoke.status_code == 401
            finally:
                await connector.stop(revoke=True)

    asyncio.run(exercise())
