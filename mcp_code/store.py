"""Durable local state. Every method opens its own SQLite connection."""
from __future__ import annotations

import json
import os
import secrets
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
                    command_id TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS mico_pairings (
                    id INTEGER PRIMARY KEY,
                    project_id INTEGER NOT NULL,
                    code TEXT NOT NULL UNIQUE,
                    session_token TEXT UNIQUE,
                    conversation_label TEXT,
                    status TEXT NOT NULL DEFAULT 'pending',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    paired_at TEXT,
                    last_seen_at TEXT,
                    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS mico_commands (
                    id TEXT PRIMARY KEY,
                    project_id INTEGER NOT NULL,
                    pairing_id INTEGER,
                    text TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'queued',
                    widget_detail TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    dispatched_at TEXT,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
                );
            """)
            columns = {row[1] for row in db.execute("PRAGMA table_info(projects)")}
            if "python_interpreter" not in columns:
                db.execute("ALTER TABLE projects ADD COLUMN python_interpreter TEXT")
            change_cols = {row[1] for row in db.execute("PRAGMA table_info(changes)")}
            if "command_id" not in change_cols:
                db.execute("ALTER TABLE changes ADD COLUMN command_id TEXT")
            chat_cols = {row[1] for row in db.execute("PRAGMA table_info(chat_messages)")}
            if "command_id" not in chat_cols:
                db.execute("ALTER TABLE chat_messages ADD COLUMN command_id TEXT")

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
            db.execute("DELETE FROM mico_commands WHERE project_id=?", (project_id,))
            db.execute("DELETE FROM mico_pairings WHERE project_id=?", (project_id,))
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
            rows = db.execute("SELECT id,project_id,role,content,model,command_id,created_at FROM chat_messages WHERE project_id=? ORDER BY id DESC LIMIT ?", (project_id, min(max(limit, 1), 100)))
            return [dict(row) for row in reversed(rows.fetchall())]

    def add_chat_exchange(self, project_id: int, user_text: str, assistant_text: str, model: str, command_id: str | None = None):
        self.project(project_id)
        with self.lock, self.connect() as db:
            db.execute("INSERT INTO chat_messages(project_id,role,content,command_id) VALUES(?,?,?,?)", (project_id, "user", user_text, command_id))
            db.execute("INSERT INTO chat_messages(project_id,role,content,model,command_id) VALUES(?,?,?,?,?)", (project_id, "assistant", assistant_text, model, command_id))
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
                   before: bytes | None, before_hash: str | None, after_text: str | None,
                   command_id: str | None = None) -> int:
        with self.lock, self.connect() as db:
            cur = db.execute("""INSERT INTO changes
                (project_id,kind,path,destination,before,before_hash,after_text,command_id)
                VALUES(?,?,?,?,?,?,?,?)""", (project_id, kind, path, destination, before, before_hash, after_text, command_id))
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
        # Full-year calendar aligned to Monday-start weeks (53 weeks = 371 days up to today)
        start_of_this_week = today - timedelta(days=today.weekday())
        calendar_start = start_of_this_week - timedelta(weeks=52)
        total_cal_days = (today - calendar_start).days + 1
        calendar_dates = [(calendar_start + timedelta(days=offset)).isoformat() for offset in range(total_cal_days)]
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
            messages_sent = db.execute("SELECT COUNT(*) FROM chat_messages WHERE role='user'").fetchone()[0]
            event_counts = {row[0]: row[1] for row in db.execute("""SELECT date(created_at, 'localtime'), COUNT(*)
                FROM events WHERE created_at >= datetime('now', '-8 days')
                GROUP BY date(created_at, 'localtime')""")}
            calendar_counts: dict[str, int] = {}
            for query in (
                """SELECT date(created_at, 'localtime'), COUNT(*) FROM chat_messages
                   WHERE role='user' AND created_at >= datetime('now', '-375 days')
                   GROUP BY date(created_at, 'localtime')""",
                """SELECT date(COALESCE(decided_at, created_at), 'localtime'), COUNT(*) FROM changes
                   WHERE status='approved' AND COALESCE(decided_at, created_at) >= datetime('now', '-375 days')
                   GROUP BY date(COALESCE(decided_at, created_at), 'localtime')""",
                """SELECT date(created_at, 'localtime'), COUNT(*) FROM events
                   WHERE created_at >= datetime('now', '-375 days')
                   GROUP BY date(created_at, 'localtime')""",
            ):
                for day_key, count in db.execute(query):
                    if day_key:
                        calendar_counts[day_key] = calendar_counts.get(day_key, 0) + int(count)
            active_days = sum(1 for d in calendar_dates if calendar_counts.get(d, 0) > 0)
        return {
            "projects": project_count,
            "completed_tasks": task_counts[0],
            "pending_tasks": task_counts[1],
            "applied_changes": change_counts[0],
            "pending_changes": change_counts[1],
            "messages_sent": messages_sent,
            "active_days": active_days,
            "activity_days": [{"date": day, "count": event_counts.get(day, 0)} for day in days],
            "calendar_days": [{"date": day, "count": calendar_counts.get(day, 0)} for day in calendar_dates],
        }

    def create_mico_pairing(self, project_id: int) -> dict:
        self.project(project_id)
        code = f"MICO-{secrets.token_hex(2).upper()}"
        with self.lock, self.connect() as db:
            db.execute("DELETE FROM mico_pairings WHERE project_id=? AND status='pending'", (project_id,))
            cur = db.execute(
                "INSERT INTO mico_pairings(project_id,code,status) VALUES(?,?,?)",
                (project_id, code, "pending"),
            )
            row = db.execute(
                "SELECT id,project_id,code,status,conversation_label,created_at,paired_at,last_seen_at FROM mico_pairings WHERE id=?",
                (cur.lastrowid,),
            ).fetchone()
            return dict(row)

    def pair_mico_widget(self, code: str, conversation_label: str = "") -> dict:
        clean_code = code.strip().upper()
        if not clean_code:
            raise ValueError("Podaj jednorazowy kod parowania.")
        label = conversation_label.strip()[:120] or None
        token = secrets.token_urlsafe(24)
        with self.lock, self.connect() as db:
            row = db.execute("SELECT * FROM mico_pairings WHERE code=?", (clean_code,)).fetchone()
            if not row:
                raise ValueError("Nieprawidłowy kod parowania.")
            if row["status"] != "pending":
                raise ValueError("Ten jednorazowy kod został już wykorzystany lub wygasł.")
            db.execute(
                "UPDATE mico_pairings SET status='revoked' WHERE project_id=? AND status='paired'",
                (row["project_id"],),
            )
            db.execute(
                """UPDATE mico_pairings
                   SET status='paired', session_token=?, conversation_label=?, paired_at=CURRENT_TIMESTAMP, last_seen_at=CURRENT_TIMESTAMP
                   WHERE id=?""",
                (token, label, row["id"]),
            )
            proj = db.execute("SELECT id,name FROM projects WHERE id=?", (row["project_id"],)).fetchone()
            return {
                "pairing_id": row["id"],
                "bridge_token": token,
                "project_id": proj["id"],
                "project_name": proj["name"],
                "conversation_label": label,
            }

    def pairing_by_token(self, bridge_token: str) -> dict:
        token = bridge_token.strip()
        if not token:
            raise PermissionError("Brak tokenu połączenia widżetu Mico.")
        with self.lock, self.connect() as db:
            row = db.execute("SELECT * FROM mico_pairings WHERE session_token=? AND status='paired'", (token,)).fetchone()
            if not row:
                raise PermissionError("Połączenie widżetu wygasło lub zostało rozłączone. Wygeneruj nowy kod w Mico.")
            db.execute("UPDATE mico_pairings SET last_seen_at=CURRENT_TIMESTAMP WHERE id=?", (row["id"],))
            return dict(row)

    def active_pairing_for_project(self, project_id: int) -> dict | None:
        self.project(project_id)
        with self.connect() as db:
            row = db.execute(
                """SELECT id,project_id,code,status,conversation_label,created_at,paired_at,last_seen_at
                   FROM mico_pairings WHERE project_id=? AND status IN ('paired','pending')
                   ORDER BY CASE status WHEN 'paired' THEN 0 ELSE 1 END, id DESC LIMIT 1""",
                (project_id,),
            ).fetchone()
            return dict(row) if row else None

    def revoke_mico_pairing(self, project_id: int) -> None:
        self.project(project_id)
        with self.lock, self.connect() as db:
            db.execute("UPDATE mico_pairings SET status='revoked' WHERE project_id=? AND status IN ('paired','pending')", (project_id,))

    def enqueue_mico_command(self, project_id: int, text: str) -> dict:
        clean = text.strip()
        if not clean or len(clean) > 6000:
            raise ValueError("Polecenie musi mieć 1–6000 znaków.")
        self.project(project_id)
        cmd_id = f"cmd_{secrets.token_hex(8)}"
        with self.lock, self.connect() as db:
            pairing = db.execute(
                "SELECT id FROM mico_pairings WHERE project_id=? AND status='paired' ORDER BY id DESC LIMIT 1",
                (project_id,),
            ).fetchone()
            pairing_id = pairing["id"] if pairing else None
            db.execute(
                "INSERT INTO mico_commands(id,project_id,pairing_id,text,status) VALUES(?,?,?,?,?)",
                (cmd_id, project_id, pairing_id, clean, "queued"),
            )
            db.execute(
                "INSERT INTO chat_messages(project_id,role,content,model,command_id) VALUES(?,?,?,?,?)",
                (project_id, "user", clean, "chatgpt-bridge", cmd_id),
            )
            row = db.execute("SELECT * FROM mico_commands WHERE id=?", (cmd_id,)).fetchone()
            msg = db.execute(
                "SELECT id,project_id,role,content,model,command_id,created_at FROM chat_messages WHERE command_id=? ORDER BY id DESC LIMIT 1",
                (cmd_id,),
            ).fetchone()
            return {"command": dict(row), "message": dict(msg)}

    def claim_next_mico_command(self, bridge_token: str) -> dict | None:
        pairing = self.pairing_by_token(bridge_token)
        with self.lock, self.connect() as db:
            row = db.execute(
                "SELECT * FROM mico_commands WHERE project_id=? AND status='queued' ORDER BY created_at ASC, rowid ASC LIMIT 1",
                (pairing["project_id"],),
            ).fetchone()
            if not row:
                return None
            db.execute(
                "UPDATE mico_commands SET status='dispatched', pairing_id=?, dispatched_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='queued'",
                (pairing["id"], row["id"]),
            )
            return {"command_id": row["id"], "project_id": row["project_id"], "text": row["text"]}

    def update_mico_command_status(self, bridge_token: str, command_id: str, status: str, detail: str = "") -> dict:
        allowed = {"waiting", "awaiting_confirmation", "completed", "failed"}
        if status not in allowed:
            raise ValueError("Unsupported command status")
        pairing = self.pairing_by_token(bridge_token)
        with self.lock, self.connect() as db:
            row = db.execute("SELECT * FROM mico_commands WHERE id=? AND project_id=?", (command_id, pairing["project_id"])).fetchone()
            if not row:
                raise KeyError("Unknown Mico command")
            # Never allow a late 'waiting'/'awaiting_confirmation' update to overwrite 'completed'.
            if row["status"] == "completed" and status != "completed":
                return dict(row)
            db.execute(
                "UPDATE mico_commands SET status=?, widget_detail=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                (status, detail.strip()[:500] or None, command_id),
            )
            updated = db.execute("SELECT * FROM mico_commands WHERE id=?", (command_id,)).fetchone()
            return dict(updated)

    def latest_active_command_id(self, project_id: int) -> str | None:
        with self.connect() as db:
            row = db.execute(
                "SELECT id FROM mico_commands WHERE project_id=? AND status IN ('waiting','dispatched') ORDER BY updated_at DESC, rowid DESC LIMIT 1",
                (project_id,),
            ).fetchone()
            return row["id"] if row else None

    def list_mico_commands(self, project_id: int, limit: int = 50) -> list[dict]:
        self.project(project_id)
        with self.connect() as db:
            rows = db.execute(
                "SELECT * FROM mico_commands WHERE project_id=? ORDER BY rowid DESC LIMIT ?",
                (project_id, min(max(limit, 1), 100)),
            ).fetchall()
            return [dict(r) for r in rows]

    def submit_mico_reply(self, command_id: str, text: str) -> dict:
        cmd_id = command_id.strip()
        clean_text = text.strip()
        if not cmd_id:
            raise ValueError("Brak identyfikatora polecenia (command_id).")
        if not clean_text or len(clean_text) > 20_000:
            raise ValueError("Treść odpowiedzi musi mieć 1–20000 znaków.")
        with self.lock, self.connect() as db:
            cmd = db.execute("SELECT * FROM mico_commands WHERE id=?", (cmd_id,)).fetchone()
            if not cmd:
                raise KeyError("Nieznane polecenie Mico.")
            project_id = cmd["project_id"]
            if not db.execute("SELECT 1 FROM projects WHERE id=?", (project_id,)).fetchone():
                raise KeyError("Nieznany projekt dla tego polecenia.")
            pairing_id = cmd["pairing_id"]
            if pairing_id is not None:
                pairing = db.execute(
                    "SELECT id FROM mico_pairings WHERE id=? AND project_id=? AND status='paired'",
                    (pairing_id, project_id),
                ).fetchone()
            else:
                pairing = db.execute(
                    "SELECT id FROM mico_pairings WHERE project_id=? AND status='paired' ORDER BY id DESC LIMIT 1",
                    (project_id,),
                ).fetchone()
            if not pairing:
                raise PermissionError("Polecenie nie należy do aktywnie sparowanej rozmowy dla tego projektu.")

            existing = db.execute(
                "SELECT id FROM chat_messages WHERE project_id=? AND role='assistant' AND command_id=? LIMIT 1",
                (project_id, cmd_id),
            ).fetchone()
            if existing:
                db.execute(
                    "UPDATE mico_commands SET status='completed', updated_at=CURRENT_TIMESTAMP WHERE id=?",
                    (cmd_id,),
                )
                return {
                    "ok": True,
                    "command_id": cmd_id,
                    "project_id": project_id,
                    "status": "completed",
                    "duplicate": True,
                    "message_id": existing["id"],
                }

            cur = db.execute(
                "INSERT INTO chat_messages(project_id,role,content,model,command_id) VALUES(?,?,?,?,?)",
                (project_id, "assistant", clean_text, "chatgpt-bridge", cmd_id),
            )
            db.execute(
                "UPDATE mico_commands SET status='completed', widget_detail=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                (cmd_id,),
            )
            return {
                "ok": True,
                "command_id": cmd_id,
                "project_id": project_id,
                "status": "completed",
                "duplicate": False,
                "message_id": cur.lastrowid,
            }

    def read_app_chat(self, project_id: int, limit: int = 20) -> dict:
        self.project(project_id)
        bounded = min(max(int(limit), 1), 50)
        with self.lock, self.connect() as db:
            pending_rows = db.execute(
                """SELECT id, text, status, created_at FROM mico_commands
                   WHERE project_id=? AND status IN ('queued','dispatched','waiting')
                   ORDER BY rowid ASC LIMIT 20""",
                (project_id,),
            ).fetchall()
            db.execute(
                "UPDATE mico_commands SET status='waiting', updated_at=CURRENT_TIMESTAMP WHERE project_id=? AND status='queued'",
                (project_id,),
            )
            msg_rows = db.execute(
                """SELECT role, content, command_id, created_at FROM chat_messages
                   WHERE project_id=? ORDER BY id DESC LIMIT ?""",
                (project_id, bounded),
            ).fetchall()
        messages = [
            {
                "role": r["role"],
                "content": r["content"],
                "command_id": r["command_id"],
                "created_at": r["created_at"],
            }
            for r in reversed(msg_rows)
        ]
        pending_commands = [
            {
                "command_id": r["id"],
                "text": r["text"],
                "status": "waiting" if r["status"] == "queued" else r["status"],
                "created_at": r["created_at"],
            }
            for r in pending_rows
        ]
        return {"project_id": project_id, "pending_commands": pending_commands, "messages": messages}

    def reply_app_chat(self, project_id: int, command_id: str, text: str) -> dict:
        self.project(project_id)
        cmd_id = command_id.strip()
        clean_text = text.strip()
        if not cmd_id:
            raise ValueError("Missing command_id.")
        if not clean_text or len(clean_text) > 20_000:
            raise ValueError("Reply text must be 1–20000 characters.")
        with self.lock, self.connect() as db:
            cmd = db.execute(
                "SELECT * FROM mico_commands WHERE id=? AND project_id=?",
                (cmd_id, project_id),
            ).fetchone()
            if not cmd:
                raise KeyError("Unknown command for this project.")
            existing = db.execute(
                "SELECT id FROM chat_messages WHERE project_id=? AND role='assistant' AND command_id=? LIMIT 1",
                (project_id, cmd_id),
            ).fetchone()
            if existing:
                db.execute(
                    "UPDATE mico_commands SET status='completed', widget_detail=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                    (cmd_id,),
                )
                return {"ok": True, "command_id": cmd_id, "status": "completed", "duplicate": True}
            cur = db.execute(
                "INSERT INTO chat_messages(project_id,role,content,model,command_id) VALUES(?,?,?,?,?)",
                (project_id, "assistant", clean_text, "chatgpt-bridge", cmd_id),
            )
            db.execute(
                "UPDATE mico_commands SET status='completed', widget_detail=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                (cmd_id,),
            )
            return {
                "ok": True,
                "command_id": cmd_id,
                "status": "completed",
                "duplicate": False,
                "message_id": cur.lastrowid,
            }
