"""P2-M8 tests: Gateway staged writes with mandatory local approval/rejection and default read-only mode."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import html as html_lib
from pathlib import Path
import re
import secrets
import tempfile
from urllib.parse import parse_qs, urlparse

from mcp_code.service import Service
from mcp_code.store import Store
from mcp_code.zero_friction import (
    DEFAULT_GATEWAY_URL,
    DesktopRelayAgent,
    LocalGatewayConnector,
    create_httpx_async_client,
)


def test_desktop_agent_defaults_to_read_only():
    with tempfile.TemporaryDirectory(prefix="mcp_zf_ro_default_") as tmp_str:
        agent = DesktopRelayAgent(
            gateway_url=DEFAULT_GATEWAY_URL,
            secret_store_path=Path(tmp_str) / "secrets.dpapi",
        )
        assert agent.allow_staged_writes is False
        res = asyncio.run(agent._call_local_mcp("write_file", {"path": "x.txt", "content": "hi"}))
        assert res["isError"] is True
        assert "read-only" in res["error"].lower()


def test_live_gateway_staged_write_approve_and_reject():
    async def exercise():
        with tempfile.TemporaryDirectory(prefix="mcp_zf_p2_m8_", ignore_cleanup_errors=True) as tmp_str:
            tmp = Path(tmp_str)
            project_dir = tmp / "sample_project"
            project_dir.mkdir()
            notes_path = project_dir / "notes.txt"
            notes_path.write_text("original\n", encoding="utf-8")

            connector = LocalGatewayConnector(
                project_dir,
                data_dir=tmp / "desktop_data",
                gateway_url=DEFAULT_GATEWAY_URL,
                device_label="P2-M8 Staged Write Test",
                allow_staged_writes=True,
            )
            session = await connector.start(ttl_seconds=120)
            try:
                assert connector.agent is not None
                for _ in range(30):
                    if connector.agent.connection_state == "connected":
                        break
                    await asyncio.sleep(0.1)
                assert connector.agent.connection_state == "connected"

                async with create_httpx_async_client(timeout=20.0, follow_redirects=False) as client:
                    redirect_uri = "https://chatgpt.com/connector_platform_oauth_redirect"
                    reg = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/oauth/register",
                        json={"client_name": "P2-M8 Client", "redirect_uris": [redirect_uri]},
                    )
                    assert reg.status_code == 201
                    client_id = reg.json()["client_id"]
                    verifier = secrets.token_urlsafe(32)
                    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")

                    auth_get = await client.get(
                        f"{DEFAULT_GATEWAY_URL}/oauth/authorize",
                        params={
                            "response_type": "code",
                            "client_id": client_id,
                            "redirect_uri": redirect_uri,
                            "code_challenge": challenge,
                            "code_challenge_method": "S256",
                            "scope": "mcp:read",
                        },
                    )
                    assert auth_get.status_code == 200
                    tx_id = re.search(r'name="tx_id" value="([^"]+)"', auth_get.text).group(1)
                    csrf = html_lib.unescape(re.search(r'name="csrf_token" value="([^"]+)"', auth_get.text).group(1))
                    auth_post = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/oauth/authorize",
                        data={
                            "tx_id": tx_id,
                            "csrf_token": csrf,
                            "pairing_code": session.pairing_code,
                            "consent": "yes",
                            "decision": "approve",
                        },
                    )
                    assert auth_post.status_code == 302
                    auth_code = parse_qs(urlparse(auth_post.headers["location"]).query)["code"][0]

                    tok = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/oauth/token",
                        data={
                            "grant_type": "authorization_code",
                            "code": auth_code,
                            "client_id": client_id,
                            "redirect_uri": redirect_uri,
                            "code_verifier": verifier,
                        },
                    )
                    assert tok.status_code == 200
                    access_token = tok.json()["access_token"]
                    headers = {"Authorization": f"Bearer {access_token}"}

                    # 1. Propose write_file -> staged as pending, disk MUST remain untouched!
                    w1 = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 1,
                            "method": "tools/call",
                            "params": {"name": "write_file", "arguments": {"path": "notes.txt", "content": "rejected_text\n"}},
                        },
                    )
                    assert w1.status_code == 200
                    res1 = w1.json()["result"]
                    assert res1["isError"] is False
                    change1_id = int(res1["structuredContent"].get("change_id") or res1["structuredContent"]["id"])
                    assert res1["structuredContent"]["status"] in {"pending", "pending_local_approval"}
                    assert notes_path.read_text(encoding="utf-8") == "original\n"

                    # 2. Local reject -> disk still untouched
                    svc = Service(Store(tmp / "desktop_data" / "state.db"))
                    svc.reject(change1_id)
                    assert notes_path.read_text(encoding="utf-8") == "original\n"

                    # 3. Propose second write_file -> local approve -> disk updated!
                    w2 = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 2,
                            "method": "tools/call",
                            "params": {"name": "write_file", "arguments": {"path": "notes.txt", "content": "approved_text\n"}},
                        },
                    )
                    assert w2.status_code == 200
                    res2 = w2.json()["result"]
                    assert res2["isError"] is False
                    change2_id = int(res2["structuredContent"].get("change_id") or res2["structuredContent"]["id"])
                    assert notes_path.read_text(encoding="utf-8") == "original\n"

                    svc.approve(change2_id)
                    assert notes_path.read_text(encoding="utf-8") == "approved_text\n"

                    # 4. In-app MCP chat bridge: enqueue command in desktop app -> read_app_chat -> reply_app_chat
                    proj_id = int(svc.list_projects()[0]["id"])
                    queued = svc.store.enqueue_mico_command(proj_id, "hej z apki")
                    cmd_id = str(queued["command"]["id"])

                    chat_read = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "read_app_chat", "arguments": {"limit": 10}}},
                    )
                    assert chat_read.status_code == 200
                    cr_res = chat_read.json()["result"]
                    assert cr_res["isError"] is False
                    pending = cr_res["structuredContent"]["pending_commands"]
                    assert any(c["command_id"] == cmd_id and c["text"] == "hej z apki" for c in pending)

                    chat_reply = await client.post(
                        f"{DEFAULT_GATEWAY_URL}/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 4,
                            "method": "tools/call",
                            "params": {"name": "reply_app_chat", "arguments": {"command_id": cmd_id, "text": "Hej! Odebralem wiadomosc z apki."}},
                        },
                    )
                    assert chat_reply.status_code == 200
                    rep_res = chat_reply.json()["result"]
                    assert rep_res["isError"] is False
                    assert rep_res["structuredContent"]["status"] == "completed"
                    cmds = svc.store.list_mico_commands(proj_id)
                    assert any(c["id"] == cmd_id and c["status"] == "completed" for c in cmds)
            finally:
                await connector.stop(revoke=True)

    asyncio.run(exercise())
