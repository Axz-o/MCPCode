import os
import subprocess
import time
from pathlib import Path

import pytest

from mcp_code.security import PolicyError
from mcp_code.service import Service
from mcp_code.store import Store
from mcp_code.tasks import TaskRunner


@pytest.fixture
def workspace(tmp_path):
    project = tmp_path / "project"
    project.mkdir()
    (project / "main.py").write_text("one\n", encoding="utf-8")
    service = Service(Store(tmp_path / "data" / "state.db"))
    project_id = service.add_project(str(project))["id"]
    return service, project_id, project


def test_read_permissions_and_secret_filter(workspace):
    service, project_id, root = workspace
    (root / ".env").write_text("TOKEN=secret", encoding="utf-8")
    assert service.read_file(project_id, "main.py")["content"] == "one"
    assert ".env" not in [x["name"] for x in service.list_files(project_id)["items"]]
    with pytest.raises(PolicyError): service.read_file(project_id, ".env")
    with pytest.raises(PolicyError): service.stage(project_id, "write", "main.py", "two\n")
    service.store.permissions(project_id, can_read=False)
    with pytest.raises(PolicyError): service.read_file(project_id, "main.py")


def test_path_traversal_and_link_blocked(workspace, tmp_path):
    service, project_id, root = workspace
    for path in ("../outside", "C:\\Windows\\win.ini", "/etc/passwd", "a//b"):
        with pytest.raises(PolicyError): service.read_file(project_id, path)
    outside = tmp_path / "outside"
    outside.write_text("secret", encoding="utf-8")
    try:
        (root / "link").symlink_to(outside)
    except OSError:
        pytest.skip("Symlink creation unavailable")
    with pytest.raises(PolicyError): service.read_file(project_id, "link")


@pytest.mark.skipif(os.name != "nt", reason="Windows junction test")
def test_junction_blocked(workspace, tmp_path):
    service, project_id, root = workspace
    outside = tmp_path / "outside_dir"; outside.mkdir()
    (outside / "secret.txt").write_text("secret")
    junction = root / "junction"
    result = subprocess.run(["cmd", "/c", "mklink", "/J", str(junction), str(outside)],
                            capture_output=True, text=True)
    if result.returncode:
        pytest.skip("Junction creation unavailable")
    with pytest.raises(PolicyError): service.read_file(project_id, "junction/secret.txt")


def test_approval_conflict_and_rollback(workspace):
    service, project_id, root = workspace
    service.store.permissions(project_id, can_edit=True, can_delete=True)
    proposal = service.stage(project_id, "patch", "main.py", "two", old_text="one")
    assert (root / "main.py").read_text() == "one\n"
    assert "+two" in proposal["diff"]
    service.approve(proposal["change_id"])
    assert (root / "main.py").read_text() == "two\n"
    request = service.request_rollback(proposal["change_id"])
    service.approve(request["change_id"])
    assert (root / "main.py").read_text() == "one\n"
    pending = service.stage(project_id, "write", "main.py", "three\n")
    (root / "main.py").write_text("other\n")
    with pytest.raises(PolicyError): service.approve(pending["change_id"])
    assert service.store.change(pending["change_id"])["status"] == "conflict"


def test_create_delete_rename_and_reject(workspace):
    service, project_id, root = workspace
    service.store.permissions(project_id, can_edit=True, can_delete=True)
    created = service.stage(project_id, "create", "new.txt", "hello")
    service.reject(created["change_id"])
    assert not (root / "new.txt").exists()
    created = service.stage(project_id, "create", "new.txt", "hello")
    service.approve(created["change_id"])
    renamed = service.stage(project_id, "rename", "new.txt", destination="other.txt")
    service.approve(renamed["change_id"])
    assert (root / "other.txt").read_text() == "hello"
    service.rollback(renamed["change_id"])
    assert (root / "new.txt").exists()
    deleted = service.stage(project_id, "delete", "new.txt")
    service.approve(deleted["change_id"])
    service.rollback(deleted["change_id"])
    assert (root / "new.txt").read_text() == "hello"
    with pytest.raises(PolicyError): service.stage(project_id, "delete", ".")


def test_task_requires_permission_and_approval(workspace):
    service, project_id, root = workspace
    (root / "pyproject.toml").write_text("[project]\nname='x'\nversion='1.0'\n")
    runner = TaskRunner(service)
    assert any(t["key"] == "python_compile" for t in runner.list_tasks(project_id))
    with pytest.raises(PolicyError): runner.request(project_id, "python_compile")
    service.store.permissions(project_id, can_build=True)
    task = runner.request(project_id, "python_compile")
    assert service.store.task(task["task_id"])["status"] == "pending"
    runner.approve(task["task_id"])
    for _ in range(100):
        if service.store.task(task["task_id"])["status"] not in ("pending", "running"):
            break
        time.sleep(0.05)
    assert service.store.task(task["task_id"])["status"] == "passed"
