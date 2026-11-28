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


def test_zf_connect_falls_back_when_default_port_is_occupied(monkeypatch, tmp_path):
    project = tmp_path / "project"
    project.mkdir()
    service = Service(Store(tmp_path / "state.db"))
    project_id = int(service.add_project(str(project))["id"])
    bridge = DesktopBridge(service)
    started_ports: list[int] = []

    class FakeAgent:
        connection_state = "connected"
        allow_staged_writes = False

        def __init__(self, **kwargs):
            self.allow_staged_writes = bool(kwargs.get("allow_staged_writes"))

        async def start(self):
            return None

        async def request_pairing_code(self, *, ttl_seconds: int = 300):
            return {"code": "AAAA-BBBB-CCCC", "expires_in": ttl_seconds}

        async def stop(self):
            return None

        async def disconnect(self):
            return None

    def fake_start_mcp(port: int):
        started_ports.append(port)
        if port == 8765:
            raise RuntimeError("Local port 8765 is unavailable")
        return {
            "state": "running",
            "port": port,
            "endpoint": f"http://127.0.0.1:{port}/mcp",
            "client_seen": False,
            "error": None,
        }

    monkeypatch.setattr("mcp_code.ui_bridge.DesktopRelayAgent", FakeAgent)
    monkeypatch.setattr(bridge, "status", lambda: {
        "state": "stopped", "port": None, "endpoint": None,
        "client_seen": False, "error": None,
    })
    monkeypatch.setattr(bridge, "start_mcp", fake_start_mcp)

    try:
        result = bridge.zf_connect(project_id)
        assert result["pairing_code"] == "AAAA-BBBB-CCCC"
        assert started_ports[0] == 8765
        assert started_ports[1] != 8765
        assert 1024 <= started_ports[1] <= 65535
    finally:
        bridge.close()


def test_zf_auto_resumes_after_restart_and_transient_error_but_never_after_revoke(monkeypatch, tmp_path):
    project = tmp_path / "project"
    project.mkdir()
    service = Service(Store(tmp_path / "state.db"))
    project_id = int(service.add_project(str(project))["id"])

    from mcp_code.zero_friction.desktop_agent import SecretStore

    class FakeAgent:
        allow_staged_writes = False
        revoked_mode = False
        transient_mode = False

        def __init__(self, **kwargs):
            self.secret_store = SecretStore(kwargs["secret_store_path"])
            self.allow_staged_writes = bool(kwargs.get("allow_staged_writes"))
            self.connection_state = "disconnected"

        async def start(self, *, allow_transient_reconnect: bool = False):
            if FakeAgent.revoked_mode:
                self.secret_store.delete("zf_relay_ticket")
                self.connection_state = "disconnected"
                raise RuntimeError("relay_device_revoked")
            if FakeAgent.transient_mode and allow_transient_reconnect:
                self.connection_state = "reconnecting"
                return None
            self.secret_store.set("zf_relay_ticket", "valid-ticket-123")
            self.connection_state = "connected"

        async def request_pairing_code(self, *, ttl_seconds: int = 300):
            return {"code": "AAAA-BBBB-CCCC", "expires_in": ttl_seconds}

        async def stop(self):
            self.connection_state = "disconnected"

        async def disconnect(self):
            self.secret_store.delete("zf_relay_ticket")
            self.connection_state = "disconnected"

    monkeypatch.setattr("mcp_code.ui_bridge.DesktopRelayAgent", FakeAgent)
    monkeypatch.setattr("mcp_code.ui_bridge.DesktopBridge.start_mcp", lambda self, port: {
        "state": "running", "port": port, "endpoint": f"http://127.0.0.1:{port}/mcp",
        "client_seen": False, "error": None,
    })

    # 1. Connect, then simulate app restart via close() -> new DesktopBridge auto-resumes!
    b1 = DesktopBridge(service)
    try:
        connected = b1.zf_connect(project_id, allow_staged_writes=False)
        assert connected["state"] == "connected"
    finally:
        b1.close()

    b2 = DesktopBridge(service)
    try:
        resumed = b2.zf_status()
        assert resumed["state"] == "connected"
        assert resumed["project_id"] == project_id
    finally:
        b2.close()

    # 2. Transient error on restart -> enters 'reconnecting' (not stuck 'disconnected')
    FakeAgent.transient_mode = True
    b3 = DesktopBridge(service)
    try:
        reconnecting = b3.zf_status()
        assert reconnecting["state"] == "reconnecting"
    finally:
        FakeAgent.transient_mode = False
        b3.close()

    # 3. Revoked device on Gateway -> clears persisted session and MUST NOT auto-reconnect
    FakeAgent.revoked_mode = True
    b4 = DesktopBridge(service)
    try:
        revoked = b4.zf_status()
        assert revoked["state"] in {"disconnected", "error"}
        sec = SecretStore(tmp_path / "zf_secrets.dpapi")
        assert sec.get("zf_auto_reconnect") is None
    finally:
        FakeAgent.revoked_mode = False
        b4.close()

    b5 = DesktopBridge(service)
    try:
        after_revoke = b5.zf_status()
        assert after_revoke["state"] == "disconnected"
    finally:
        b5.close()
