"""Stage 6 Live Public HTTPS E2E test over real cloudflared.exe Quick Tunnel (*.trycloudflare.com)."""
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
import pytest
import uvicorn

from mcp_code.server import create_server
from mcp_code.service import Service
from mcp_code.store import Store
from mcp_code.zero_friction.desktop_agent import DesktopRelayAgent
from mcp_code.zero_friction.gateway import create_gateway_app
from mcp_code.zero_friction.run_poc import DEFAULT_CLOUDFLARED_PATH, start_trycloudflare_tunnel
from mcp_code.zero_friction.tls import create_httpx_async_client


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


async def _wait_for_public_healthz(public_url: str, timeout_s: float = 30.0) -> None:
    deadline = time.monotonic() + timeout_s
    last_err = None
    while time.monotonic() < deadline:
        try:
            async with create_httpx_async_client(timeout=5.0) as c:
                r = await c.get(f"{public_url}/healthz")
                if r.status_code == 200 and r.json().get("ok") is True:
                    return
        except Exception as exc:
            last_err = exc
        await asyncio.sleep(0.8)
    raise RuntimeError(f"Public tunnel {public_url} did not become healthy in time: {last_err}")


async def _public_oauth_pair(public_url: str, pairing_code: str, *, state: str) -> dict[str, str]:
    cb = "https://platform.openai.com/oauth_test_cb"
    async with create_httpx_async_client(base_url=public_url, timeout=15.0) as client:
        dcr = await client.post("/oauth/register", json={"redirect_uris": [cb], "token_endpoint_auth_method": "none"})
        assert dcr.status_code == 201
        client_id = dcr.json()["client_id"]
        verifier = secrets.token_urlsafe(48)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
        auth_get = await client.get(
            "/oauth/authorize",
            params={
                "client_id": client_id,
                "redirect_uri": cb,
                "response_type": "code",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "resource": f"{public_url}/mcp",
                "state": state,
            },
        )
        assert auth_get.status_code == 200
        tx_id = re.search(r'name="tx_id"\s+value="([^"]+)"', auth_get.text).group(1)
        csrf = re.search(r'name="csrf_token"\s+value="([^"]+)"', auth_get.text).group(1)
        post_resp = await client.post(
            "/oauth/authorize",
            data={"tx_id": tx_id, "csrf_token": csrf, "pairing_code": pairing_code, "consent": "yes"},
            follow_redirects=False,
        )
        assert post_resp.status_code == 302
        q = parse_qs(urlparse(post_resp.headers["location"]).query)
        assert q["iss"] == [public_url]
        auth_code = q["code"][0]
        tok_resp = await client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": auth_code,
                "client_id": client_id,
                "redirect_uri": cb,
                "code_verifier": verifier,
                "resource": f"{public_url}/mcp",
            },
        )
        assert tok_resp.status_code == 200
        tok_json = tok_resp.json()
        return {
            "client_id": client_id,
            "access_token": tok_json["access_token"],
            "refresh_token": tok_json["refresh_token"],
        }


