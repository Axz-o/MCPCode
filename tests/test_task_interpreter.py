import os
from pathlib import Path

import pytest

from mcp_code.service import Service
from mcp_code.store import Store
from mcp_code.tasks import TaskRunner, catalog
from mcp_code.ui_bridge import DesktopBridge


def test_project_virtualenv_wins_with_spaces_in_path(tmp_path):
    root = tmp_path / "Trusted project with spaces"
    interpreter = (
        root / ".venv" / "Scripts" / "python.exe"
        if os.name == "nt"
        else root / ".venv" / "bin" / "python"
    )
    interpreter.parent.mkdir(parents=True)
    interpreter.write_bytes(b"fake executable for command selection")
    (root / "pyproject.toml").write_text("[project]\nname='sample'\n", encoding="utf-8")
    bridge = DesktopBridge(Service(Store(tmp_path / "state.db")))
    project_id = bridge.dispatch("add_project", {"root": str(root)})["id"]
    configured = tmp_path / "other-python.exe"
    configured.write_bytes(b"fake")
    bridge.dispatch("set_interpreter", {"project_id": project_id, "path": str(configured)})
    tasks = bridge.dispatch("list_available_tasks", {"project_id": project_id})["tasks"]
    assert next(task for task in tasks if task["key"] == "python_test")["command"][0] == str(interpreter)
    bridge.close()


def test_explicit_interpreter_used_without_virtualenv(tmp_path):
    root = tmp_path / "project"
    root.mkdir()
    (root / "requirements.txt").write_text("pytest\n", encoding="utf-8")
    interpreter = tmp_path / "Configured Python.exe"
    interpreter.write_bytes(b"fake")
    bridge = DesktopBridge(Service(Store(tmp_path / "state.db")))
    project_id = bridge.dispatch("add_project", {"root": str(root)})["id"]
    bridge.dispatch("set_interpreter", {"project_id": project_id, "path": str(interpreter)})
    assert catalog(root, str(interpreter))["python_compile"][0] == str(interpreter)
    with pytest.raises(ValueError, match="executable"):
        bridge.dispatch("set_interpreter", {"project_id": project_id, "path": str(root / "missing.exe")})
    bridge.close()
