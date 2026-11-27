"""Stage 3 tests: Outbound desktop relay, DPAPI key storage, reconnect rotation, and 2-device isolation."""
from __future__ import annotations

import asyncio
import base64
import secrets
import sys
import tempfile
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
import httpx

from mcp_code.zero_friction.desktop_agent import DesktopRelayAgent
from mcp_code.zero_friction.gateway import create_gateway_app
from mcp_code.zero_friction.oauth import Grant


def test_stage3_dpapi_and_relay_isolation_and_reconnect():
    async def exercise():
        with tempfile.TemporaryDirectory(prefix="mcp_zf_s3_") as tmp_str:
            tmp = Path(tmp_str)
            app, runtime = create_gateway_app(
                "http://127.0.0.1:8799",
                hmac_key=secrets.token_bytes(32),
                mode="readonly_files",
                allow_loopback_redirects=True,
                poll_wait_seconds=1.0,
                device_stale_seconds=5.0,
            )

            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8799") as client_a, httpx.AsyncClient(
                transport=transport, base_url="http://127.0.0.1:8799"
            ) as client_b:

                async def exec_a(tool, args):
                    return {"isError": False, "data": {"source": "DEVICE_A", "tool": tool}}

                async def exec_b(tool, args):
                    return {"isError": False, "data": {"source": "DEVICE_B", "tool": tool}}

                secret_path_a = tmp / "dev_a.dpapi"
                agent_a = DesktopRelayAgent(
                    gateway_url="http://127.0.0.1:8799",
                    secret_store_path=secret_path_a,
                    local_executor=exec_a,
                    device_label="Device A",
                    poll_wait_seconds=0.5,
                    http_client=client_a,
                )
                agent_b = DesktopRelayAgent(
                    gateway_url="http://127.0.0.1:8799",
                    secret_store_path=tmp / "dev_b.dpapi",
                    local_executor=exec_b,
                    device_label="Device B",
                    poll_wait_seconds=0.5,
                    http_client=client_b,
                )

                await agent_a.connect_once()
                await agent_b.connect_once()
                first_ticket_a = agent_a.relay_ticket
                assert first_ticket_a is not None

                # Verify Windows DPAPI encrypted disk bytes do NOT contain raw device_id or ticket plaintext.
                raw_disk = secret_path_a.read_bytes()
                if sys.platform == "win32":
                    assert agent_a.device_id.encode("utf-8") not in raw_disk
                    assert first_ticket_a.encode("utf-8") not in raw_disk

                # 2. Impersonation with same device_id but attacker Ed25519 key MUST fail with 403 device_key_mismatch.
                attacker_key = Ed25519PrivateKey.generate()
                attacker_pub = base64.urlsafe_b64encode(attacker_key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)).rstrip(b"=").decode()
                ch = (await client_a.post("/relay/challenge", json={"device_id": agent_a.device_id})).json()
                bad_sig = base64.urlsafe_b64encode(attacker_key.sign(f"mcp-zf-register:{agent_a.device_id}:{ch['nonce']}".encode())).rstrip(b"=").decode()
                imp_resp = await client_a.post(
                    "/relay/register",
                    json={
                        "device_id": agent_a.device_id,
                        "public_key_b64": attacker_pub,
                        "nonce": ch["nonce"],
                        "signature_b64": bad_sig,
                    },
                )
                assert imp_resp.status_code == 403
                assert imp_resp.json()["error"] == "device_key_mismatch"

                # 3. Reconnect rotates ticket and supersedes prior poller channel.
                await agent_a.connect_once()
                second_ticket_a = agent_a.relay_ticket
                assert second_ticket_a != first_ticket_a
                stale_poll = await client_a.post(
                    "/relay/poll",
                    json={"device_id": agent_a.device_id, "relay_ticket": first_ticket_a, "wait_seconds": 0.2},
                )
                assert stale_poll.status_code == 401

                # 4. Strict server-side binding separation between Device A and Device B.
                grant_a = Grant(grant_id="gr_a", user_sub="usr_a", device_id=agent_a.device_id, scope="mcp:read", client_id="c1", active=True)
                grant_b = Grant(grant_id="gr_b", user_sub="usr_b", device_id=agent_b.device_id, scope="mcp:read", client_id="c2", active=True)

                await agent_a.start()
                await agent_b.start()
                try:
                    # Even if User B spoofs a device_id field inside arguments, RelayHub routes ONLY to grant_b.device_id.
                    res_a = await runtime.relay.dispatch(grant_a, "list_files", {"path": ".", "device_id": agent_b.device_id})
                    res_b = await runtime.relay.dispatch(grant_b, "list_files", {"path": ".", "device_id": agent_a.device_id})
                    assert res_a["data"]["source"] == "DEVICE_A"
                    assert res_b["data"]["source"] == "DEVICE_B"
                finally:
                    await agent_a.stop()
                    await agent_b.stop()

                # 5. Offline device returns explicit DeviceOfflineError cleanly.
                runtime.relay.mark_offline_for_test(agent_a.device_id)
                try:
                    await runtime.relay.dispatch(grant_a, "list_files", {"path": "."})
                    assert False, "Expected DeviceOfflineError"
                except Exception as exc:
                    assert getattr(exc, "code", None) == "device_offline"

    asyncio.run(exercise())