@pytest.mark.skipif(not DEFAULT_CLOUDFLARED_PATH.is_file(), reason="cloudflared.exe binary unavailable")
def test_stage6_live_public_https_e2e_and_negative_suite(caplog):
    with tempfile.TemporaryDirectory(prefix="mcp_zf_s6_", ignore_cleanup_errors=True) as tmp_str:
        tmp = Path(tmp_str)
        dir_a = tmp / "sample_project_a"
        dir_b = tmp / "sample_project_b"
        dir_a.mkdir()
        dir_b.mkdir()
        marker_a = "DEVICE_A_SAMPLE_PROOF_91827"
        marker_b = "DEVICE_B_ISOLATED_FILE_44510"
        (dir_a / "sample_notes.txt").write_text(f"Public HTTPS E2E Target\n{marker_a}\n", encoding="utf-8")
        (dir_b / "other_notes.txt").write_text(f"Foreign Device Project\n{marker_b}\n", encoding="utf-8")

        service = Service(Store(tmp / "state.db"))
        pid_a = service.add_project(str(dir_a), name="sample_a")["id"]
        pid_b = service.add_project(str(dir_b), name="sample_b")["id"]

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
        gw_app, runtime = create_gateway_app(
            f"http://127.0.0.1:{gw_port}",
            hmac_key=secrets.token_bytes(32),
            mode="readonly_files",
            poll_wait_seconds=6.0,
            device_stale_seconds=20.0,
        )
        gw_srv = uvicorn.Server(uvicorn.Config(gw_app, host="127.0.0.1", port=gw_port, log_level="error", access_log=False))
        gw_thread = threading.Thread(target=gw_srv.run, daemon=True)
        gw_thread.start()
        for _ in range(100):
            if gw_srv.started:
                break
            time.sleep(0.05)
        assert gw_srv.started

        tunnel_proc = None
        try:
            tunnel_proc, public_url = start_trycloudflare_tunnel(f"http://127.0.0.1:{gw_port}", timeout_s=30.0)
            runtime.set_public_base_url(public_url)
            print(f"\n[Stage 6 Live Public HTTPS Endpoint] {public_url}/mcp")

            async def exercise():
                await _wait_for_public_healthz(public_url)

                agent_a = DesktopRelayAgent(
                    gateway_url=public_url,
                    secret_store_path=tmp / "dpapi_a.bin",
                    bound_project_id=pid_a,
                    local_mcp_url=f"http://127.0.0.1:{local_port}/mcp",
                    local_mcp_token=local_token,
                    device_label="Sample Device A",
                    poll_wait_seconds=5.0,
                )
                agent_b = DesktopRelayAgent(
                    gateway_url=public_url,
                    secret_store_path=tmp / "dpapi_b.bin",
                    bound_project_id=pid_b,
                    local_mcp_url=f"http://127.0.0.1:{local_port}/mcp",
                    local_mcp_token=local_token,
                    device_label="Sample Device B",
                    poll_wait_seconds=5.0,
                )
                await agent_a.start()
                await agent_b.start()
                try:
                    # 1. Pair User A <-> Device A over live public HTTPS and read sample_notes.txt.
                    code_a_resp = await agent_a.request_pairing_code(ttl_seconds=300)
                    code_a = code_a_resp["code"]
                    tokens_a = await _public_oauth_pair(public_url, code_a, state="e2e_a")

                    async with create_httpx_async_client(headers={"Authorization": f"Bearer {tokens_a['access_token']}"}, timeout=20.0) as http_a:
                        async with streamable_http_client(f"{public_url}/mcp", http_client=http_a) as (r, w, _):
                            async with ClientSession(r, w) as session_a:
                                await session_a.initialize()
                                st = await session_a.call_tool("device_status", {})
                                assert not st.isError and st.structuredContent["connected"] is True
                                lf = await session_a.call_tool("list_files", {"path": "."})
                                assert not lf.isError
                                assert any(x["name"] == "sample_notes.txt" for x in lf.structuredContent["items"])
                                rf = await session_a.call_tool("read_file", {"path": "sample_notes.txt"})
                                assert not rf.isError
                                assert marker_a in rf.structuredContent["content"]

                    # 2. Negative: Pairing code replay over public HTTPS is rejected (HTTP 400 + no code issued).
                    cb = "https://platform.openai.com/oauth_test_cb"
                    async with create_httpx_async_client(base_url=public_url, timeout=15.0) as pub:
                        cid_r = (await pub.post("/oauth/register", json={"redirect_uris": [cb]})).json()["client_id"]
                        _, ch_r = (secrets.token_urlsafe(48), "B" * 44)
                        g_rep = await pub.get("/oauth/authorize", params={"client_id": cid_r, "redirect_uri": cb, "response_type": "code", "code_challenge": ch_r, "code_challenge_method": "S256"})
                        tx_rep = re.search(r'name="tx_id"\s+value="([^"]+)"', g_rep.text).group(1)
                        cs_rep = re.search(r'name="csrf_token"\s+value="([^"]+)"', g_rep.text).group(1)
                        p_rep = await pub.post("/oauth/authorize", data={"tx_id": tx_rep, "csrf_token": cs_rep, "pairing_code": code_a, "consent": "yes"}, follow_redirects=False)
                        assert p_rep.status_code == 400
                        assert "already used" in p_rep.text.lower()

                    # 3. Negative: Expired pairing code rejected over public HTTPS.
                    exp_code_resp = await agent_a.request_pairing_code(ttl_seconds=1)
                    await asyncio.sleep(1.3)
                    async with create_httpx_async_client(base_url=public_url, timeout=15.0) as pub:
                        g_exp = await pub.get("/oauth/authorize", params={"client_id": cid_r, "redirect_uri": cb, "response_type": "code", "code_challenge": ch_r, "code_challenge_method": "S256"})
                        tx_exp = re.search(r'name="tx_id"\s+value="([^"]+)"', g_exp.text).group(1)
                        cs_exp = re.search(r'name="csrf_token"\s+value="([^"]+)"', g_exp.text).group(1)
                        p_exp = await pub.post("/oauth/authorize", data={"tx_id": tx_exp, "csrf_token": cs_exp, "pairing_code": exp_code_resp["code"], "consent": "yes"}, follow_redirects=False)
                        assert p_exp.status_code == 400
                        assert "expired" in p_exp.text.lower()

                    # 4. Negative: Foreign User B paired ONLY with Device B CANNOT read Device A's sample_notes.txt.
                    code_b = (await agent_b.request_pairing_code(ttl_seconds=300))["code"]
                    tokens_b = await _public_oauth_pair(public_url, code_b, state="e2e_b")
                    async with create_httpx_async_client(headers={"Authorization": f"Bearer {tokens_b['access_token']}"}, timeout=20.0) as http_b:
                        async with streamable_http_client(f"{public_url}/mcp", http_client=http_b) as (rb, wb, _):
                            async with ClientSession(rb, wb) as session_b:
                                await session_b.initialize()
                                read_a_as_b = await session_b.call_tool("read_file", {"path": "sample_notes.txt"})
                                assert read_a_as_b.isError
                                assert marker_a not in read_a_as_b.content[0].text
                                read_b_own = await session_b.call_tool("read_file", {"path": "other_notes.txt"})
                                assert not read_b_own.isError and marker_b in read_b_own.structuredContent["content"]

                    # 5. Negative: Offline Device A returns offline error gracefully via public HTTPS.
                    await agent_a.stop()
                    runtime.relay.mark_offline_for_test(agent_a.device_id)
                    async with create_httpx_async_client(headers={"Authorization": f"Bearer {tokens_a['access_token']}"}, timeout=20.0) as http_a:
                        async with streamable_http_client(f"{public_url}/mcp", http_client=http_a) as (ro, wo, _):
                            async with ClientSession(ro, wo) as sess_off:
                                await sess_off.initialize()
                                off_res = await sess_off.call_tool("read_file", {"path": "sample_notes.txt"})
                                assert off_res.isError
                                assert "offline" in off_res.content[0].text.lower()

                    # 6. Disconnect Device B -> immediate revocation (401 on Bearer /mcp and invalid refresh token).
                    await agent_b.disconnect()
                    async with create_httpx_async_client(base_url=public_url, timeout=15.0) as pub:
                        rev_call = await pub.post(
                            "/mcp",
                            headers={"Authorization": f"Bearer {tokens_b['access_token']}"},
                            json={"jsonrpc": "2.0", "id": 11, "method": "tools/list"},
                        )
                        assert rev_call.status_code == 401
                        rev_ref = await pub.post(
                            "/oauth/token",
                            data={"grant_type": "refresh_token", "refresh_token": tokens_b["refresh_token"], "client_id": tokens_b["client_id"]},
                        )
                        assert rev_ref.status_code == 400

                    # Explicit /oauth/revoke on User A's refresh token invalidates User A too.
                    async with create_httpx_async_client(base_url=public_url, timeout=15.0) as pub:
                        r_ok = await pub.post("/oauth/revoke", data={"token": tokens_a["refresh_token"]})
                        assert r_ok.status_code == 200
                        call_after_rev = await pub.post(
                            "/mcp",
                            headers={"Authorization": f"Bearer {tokens_a['access_token']}"},
                            json={"jsonrpc": "2.0", "id": 12, "method": "tools/list"},
                        )
                        assert call_after_rev.status_code == 401
                    return code_a, code_b
                finally:
                    await agent_a.stop()
                    await agent_b.stop()

            with caplog.at_level(logging.INFO, logger="mcp_code.zero_friction.meta"):
                code_a, code_b = asyncio.run(exercise())

            serialized_logs = repr(runtime.logger.snapshot()) + caplog.text
            for secret_val in (marker_a, marker_b, code_a, code_b, "sample_notes.txt", str(dir_a)):
                assert secret_val not in serialized_logs
        finally:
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
