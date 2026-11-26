import json
import os
import socket
import subprocess
import sys

import httpx
import pytest

from mcp_code.service import PolicyError, Service
from mcp_code.store import Store
from mcp_code.ui_bridge import DesktopBridge


def test_bridge_uses_service_and_does_not_expose_backups(tmp_path):
    root = tmp_path / "A project with spaces"; root.mkdir()
    (root / "hello.txt").write_text("before\n", encoding="utf-8")
    bridge = DesktopBridge(Service(Store(tmp_path / "state.db")))
    project_id = bridge.dispatch("add_project", {"root": str(root)})["id"]
    with pytest.raises(ValueError, match="permission"):
        bridge.dispatch("set_permissions", {"project_id": project_id, "permissions": {"admin": True}})
    bridge.dispatch("set_permissions", {"project_id": project_id, "permissions": {"can_edit": True}})
    change = bridge.service.stage(project_id, "write", "hello.txt", "after\n")
    snapshot = bridge.dispatch("snapshot")
    assert snapshot["projects"][0]["id"] == project_id
    assert snapshot["changes"][0]["id"] == change["change_id"]
    assert "before" not in snapshot["changes"][0]
    assert "after_text" not in snapshot["changes"][0]
    assert snapshot["summary"]["projects"] == 1
    assert snapshot["summary"]["pending_changes"] == 1
    assert snapshot["summary"]["applied_changes"] == 0
    assert len(snapshot["summary"]["activity_days"]) == 7
    assert sum(day["count"] for day in snapshot["summary"]["activity_days"]) == 2
    assert (root / "hello.txt").read_text() == "before\n"
    bridge.dispatch("approve_change", {"change_id": change["change_id"]})
    approved_summary = bridge.dispatch("snapshot")["summary"]
    assert approved_summary["pending_changes"] == 0
    assert approved_summary["applied_changes"] == 1
    assert bridge.dispatch("read_file", {"project_id": project_id, "path": "hello.txt"})["content"] == "after"
    with pytest.raises(ValueError, match="Unsupported"):
        bridge.dispatch("run_shell", {"command": "whoami"})
    bridge.close()


def test_bridge_server_keeps_bearer_guard(tmp_path):
    bridge = DesktopBridge(Service(Store(tmp_path / "state.db")))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0)); port = sock.getsockname()[1]
    try:
        started = bridge.dispatch("start_mcp", {"port": port})
        assert started["state"] == "running"
        assert started["endpoint"] == f"http://127.0.0.1:{port}/mcp"
        assert httpx.get(f"http://127.0.0.1:{port}/.well-known/oauth-protected-resource/mcp").status_code == 404
        assert httpx.get(f"http://127.0.0.1:{port}/mcp").status_code == 401
        assert bridge.dispatch("stop_mcp")["state"] == "stopped"
    finally:
        bridge.close()


def test_json_line_protocol_in_isolated_state_dir(tmp_path):
    env = os.environ.copy()
    env["LOCALAPPDATA"] = str(tmp_path)
    process = subprocess.Popen([sys.executable, "-m", "mcp_code.ui_bridge"],
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                               text=True, encoding="utf-8", env=env)
    requests = [
        {"id": 1, "method": "snapshot", "params": {}},
        {"id": 2, "method": "unknown", "params": {}},
    ]
    output, error = process.communicate("".join(json.dumps(request) + "\n" for request in requests), timeout=10)
    assert process.returncode == 0, error
    results = [json.loads(line) for line in output.splitlines()]
    assert results[0]["ok"] and results[0]["result"]["projects"] == []
    assert results[1]["id"] == 2 and not results[1]["ok"]


def test_json_line_protocol_is_utf8_when_windows_stdio_uses_legacy_encoding(tmp_path):
    root = tmp_path / "zażółć"
    root.mkdir()
    env = os.environ.copy()
    env["LOCALAPPDATA"] = str(tmp_path)
    env["PYTHONIOENCODING"] = "cp1252"
    process = subprocess.Popen([sys.executable, "-m", "mcp_code.ui_bridge"],
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                               env=env)
    request = {"id": 1, "method": "add_project", "params": {"root": str(root)}}
    output, error = process.communicate((json.dumps(request) + "\n").encode("utf-8"), timeout=10)
    assert process.returncode == 0, error.decode("utf-8", errors="replace")
    response = json.loads(output.decode("utf-8"))
    assert response["ok"] and response["result"]["name"] == root.name


def test_bridge_rollback_change_success_and_conflict(tmp_path):
    root = tmp_path / "proj"
    root.mkdir()
    (root / "app.py").write_text("v1\n", encoding="utf-8")
    bridge = DesktopBridge(Service(Store(tmp_path / "state.db")))
    try:
        project_id = bridge.dispatch("add_project", {"root": str(root)})["id"]
        bridge.dispatch("set_permissions", {"project_id": project_id, "permissions": {"can_edit": True}})

        c1 = bridge.service.stage(project_id, "write", "app.py", "v2\n")
        bridge.dispatch("approve_change", {"change_id": c1["change_id"]})
        assert (root / "app.py").read_text(encoding="utf-8") == "v2\n"

        # Successful rollback via bridge method
        res = bridge.dispatch("rollback_change", {"change_id": c1["change_id"]})
        assert res == {"change_id": c1["change_id"], "status": "rolled_back"}
        assert (root / "app.py").read_text(encoding="utf-8") == "v1\n"
        snap = bridge.dispatch("snapshot")
        assert snap["changes"][0]["status"] == "rolled_back"

        # Conflict after manual edit leaves file untouched and status approved
        c2 = bridge.service.stage(project_id, "write", "app.py", "v3\n")
        bridge.dispatch("approve_change", {"change_id": c2["change_id"]})
        (root / "app.py").write_text("manual\n", encoding="utf-8")
        with pytest.raises(PolicyError, match="Rollback conflict"):
            bridge.dispatch("rollback_change", {"change_id": c2["change_id"]})
        assert (root / "app.py").read_text(encoding="utf-8") == "manual\n"
        snap2 = bridge.dispatch("snapshot")
        c2_row = next(item for item in snap2["changes"] if item["id"] == c2["change_id"])
        assert c2_row["status"] == "approved"
    finally:
        bridge.close()
