"""Stage 2 tests: Public Streamable HTTP /mcp (device_status only) + OAuth 2.1 / PKCE."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import re
import secrets
import socket
import threading
import time
from urllib.parse import parse_qs, urlparse

import httpx
import jwt
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
import uvicorn

from mcp_code.zero_friction import is_zero_friction_enabled
from mcp_code.zero_friction.gateway import create_gateway_app


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    return verifier, challenge


def _extract_form_tokens(html_body: str) -> tuple[str, str]:
    tx_match = re.search(r'name="tx_id"\s+value="([^"]+)"', html_body)
    csrf_match = re.search(r'name="csrf_token"\s+value="([^"]+)"', html_body)
    assert tx_match and csrf_match
    return tx_match.group(1), csrf_match.group(1)


def _start_gateway(mode: str = "status_only", *, cimd_fetcher=None):
    port = _free_port()
    base = f"http://127.0.0.1:{port}"
    app, runtime = create_gateway_app(
        base,
        hmac_key=secrets.token_bytes(32),
        mode=mode,
        allow_loopback_redirects=True,
        cimd_fetcher=cimd_fetcher,
    )
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error", access_log=False))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(100):
        if server.started:
            break
        time.sleep(0.05)
    assert server.started
    return base, runtime, server, thread


def test_feature_flag_default_disabled(monkeypatch):
    monkeypatch.delenv("MCP_CODE_ZERO_FRICTION", raising=False)
    assert not is_zero_friction_enabled()
    monkeypatch.setenv("MCP_CODE_ZERO_FRICTION", "1")
    assert is_zero_friction_enabled()


def test_stage2_discovery_dcr_pkce_and_device_status_mcp():
    base, runtime, server, thread = _start_gateway("status_only")
    try:
        # Register a fake online device in relay hub so device_status reflects real hub state.
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

        priv = Ed25519PrivateKey.generate()
        pub_b64 = base64.urlsafe_b64encode(priv.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)).rstrip(b"=").decode()
        ch = runtime.relay.issue_challenge("dev_stage2_1")
        sig = base64.urlsafe_b64encode(priv.sign(f"mcp-zf-register:dev_stage2_1:{ch['nonce']}".encode())).rstrip(b"=").decode()
        runtime.relay.register_device(device_id="dev_stage2_1", public_key_b64=pub_b64, nonce=ch["nonce"], signature_b64=sig, label="Stage2 Box")
        pairing = runtime.pairing.create_code("dev_stage2_1", label="Stage2 Box")

        async def exercise():
            async with httpx.AsyncClient(base_url=base) as client:
                # 1. Unauthenticated /mcp returns 401 + WWW-Authenticate pointing to PRM.
                unauth = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
                assert unauth.status_code == 401
                assert f'{base}/.well-known/oauth-protected-resource' in unauth.headers["www-authenticate"]

                # 2. Bad Origin gets 403 Forbidden.
                bad_origin = await client.post("/mcp", headers={"Origin": "https://evil.example"}, json={})
                assert bad_origin.status_code == 403

                # 3. PRM + AS metadata + JWKS.
                prm = (await client.get("/.well-known/oauth-protected-resource")).json()
                assert prm["resource"] == f"{base}/mcp"
                assert prm["authorization_servers"] == [base]
                as_meta = (await client.get("/.well-known/oauth-authorization-server")).json()
                assert as_meta["issuer"] == base
                assert as_meta["authorization_response_iss_parameter_supported"] is True
                assert as_meta["code_challenge_methods_supported"] == ["S256"]
                assert as_meta["client_id_metadata_document_supported"] is True
                jwks = (await client.get("/.well-known/jwks.json")).json()
                assert jwks["keys"][0]["alg"] == "EdDSA"

                # 4. DCR client registration (rejected for bad redirect, allowed for ChatGPT/loopback).
                bad_dcr = await client.post("/oauth/register", json={"redirect_uris": ["https://evil.example/cb"]})
                assert bad_dcr.status_code == 400
                redirect_uri = "http://127.0.0.1:4444/callback"
                dcr = await client.post("/oauth/register", json={"redirect_uris": [redirect_uri], "token_endpoint_auth_method": "none"})
                assert dcr.status_code == 201
                client_id = dcr.json()["client_id"]

                # 5. Authorize + PKCE S256 + RFC 9207 iss + pairing code + consent.
                verifier, challenge = _pkce_pair()
                auth_page = await client.get(
                    "/oauth/authorize",
                    params={
                        "client_id": client_id,
                        "redirect_uri": redirect_uri,
                        "response_type": "code",
                        "code_challenge": challenge,
                        "code_challenge_method": "S256",
                        "resource": f"{base}/mcp",
                        "state": "st_123",
                    },
                )
                assert auth_page.status_code == 200
                tx_id, csrf = _extract_form_tokens(auth_page.text)
                done = await client.post(
                    "/oauth/authorize",
                    data={"tx_id": tx_id, "csrf_token": csrf, "pairing_code": pairing["code"], "consent": "yes", "decision": "approve"},
                    follow_redirects=False,
                )
                assert done.status_code == 302
                cb = urlparse(done.headers["location"])
                q = parse_qs(cb.query)
                assert q["iss"] == [base]
                assert q["state"] == ["st_123"]
                auth_code = q["code"][0]

                # Negative: wrong PKCE verifier fails.
                wrong_pkce = await client.post(
                    "/oauth/token",
                    data={
                        "grant_type": "authorization_code",
                        "code": auth_code,
                        "client_id": client_id,
                        "redirect_uri": redirect_uri,
                        "code_verifier": "x" * 50,
                        "resource": f"{base}/mcp",
                    },
                )
                assert wrong_pkce.status_code == 400

                # Negative: auth code replay fails after single consume above (code was consumed when validating PKCE!).
                replay = await client.post(
                    "/oauth/token",
                    data={
                        "grant_type": "authorization_code",
                        "code": auth_code,
                        "client_id": client_id,
                        "redirect_uri": redirect_uri,
                        "code_verifier": verifier,
                    },
                )
                assert replay.status_code == 400

                # Re-run authorize cleanly for happy token exchange.
                p2 = runtime.pairing.create_code("dev_stage2_1", label="Stage2 Box")
                ap2 = await client.get(
                    "/oauth/authorize",
                    params={
                        "client_id": client_id,
                        "redirect_uri": redirect_uri,
                        "response_type": "code",
                        "code_challenge": challenge,
                        "code_challenge_method": "S256",
                        "resource": f"{base}/mcp",
                    },
                )
                tx2, csrf2 = _extract_form_tokens(ap2.text)
                d2 = await client.post(
                    "/oauth/authorize",
                    data={"tx_id": tx2, "csrf_token": csrf2, "pairing_code": p2["code"], "consent": "yes"},
                    follow_redirects=False,
                )
                code2 = parse_qs(urlparse(d2.headers["location"]).query)["code"][0]
                tok_resp = await client.post(
                    "/oauth/token",
                    data={
                        "grant_type": "authorization_code",
                        "code": code2,
                        "client_id": client_id,
                        "redirect_uri": redirect_uri,
                        "code_verifier": verifier,
                        "resource": f"{base}/mcp",
                    },
                )
                assert tok_resp.status_code == 200
                access_token = tok_resp.json()["access_token"]
                claims = jwt.decode(access_token, options={"verify_signature": False})
                assert claims["aud"] == f"{base}/mcp"
                assert claims["iss"] == base

                # Negative: tampered JWT rejected with 401.
                tampered = access_token[:-4] + ("AAAA" if not access_token.endswith("AAAA") else "BBBB")
                assert (await client.post("/mcp", headers={"Authorization": f"Bearer {tampered}"}, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})).status_code == 401

            # 6. Connect real mcp 1.30.0 streamable_http_client and call device_status ONLY.
            async with httpx.AsyncClient(headers={"Authorization": f"Bearer {access_token}"}) as mcp_http:
                async with streamable_http_client(f"{base}/mcp", http_client=mcp_http) as (r, w, _):
                    async with ClientSession(r, w) as session:
                        await session.initialize()
                        tools = await session.list_tools()
                        assert [t.name for t in tools.tools] == ["device_status"]
                        res = await session.call_tool("device_status", {})
                        assert not res.isError
                        assert res.structuredContent["connected"] is True
                        assert res.structuredContent["mode"] == "read_only_poc"

            # Negative: calling any write tool returns error.
            async with httpx.AsyncClient(base_url=base, headers={"Authorization": f"Bearer {access_token}"}) as client:
                bad_tool = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 99, "method": "tools/call", "params": {"name": "write_file", "arguments": {}}})
                assert "error" in bad_tool.json()

        asyncio.run(exercise())
    finally:
        server.should_exit = True
        thread.join(timeout=5)


def test_stage2_cimd_client_id_supported():
    cimd_url = "https://chatgpt.com/oauth/client.json"
    cb_url = "https://chatgpt.com/connector_platform_oauth_redirect"
    base, runtime, server, thread = _start_gateway(
        "status_only",
        cimd_fetcher=lambda cid: {
            "client_id": cimd_url,
            "client_name": "ChatGPT",
            "redirect_uris": [cb_url],
        },
    )
    try:
        pairing = runtime.pairing.create_code("dev_cimd", label="CIMD Box")

        async def exercise():
            _, challenge = _pkce_pair()
            async with httpx.AsyncClient(base_url=base) as client:
                resp = await client.get(
                    "/oauth/authorize",
                    params={
                        "client_id": cimd_url,
                        "redirect_uri": cb_url,
                        "response_type": "code",
                        "code_challenge": challenge,
                        "code_challenge_method": "S256",
                        "state": "cimd_s",
                    },
                )
                assert resp.status_code == 200
                tx, csrf = _extract_form_tokens(resp.text)
                done = await client.post(
                    "/oauth/authorize",
                    data={"tx_id": tx, "csrf_token": csrf, "pairing_code": pairing["code"], "consent": "yes"},
                    follow_redirects=False,
                )
                assert done.status_code == 302
                assert done.headers["location"].startswith(cb_url)

        asyncio.run(exercise())
    finally:
        server.should_exit = True
        thread.join(timeout=5)
