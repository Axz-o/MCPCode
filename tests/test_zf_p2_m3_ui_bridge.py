"""P2-M3 tests: DesktopBridge Zero Friction onboarding methods and secret-free status."""
from __future__ import annotations

from pathlib import Path
import tempfile

from mcp_code.service import Service
from mcp_code.store import Store
from mcp_code.ui_bridge import DesktopBridge


def test_desktop_bridge_zf_status_connect_new_code_disconnect(monkeypatch):
    with tempfile.TemporaryDirectory(prefix="mcp_zf_ui_bridge_", ignore_cleanup_errors=True) as tmp_str:
        tmp = Path(tmp_str)
        proj = tmp / "sample_project"
        proj.mkdir()
        (proj / "README.md").write_text("# Sample\n", encoding="utf-8")

        service = Service(Store(tmp / "state.db"))
        pid = int(service.add_project(str(proj), name="sample_project")["id"])
        bridge = DesktopBridge(service)

        try:
            initial = bridge.dispatch("zf_status")
            assert initial["state"] == "disconnected"
            assert initial["read_only"] is True
            assert initial["pairing_code"] is None
            assert initial["mcp_url"].endswith("/mcp")

            class FakeAgent:
                def __init__(self, **kwargs):
                    self.connection_state = "disconnected"
                    self.device_id = "dev_fake123"
                    self.relay_ticket = "secret_ticket_must_not_leak"
                    self._codes = ["AAAA-BBBB-CCCC", "DDDD-EEEE-FFFF"]

                async def start(self):
                    self.connection_state = "connected"

                async def request_pairing_code(self, *, ttl_seconds: int = 300):
                    return {"code": self._codes.pop(0), "expires_in": ttl_seconds}

                async def stop(self):
                    self.connection_state = "disconnected"

                async def disconnect(self):
                    self.connection_state = "disconnected"

            monkeypatch.setattr("mcp_code.ui_bridge.DesktopRelayAgent", FakeAgent)
            monkeypatch.setattr(bridge, "status", lambda: {"state": "running", "port": 8765, "endpoint": "http://127.0.0.1:8765/mcp", "client_seen": False, "error": None})

            connected = bridge.dispatch("zf_connect", {"project_id": pid})
            assert connected["state"] == "connected"
            assert connected["project_id"] == pid
            assert connected["project_name"] == "sample_project"
            assert connected["pairing_code"] == "AAAA-BBBB-CCCC"
            assert connected["read_only"] is True
            assert "secret_ticket_must_not_leak" not in str(connected)

            rotated = bridge.dispatch("zf_new_pairing_code")
            assert rotated["pairing_code"] == "DDDD-EEEE-FFFF"

            disconnected = bridge.dispatch("zf_disconnect", {"revoke": False})
            assert disconnected["state"] == "disconnected"
            assert disconnected["pairing_code"] is None
        finally:
            bridge.close()
