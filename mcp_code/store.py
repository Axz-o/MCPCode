"""Durable local state. Every method opens its own SQLite connection."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
from datetime import datetime, timedelta
from pathlib import Path


def default_db() -> Path:
    base = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".local")) / "MCP Code"
    base.mkdir(parents=True, exist_ok=True)
    return base / "state.db"


class Store:
    def __init__(self, path: Path | None = None):
        self.path = Path(path or default_db())
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        with self.connect() as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS projects (
                    id INTEGER PRIMARY KEY, name TEXT NOT NULL, root TEXT NOT NULL UNIQUE,
                    active INTEGER NOT NULL DEFAULT 0, can_read INTEGER NOT NULL DEFAULT 1,
                    can_edit INTEGER NOT NULL DEFAULT 0, can_delete INTEGER NOT NULL DEFAULT 0,
                    can_build INTEGER NOT NULL DEFAULT 0, python_interpreter TEXT
                );
                CREATE TABLE IF NOT EXISTS changes (
                    id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, kind TEXT NOT NULL,
                    path TEXT NOT NULL, destination TEXT, before BLOB, before_hash TEXT,
                    after_text TEXT, status TEXT NOT NULL DEFAULT 'pending',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    decided_at TEXT, FOREIGN KEY(project_id) REFERENCES projects(id)
                );
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, task_key TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending', output TEXT NOT NULL DEFAULT '',
                    exit_code INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    decided_at TEXT
                );
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY, project_id INTEGER, kind TEXT NOT NULL,
                    detail TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE TABLE IF NOT EXISTS chat_messages (
                    id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL,
                    role TEXT NOT NULL CHECK(role IN ('user','assistant')),
                    content TEXT NOT NULL, model TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
                );
            """)
            columns = {row[1] for row in db.execute("PRAGMA table_info(projects)")}
            if "python_interpreter" not in columns:
                db.execute("ALTER TABLE projects ADD COLUMN python_interpreter TEXT")

    def connect(self):
        db = sqlite3.connect(self.path, timeout=15)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        return db

    def event(self, project_id: int | None, kind: str, detail: str):
        with self.lock, self.connect() as db:
            db.execute("INSERT INTO events(project_id,kind,detail) VALUES(?,?,?)", (project_id, kind, detail[:500]))

    def list_projects(self):
        with self.connect() as db:
            return [dict(r) for r in db.execute("SELECT * FROM projects ORDER BY name")]

    def project(self, project_id: int):
        with self.connect() as db:
            row = db.execute("SELECT * FROM projects WHERE id=?", (project_id,)).fetchone()
            if not row:
                raise KeyError("Unknown project")
            return dict(row)

    def add_project(self, name: str, root: str) -> int:
        with self.lock, self.connect() as db:
            active = not db.execute("SELECT 1 FROM projects LIMIT 1").fetchone()
            cur = db.execute("INSERT INTO projects(name,root,active) VALUES(?,?,?)", (name, root, int(active)))
            return cur.lastrowid

    def remove_project(self, project_id: int):
        with self.lock, self.connect() as db:
            db.execute("DELETE FROM chat_messages WHERE project_id=?", (project_id,))
            db.execute("DELETE FROM changes WHERE project_id=?", (project_id,))
            db.execute("DELETE FROM tasks WHERE project_id=?", (project_id,))
            db.execute("UPDATE events SET project_id=NULL WHERE project_id=?", (project_id,))
            db.execute("DELETE FROM projects WHERE id=?", (project_id,))

    def rename_project(self, project_id: int, name: str):
        clean = name.strip()
        if not clean or len(clean) > 80 or any(ord(char) < 32 for char in clean):
            raise ValueError("Project name must be 1–80 printable characters")
        with self.lock, self.connect() as db:
            if not db.execute("SELECT 1 FROM projects WHERE id=?", (project_id,)).fetchone():
                raise KeyError("Unknown project")
            db.execute("UPDATE projects SET name=? WHERE id=?", (clean, project_id))
        return self.project(project_id)

    def chat_messages(self, project_id: int, limit: int = 100):
        self.project(project_id)
        with self.connect() as db:
            rows = db.execute("SELECT id,project_id,role,content,model,created_at FROM chat_messages WHERE project_id=? ORDER BY id DESC LIMIT ?", (project_id, min(max(limit, 1), 100)))
            return [dict(row) for row in reversed(rows.fetchall())]

    def add_chat_exchange(self, project_id: int, user_text: str, assistant_text: str, model: str):
        self.project(project_id)
        with self.lock, self.connect() as db:
            db.execute("INSERT INTO chat_messages(project_id,role,content) VALUES(?,?,?)", (project_id, "user", user_text))
            db.execute("INSERT INTO chat_messages(project_id,role,content,model) VALUES(?,?,?,?)", (project_id, "assistant", assistant_text, model))
        return self.chat_messages(project_id, 2)

    def set_active(self, project_id: int):
        with self.lock, self.connect() as db:
            if not db.execute("SELECT 1 FROM projects WHERE id=?", (project_id,)).fetchone():
                raise KeyError("Unknown project")
            db.execute("UPDATE projects SET active=0")
            db.execute("UPDATE projects SET active=1 WHERE id=?", (project_id,))

    def permissions(self, project_id: int, **values):
        allowed = {"can_read", "can_edit", "can_delete", "can_build"}
        if set(values) - allowed:
            raise ValueError("Invalid permission")
        with self.lock, self.connect() as db:
            for key, value in values.items():
                db.execute(f"UPDATE projects SET {key}=? WHERE id=?", (int(bool(value)), project_id))

    def set_interpreter(self, project_id: int, path: str | None):
        with self.lock, self.connect() as db:
            if not db.execute("SELECT 1 FROM projects WHERE id=?", (project_id,)).fetchone():
                raise KeyError("Unknown project")
            db.execute("UPDATE projects SET python_interpreter=? WHERE id=?", (path, project_id))

    def new_change(self, project_id: int, kind: str, path: str, destination: str | None,
                   before: bytes | None, before_hash: str | None, after_text: str | None) -> int:
        with self.lock, self.connect() as db:
            cur = db.execute("""INSERT INTO changes
                (project_id,kind,path,destination,before,before_hash,after_text)
                VALUES(?,?,?,?,?,?,?)""", (project_id, kind, path, destination, before, before_hash, after_text))
            return cur.lastrowid

    def change(self, change_id: int):
        with self.connect() as db:
            row = db.execute("SELECT * FROM changes WHERE id=?", (change_id,)).fetchone()
            if not row:
                raise KeyError("Unknown change")
            return dict(row)

    def changes(self, status: str | None = None, limit: int = 100):
        with self.connect() as db:
            if status:
                rows = db.execute("SELECT * FROM changes WHERE status=? ORDER BY id DESC LIMIT ?", (status, limit))
            else:
                rows = db.execute("SELECT * FROM changes ORDER BY id DESC LIMIT ?", (limit,))
            return [dict(r) for r in rows]

    def change_status(self, change_id: int, status: str):
        with self.lock, self.connect() as db:
            db.execute("UPDATE changes SET status=?, decided_at=CURRENT_TIMESTAMP WHERE id=?", (status, change_id))

    def new_task(self, project_id: int, key: str) -> int:
        with self.lock, self.connect() as db:
            cur = db.execute("INSERT INTO tasks(project_id,task_key) VALUES(?,?)", (project_id, key))
            return cur.lastrowid

    def task(self, task_id: int):
        with self.connect() as db:
            row = db.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
            if not row:
                raise KeyError("Unknown task")
            return dict(row)

    def tasks(self, limit: int = 100):
        with self.connect() as db:
            return [dict(r) for r in db.execute("SELECT * FROM tasks ORDER BY id DESC LIMIT ?", (limit,))]

    def task_update(self, task_id: int, status: str, output: str = "", exit_code: int | None = None):
        with self.lock, self.connect() as db:
            db.execute("UPDATE tasks SET status=?, output=?, exit_code=?, decided_at=CURRENT_TIMESTAMP WHERE id=?",
                       (status, output, exit_code, task_id))

    def events(self, limit: int = 40):
        with self.connect() as db:
            return [dict(r) for r in db.execute("SELECT * FROM events ORDER BY id DESC LIMIT ?", (limit,))]

    def workspace_summary(self):
        """Aggregate real local records without relying on the snapshot's display limits."""
        today = datetime.now().astimezone().date()
        days = [(today - timedelta(days=offset)).isoformat() for offset in range(6, -1, -1)]
        with self.connect() as db:
            project_count = db.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
            task_counts = db.execute("""SELECT
                COUNT(*) FILTER (WHERE status='passed'),
                COUNT(*) FILTER (WHERE status='pending')
                FROM tasks""").fetchone()
            change_counts = db.execute("""SELECT
                COUNT(*) FILTER (WHERE status='approved'),
                COUNT(*) FILTER (WHERE status='pending')
                FROM changes""").fetchone()
            event_counts = {row[0]: row[1] for row in db.execute("""SELECT date(created_at, 'localtime'), COUNT(*)
                FROM events WHERE created_at >= datetime('now', '-8 days')
                GROUP BY date(created_at, 'localtime')""")}
        return {
            "projects": project_count,
            "completed_tasks": task_counts[0],
            "pending_tasks": task_counts[1],
            "applied_changes": change_counts[0],
            "pending_changes": change_counts[1],
            "activity_days": [{"date": day, "count": event_counts.get(day, 0)} for day in days],
        }
