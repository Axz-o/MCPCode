"""Fixed task catalog; no general shell execution tool."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import threading
from pathlib import Path

from .security import PolicyError, project_path

MAX_LOG = 100_000
TASK_TIMEOUT = 180


def _safe_interpreter(path: Path) -> bool:
    try:
        return path.is_file() and not path.is_symlink() and not bool(getattr(path.lstat(), "st_file_attributes", 0) & 0x400)
    except OSError:
        return False


def python_interpreter(root: Path, configured: str | None = None) -> str:
    candidates = [root / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python"),
                  root / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")]
    for path in candidates:
        if _safe_interpreter(path) and not any(part.is_symlink() or bool(getattr(part.lstat(), "st_file_attributes", 0) & 0x400)
                                              for part in (path.parent, path.parent.parent)):
            return str(path)
    if configured:
        path = Path(configured).resolve(strict=True)
        if not path.is_absolute() or not _safe_interpreter(path):
            raise PolicyError("Configured Python interpreter is invalid")
        return str(path)
    fallback = shutil.which("py") if os.name == "nt" else None
    fallback = fallback or shutil.which("python3") or shutil.which("python")
    if not fallback:
        raise PolicyError("No Python interpreter found; configure one for this project")
    return fallback


def catalog(root: Path, configured_python: str | None = None) -> dict[str, list[str]]:
    found = {}
    def manifest(name):
        path = root / name
        return path.is_file() and not path.is_symlink() and not bool(getattr(path.lstat(), "st_file_attributes", 0) & 0x400)
    if manifest("gradlew.bat"):
        found.update({"gradle_build": [str(root / "gradlew.bat"), "build", "--no-daemon"],
                      "gradle_test": [str(root / "gradlew.bat"), "test", "--no-daemon"]})
    if manifest("pom.xml"):
        found.update({"maven_build": ["mvn", "-B", "package", "-DskipTests"],
                      "maven_test": ["mvn", "-B", "test"]})
    if manifest("pyproject.toml") or manifest("requirements.txt"):
        interpreter = python_interpreter(root, configured_python)
        found["python_test"] = [interpreter, "-m", "pytest", "-q"]
        found["python_compile"] = [interpreter, "-m", "compileall", "-q", "."]
    if manifest("package.json") and (root / "package.json").stat().st_size <= 100_000:
        try:
            scripts = json.loads((root / "package.json").read_text(encoding="utf-8")).get("scripts", {})
            for key in ("build", "test"):
                if key in scripts:
                    found[f"npm_{key}"] = ["npm.cmd" if os.name == "nt" else "npm", "run", key]
        except (ValueError, OSError):
            pass
    if manifest("Cargo.toml"):
        found.update({"cargo_build": ["cargo", "build"], "cargo_test": ["cargo", "test"]})
    return found


def detect(root: Path) -> list[str]:
    keys = catalog(root)
    types = []
    for prefix, label in (("gradle", "Gradle"), ("maven", "Maven"), ("python", "Python"), ("npm", "Node.js / TypeScript"), ("cargo", "Rust / Cargo")):
        if any(k.startswith(prefix) for k in keys):
            types.append(label)
    return types


def _kill_tree(process: subprocess.Popen):
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    else:
        process.kill()


class TaskRunner:
    def __init__(self, service):
        self.service = service
        self.lock = threading.RLock()

    def list_tasks(self, project_id: int):
        project = self.service._project(project_id)
        root = Path(project["root"])
        return [{"key": key, "command": args, "requires_local_approval": True} for key, args in catalog(root, project["python_interpreter"]).items()]

    def request(self, project_id: int, key: str):
        project = self.service._project(project_id, "can_build")
        root = Path(project["root"])
        if key not in catalog(root, project["python_interpreter"]):
            raise PolicyError("Task is not available")
        task_id = self.service.store.new_task(project_id, key)
        self.service.store.event(project_id, "task_pending", f"{task_id}: {key}")
        return {"task_id": task_id, "status": "pending_local_approval"}

    def approve(self, task_id: int):
        with self.lock:
            row = self.service.store.task(task_id)
            if row["status"] != "pending":
                raise PolicyError("Task is not pending")
            project = self.service._project(row["project_id"], "can_build")
            root = Path(project["root"])
            args = catalog(root, project["python_interpreter"]).get(row["task_key"])
            if not args:
                raise PolicyError("Task no longer available")
            self.service.store.task_update(task_id, "running")
            thread = threading.Thread(target=self._execute, args=(task_id, root, args), daemon=True)
            thread.start()

    def reject(self, task_id: int):
        row = self.service.store.task(task_id)
        if row["status"] != "pending":
            raise PolicyError("Task is not pending")
        self.service.store.task_update(task_id, "rejected")

    def cancel(self, task_id: int):
        row = self.service.store.task(task_id)
        if row["status"] != "running":
            raise PolicyError("Task is not running")
        with self.lock:
            process = self.service.processes.get(task_id)
            if process:
                _kill_tree(process)
            self.service.store.task_update(task_id, "cancelled", self.service.store.task(task_id)["output"])

    def _execute(self, task_id: int, root: Path, args: list[str]):
        try:
            flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            process = subprocess.Popen(args, cwd=root, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                       stderr=subprocess.STDOUT, shell=False, creationflags=flags)
            with self.lock:
                self.service.processes[task_id] = process
                if self.service.store.task(task_id)["status"] == "cancelled":
                    _kill_tree(process)
            expired = threading.Event()
            def timeout():
                if process.poll() is None:
                    expired.set()
                    _kill_tree(process)
            timer = threading.Timer(TASK_TIMEOUT, timeout)
            timer.daemon = True; timer.start()
            chunks = bytearray(); truncated = False
            try:
                while raw := process.stdout.read(8192):
                    room = MAX_LOG - len(chunks)
                    chunks.extend(raw[:room])
                    truncated |= len(raw) > room
                code = process.wait()
            finally:
                timer.cancel()
                process.stdout.close()
            status = "timeout" if expired.is_set() else ("passed" if code == 0 else "failed")
            output = chunks.decode("utf-8", errors="replace")
            if truncated:
                output += "\n[log truncated]"
            with self.lock:
                if self.service.store.task(task_id)["status"] != "cancelled":
                    self.service.store.task_update(task_id, status, output, code)
                    self.service.store.event(self.service.store.task(task_id)["project_id"], "task_finished", f"{task_id}: {status}")
        except Exception as exc:
            self.service.store.task_update(task_id, "error", str(exc)[:1000])
        finally:
            with self.lock:
                self.service.processes.pop(task_id, None)
