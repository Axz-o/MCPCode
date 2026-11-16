"""Project-scoped operations and locally approved file transactions."""
from __future__ import annotations

import difflib
import hashlib
import os
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path

from .security import HIDDEN_DIRS, MAX_TEXT_BYTES, PolicyError, is_secret, project_path, safe_text, validate_root
from .store import Store


def digest(data: bytes | None) -> str | None:
    return hashlib.sha256(data).hexdigest() if data is not None else None


def bounded(value: int, maximum: int = 200) -> int:
    return max(1, min(int(value), maximum))


class Service:
    def __init__(self, store: Store | None = None):
        self.store = store or Store()
        self.lock = threading.RLock()
        self.processes: dict[int, subprocess.Popen] = {}

    def add_project(self, root: str, name: str | None = None) -> dict:
        physical = validate_root(root)
        project_id = self.store.add_project(name or physical.name, str(physical))
        self.store.event(project_id, "project_added", physical.name)
        return self.store.project(project_id)

    def remove_project(self, project_id: int):
        self.store.project(project_id)
        self.store.remove_project(project_id)

    def list_projects(self):
        return self.store.list_projects()

    def _project(self, project_id: int, permission: str = "can_read") -> dict:
        project = self.store.project(project_id)
        if not project[permission]:
            raise PolicyError(f"Project permission denied: {permission}")
        root = Path(project["root"])
        if validate_root(root) != root:
            raise PolicyError("Project root has changed")
        return project

    def _path(self, project_id: int, relative: str, permission: str = "can_read", *, root=False):
        project = self._project(project_id, permission)
        return project_path(Path(project["root"]), relative, allow_root=root)

    def list_files(self, project_id: int, path: str = ".", offset: int = 0, limit: int = 100):
        folder = self._path(project_id, path, root=True)
        if not folder.is_dir():
            raise PolicyError("Directory does not exist")
        entries = []
        for item in folder.iterdir():
            if item.name in HIDDEN_DIRS or is_secret(item) or item.is_symlink() or bool(getattr(item.lstat(), "st_file_attributes", 0) & 0x400):
                continue
            entries.append({"name": item.name, "type": "directory" if item.is_dir() else "file", "size": item.stat().st_size if item.is_file() else None})
        entries.sort(key=lambda x: (x["type"] != "directory", x["name"].lower()))
        offset = max(0, int(offset))
        return {"path": path, "total": len(entries), "offset": offset, "items": entries[offset:offset + bounded(limit)]}

    def read_file(self, project_id: int, path: str, start_line: int = 1, max_lines: int = 300):
        file = self._path(project_id, path)
        content = safe_text(file)
        lines = content.splitlines()
        start = max(1, int(start_line))
        count = bounded(max_lines, 1000)
        return {"path": path, "start_line": start, "total_lines": len(lines), "content": "\n".join(lines[start - 1:start - 1 + count]), "sha256": digest(content.encode("utf-8"))}

    def metadata(self, project_id: int, path: str):
        file = self._path(project_id, path)
        if is_secret(file):
            raise PolicyError("Secret file access is blocked")
        if not file.exists():
            raise PolicyError("Path does not exist")
        info = file.stat()
        return {"path": path, "type": "directory" if file.is_dir() else "file", "size": info.st_size,
                "modified": info.st_mtime, "sha256": digest(file.read_bytes()) if file.is_file() and info.st_size <= MAX_TEXT_BYTES else None}

    def search_files(self, project_id: int, query: str, offset: int = 0, limit: int = 100):
        root = Path(self._project(project_id)["root"])
        hits = []
        for folder, dirs, files in os.walk(root, followlinks=False):
            dirs[:] = [d for d in dirs if d not in HIDDEN_DIRS and not (Path(folder) / d).is_symlink() and not bool(getattr((Path(folder) / d).lstat(), "st_file_attributes", 0) & 0x400)]
            for name in files:
                path = Path(folder) / name
                if is_secret(path) or path.is_symlink() or bool(getattr(path.lstat(), "st_file_attributes", 0) & 0x400):
                    continue
                if query.lower() in name.lower():
                    hits.append(path.relative_to(root).as_posix())
                if len(hits) >= 10_000:
                    break
            if len(hits) >= 10_000:
                break
        hits.sort()
        offset = max(0, int(offset))
        return {"total": len(hits), "truncated": len(hits) >= 10_000, "items": hits[offset:offset + bounded(limit)]}

    def search_code(self, project_id: int, query: str, offset: int = 0, limit: int = 100):
        if not query or len(query) > 200:
            raise PolicyError("Query must contain 1 to 200 characters")
        root = Path(self._project(project_id)["root"])
        hits = []
        for folder, dirs, files in os.walk(root, followlinks=False):
            dirs[:] = [d for d in dirs if d not in HIDDEN_DIRS and not (Path(folder) / d).is_symlink() and not bool(getattr((Path(folder) / d).lstat(), "st_file_attributes", 0) & 0x400)]
            for name in files:
                path = Path(folder) / name
                if is_secret(path) or path.is_symlink() or bool(getattr(path.lstat(), "st_file_attributes", 0) & 0x400) or path.stat().st_size > MAX_TEXT_BYTES:
                    continue
                try:
                    with path.open("r", encoding="utf-8") as stream:
                        for number, line in enumerate(stream, 1):
                            if query.lower() in line.lower():
                                hits.append({"path": path.relative_to(root).as_posix(), "line": number, "text": line.rstrip()[:300]})
                            if len(hits) >= 10_000:
                                break
                except (UnicodeError, OSError):
                    pass
                if len(hits) >= 10_000:
                    break
            if len(hits) >= 10_000:
                break
        offset = max(0, int(offset))
        return {"total": len(hits), "truncated": len(hits) >= 10_000, "items": hits[offset:offset + bounded(limit)]}

    def structure(self, project_id: int, path: str = ".", depth: int = 3, limit: int = 500):
        root = self._path(project_id, path, root=True)
        if not root.is_dir():
            raise PolicyError("Directory does not exist")
        items = []
        cap = bounded(limit, 1000)
        def visit(folder: Path, level: int):
            if level > min(max(0, depth), 8) or len(items) >= cap:
                return
            for entry in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
                if entry.name in HIDDEN_DIRS or is_secret(entry) or entry.is_symlink() or bool(getattr(entry.lstat(), "st_file_attributes", 0) & 0x400):
                    continue
                items.append({"path": entry.relative_to(Path(self.store.project(project_id)["root"])).as_posix(), "type": "directory" if entry.is_dir() else "file"})
                if entry.is_dir():
                    visit(entry, level + 1)
                if len(items) >= cap:
                    break
        visit(root, 1)
        return {"items": items, "truncated": len(items) >= cap}

    def stage(self, project_id: int, kind: str, path: str, content: str | None = None,
              destination: str | None = None, old_text: str | None = None,
              command_id: str | None = None) -> dict:
        if kind not in {"create", "write", "patch", "delete", "rename", "mkdir"}:
            raise PolicyError("Invalid change kind")
        permission = "can_delete" if kind == "delete" else "can_edit"
        with self.lock:
            self._project(project_id)
            target = self._path(project_id, path, permission)
            if is_secret(target):
                raise PolicyError("Secret files cannot be changed through MCP")
            dest = self._path(project_id, destination, permission) if destination else None
            if dest and (is_secret(dest) or dest.exists()):
                raise PolicyError("Destination is blocked or exists")
            if kind in {"create", "mkdir"} and target.exists():
                raise PolicyError("Path already exists")
            if kind in {"write", "patch", "delete", "rename"} and not target.is_file():
                raise PolicyError("Source must be an existing file")
            if kind == "rename" and not dest:
                raise PolicyError("Destination required")
            if kind in {"create", "write", "patch"}:
                if content is None or len(content.encode("utf-8")) > MAX_TEXT_BYTES:
                    raise PolicyError("UTF-8 content required, up to 2 MB")
            before = target.read_bytes() if target.is_file() else None
            if before is not None and len(before) > MAX_TEXT_BYTES:
                raise PolicyError("File exceeds size limit")
            if kind == "patch":
                if not old_text:
                    raise PolicyError("Nonempty old_text required")
                original = before.decode("utf-8")
                if original.count(old_text) != 1:
                    raise PolicyError("old_text must match exactly once")
                content = original.replace(old_text, content, 1)
                if len(content.encode("utf-8")) > MAX_TEXT_BYTES:
                    raise PolicyError("Patched file exceeds size limit")
            if kind in {"create", "rename", "mkdir"}:
                parent = (dest or target).parent
                if not parent.is_dir():
                    raise PolicyError("Parent directory must exist")
            effective_cmd_id = command_id or self.store.latest_active_command_id(project_id)
            change_id = self.store.new_change(project_id, kind, path, destination, before, digest(before), content, command_id=effective_cmd_id)
            self.store.event(project_id, "change_pending", f"{change_id}: {kind} {path}")
            return {"change_id": change_id, "command_id": effective_cmd_id, "status": "pending_local_approval", "diff": self.diff(change_id)}

    def request_rollback(self, change_id: int):
        original = self.store.change(change_id)
        if original["status"] != "approved":
            raise PolicyError("Only approved changes can be rolled back")
        self._project(original["project_id"], "can_edit")
        request_id = self.store.new_change(original["project_id"], "rollback", original["path"],
                                           str(change_id), None, None, None)
        return {"change_id": request_id, "status": "pending_local_approval", "diff": self.diff(request_id)}

    def diff(self, change_id: int) -> str:
        row = self.store.change(change_id)
        if row["kind"] == "rollback":
            return f"Rollback approved change #{row['destination']}:\n" + self.diff(int(row["destination"]))
        if row["kind"] == "mkdir":
            return f"Create directory: {row['path']}"
        if row["kind"] == "rename":
            return f"Rename: {row['path']} -> {row['destination']}"
        before = (row["before"] or b"").decode("utf-8", errors="replace")
        after = "" if row["kind"] == "delete" else row["after_text"] or ""
        return "".join(difflib.unified_diff(before.splitlines(keepends=True), after.splitlines(keepends=True),
                                            fromfile=f"a/{row['path']}", tofile=f"b/{row['path']}"))[:100_000]

    @staticmethod
    def _atomic(path: Path, data: bytes):
        if not path.parent.is_dir():
            raise PolicyError("Parent directory no longer exists")
        fd, temp = tempfile.mkstemp(prefix=".mcp-code-", dir=path.parent)
        try:
            with os.fdopen(fd, "wb") as out:
                out.write(data)
                out.flush()
                os.fsync(out.fileno())
            os.replace(temp, path)
        finally:
            if os.path.exists(temp):
                os.unlink(temp)

    def approve(self, change_id: int):
        with self.lock:
            row = self.store.change(change_id)
            if row["status"] != "pending":
                raise PolicyError("Change is not pending")
            kind = row["kind"]
            if kind == "rollback":
                result = self.rollback(int(row["destination"]))
                self.store.change_status(change_id, "approved")
                return {"change_id": change_id, "status": "approved", "rolled_back": result["change_id"]}
            permission = "can_delete" if kind == "delete" else "can_edit"
            target = self._path(row["project_id"], row["path"], permission)
            dest = self._path(row["project_id"], row["destination"], permission) if row["destination"] else None
            if digest(target.read_bytes() if target.is_file() else None) != row["before_hash"]:
                self.store.change_status(change_id, "conflict")
                raise PolicyError("File changed since proposal; refresh and propose again")
            if kind in {"create", "mkdir"} and target.exists():
                raise PolicyError("Target appeared since proposal")
            if dest and dest.exists():
                raise PolicyError("Destination appeared since proposal")
            if kind == "mkdir":
                target.mkdir(parents=False)
            elif kind == "delete":
                target.unlink()
            elif kind == "rename":
                target.rename(dest)
            else:
                self._atomic(target, row["after_text"].encode("utf-8"))
            self.store.change_status(change_id, "approved")
            self.store.event(row["project_id"], "change_approved", f"{change_id}: {kind} {row['path']}")
            return {"change_id": change_id, "status": "approved"}

    def reject(self, change_id: int):
        with self.lock:
            if self.store.change(change_id)["status"] != "pending":
                raise PolicyError("Change is not pending")
            self.store.change_status(change_id, "rejected")

    def rollback(self, change_id: int):
        with self.lock:
            row = self.store.change(change_id)
            if row["status"] != "approved":
                raise PolicyError("Only approved changes can be rolled back")
            permission = "can_delete" if row["kind"] in {"create", "mkdir"} else "can_edit"
            target = self._path(row["project_id"], row["path"], permission)
            kind = row["kind"]
            if kind == "mkdir":
                target.rmdir()
            elif kind == "rename":
                dest = self._path(row["project_id"], row["destination"], "can_edit")
                if target.exists() or not dest.is_file() or digest(dest.read_bytes()) != row["before_hash"]:
                    raise PolicyError("Rollback conflict")
                dest.rename(target)
            elif kind == "delete":
                if target.exists():
                    raise PolicyError("Rollback conflict")
                self._atomic(target, row["before"])
            else:
                expected = digest(row["after_text"].encode("utf-8"))
                if not target.is_file() or digest(target.read_bytes()) != expected:
                    raise PolicyError("Rollback conflict")
                if kind == "create":
                    target.unlink()
                else:
                    self._atomic(target, row["before"])
            self.store.change_status(change_id, "rolled_back")
            self.store.event(row["project_id"], "change_rolled_back", str(change_id))
            return {"change_id": change_id, "status": "rolled_back"}

    def git(self, project_id: int, diff: bool = False):
        root = Path(self._project(project_id)["root"])
        base = ["git", "-c", "core.fsmonitor=false", "-C", str(root)]
        if diff:
            names = subprocess.run(base + ["diff", "--no-ext-diff", "--no-textconv", "--name-only", "-z"],
                                   capture_output=True, timeout=15, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if names.returncode != 0:
                return {"exit_code": names.returncode, "output": "", "error": names.stderr.decode("utf-8", errors="replace")[:2000]}
            if any(is_secret(Path(name.decode("utf-8", errors="replace"))) for name in names.stdout.split(b"\x00") if name):
                raise PolicyError("Git diff includes a secret-named file")
        args = base + (["diff", "--no-ext-diff", "--no-textconv", "--", "."] if diff else ["status", "--short"])
        result = subprocess.run(args, capture_output=True, text=True, timeout=15, encoding="utf-8", errors="replace", creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return {"exit_code": result.returncode, "output": result.stdout[:100_000], "error": result.stderr[:2000]}
