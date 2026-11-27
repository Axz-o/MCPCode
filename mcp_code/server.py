"""Official MCP Python SDK, Streamable HTTP, loopback bearer guard."""
from __future__ import annotations

import hmac
import os
import secrets
import time
from pathlib import Path
from typing import Any

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations

from .mico_widget import MICO_WIDGET_HTML, MICO_WIDGET_URI
from .service import Service
from .store import default_db
from .tasks import TaskRunner, detect


def token_file() -> Path:
    return default_db().with_name("mcp-token.txt")


def local_token() -> str:
    path = token_file()
    if not path.exists():
        try:
            with path.open("x", encoding="ascii") as stream:
                stream.write("Bearer " + secrets.token_urlsafe(48))
        except FileExistsError:
            pass
        try:
            path.chmod(0o600)
        except OSError:
            pass
    return path.read_text(encoding="ascii").strip()


class BearerGuard:
    def __init__(self, app, token: str):
        self.app, self.token = app, token
        self.last_seen: float | None = None

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            if scope["path"] == "/healthz":
                await send({"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"application/json")]})
                await send({"type": "http.response.body", "body": b'{"status":"ok"}'})
                return
            # No OAuth provider is configured. Discovery must report absence,
            # including to clients without the local MCP bearer token.
            if scope["path"] == "/.well-known" or scope["path"].startswith("/.well-known/"):
                await send({"type": "http.response.start", "status": 404, "headers": [(b"content-type", b"application/json")]})
                await send({"type": "http.response.body", "body": b'{"error":"not_found"}'})
                return
            header = dict(scope.get("headers", [])).get(b"authorization", b"").decode("ascii", errors="ignore")
            if not hmac.compare_digest(header, self.token):
                await send({"type": "http.response.start", "status": 401, "headers": [(b"content-type", b"application/json")]})
                await send({"type": "http.response.body", "body": b'{"error":"unauthorized"}'})
                return
            self.last_seen = time.monotonic()
        await self.app(scope, receive, send)


def create_server(service: Service | None = None, *, host="127.0.0.1", port=8765, token: str | None = None):
    if host != "127.0.0.1":
        raise ValueError("MCP Code only listens on 127.0.0.1")
    service = service or Service()
    runner = TaskRunner(service)
    mcp = FastMCP("MCP Code 1.0", instructions="Operate only on locally added projects. Edits and tasks require local approval in MCP Code.",
                  host=host, port=port, streamable_http_path="/mcp", stateless_http=False,
                  max_request_body_size=2_500_000, max_sessions=1000, session_idle_timeout=1800)
    read = ToolAnnotations(readOnlyHint=True)
    write = ToolAnnotations(readOnlyHint=False, destructiveHint=False)
    destructive = ToolAnnotations(readOnlyHint=False, destructiveHint=True)

    @mcp.tool(structured_output=True, description="List locally approved projects and their permissions.", annotations=read)
    def list_projects() -> dict[str, Any]:
        return {"projects": service.list_projects()}

    @mcp.tool(structured_output=True, description="List immediate entries in an approved project directory with pagination. Paths are project relative.", annotations=read)
    def list_files(project_id: int, path: str = ".", offset: int = 0, limit: int = 100) -> dict[str, Any]:
        return service.list_files(project_id, path, offset, limit)

    @mcp.tool(structured_output=True, description="Read a page of UTF-8 text from a project file. Secret files are blocked.", annotations=read)
    def read_file(project_id: int, path: str, start_line: int = 1, max_lines: int = 300) -> dict[str, Any]:
        return service.read_file(project_id, path, start_line, max_lines)

    @mcp.tool(structured_output=True, description="Find file names in an approved project. Results are paged.", annotations=read)
    def search_files(project_id: int, query: str, offset: int = 0, limit: int = 100) -> dict[str, Any]:
        return service.search_files(project_id, query, offset, limit)

    @mcp.tool(structured_output=True, description="Search UTF-8 source content with paged results; excludes secrets and build folders.", annotations=read)
    def search_code(project_id: int, query: str, offset: int = 0, limit: int = 100) -> dict[str, Any]:
        return service.search_code(project_id, query, offset, limit)

    @mcp.tool(structured_output=True, description="Get a bounded directory tree for a project.", annotations=read)
    def get_project_structure(project_id: int, path: str = ".", depth: int = 3, limit: int = 500) -> dict[str, Any]:
        return service.structure(project_id, path, depth, limit)

    @mcp.tool(structured_output=True, description="Get safe file or directory metadata and a hash for small files.", annotations=read)
    def get_file_metadata(project_id: int, path: str) -> dict[str, Any]:
        return service.metadata(project_id, path)

    @mcp.tool(structured_output=True, description="Propose a new UTF-8 file. A local user must review the diff and approve.", annotations=write)
    def create_file(project_id: int, path: str, content: str, command_id: str | None = None) -> dict[str, Any]:
        return service.stage(project_id, "create", path, content, command_id=command_id)

    @mcp.tool(structured_output=True, description="Propose replacing a UTF-8 file. A local user must approve; concurrent edits cause a conflict.", annotations=write)
    def write_file(project_id: int, path: str, content: str, command_id: str | None = None) -> dict[str, Any]:
        return service.stage(project_id, "write", path, content, command_id=command_id)

    @mcp.tool(structured_output=True, description="Propose an exact, unique text replacement in a file. A local user must approve.", annotations=write)
    def apply_patch(project_id: int, path: str, old_text: str, new_text: str, command_id: str | None = None) -> dict[str, Any]:
        return service.stage(project_id, "patch", path, new_text, old_text=old_text, command_id=command_id)

    @mcp.tool(structured_output=True, description="Propose deleting one file. Directories and project roots cannot be deleted. Local approval required.", annotations=destructive)
    def delete_file(project_id: int, path: str, command_id: str | None = None) -> dict[str, Any]:
        return service.stage(project_id, "delete", path, command_id=command_id)

    @mcp.tool(structured_output=True, description="Propose renaming one file within a project. Local approval required.", annotations=write)
    def rename_file(project_id: int, path: str, destination: str, command_id: str | None = None) -> dict[str, Any]:
        return service.stage(project_id, "rename", path, destination=destination, command_id=command_id)

    @mcp.tool(structured_output=True, description="Propose a single directory creation. Parent directory must exist. Local approval required.", annotations=write)
    def create_directory(project_id: int, path: str, command_id: str | None = None) -> dict[str, Any]:
        return service.stage(project_id, "mkdir", path, command_id=command_id)

    @mcp.tool(structured_output=True, description="Read the diff for a staged or approved change.", annotations=read)
    def get_file_diff(change_id: int) -> dict[str, Any]:
        row = service.store.change(change_id)
        service._project(row["project_id"])
        return {"change_id": change_id, "status": row["status"], "diff": service.diff(change_id)}

    @mcp.tool(structured_output=True, description="Request rollback of an approved change; requires separate local approval.", annotations=destructive)
    def rollback_change(change_id: int) -> dict[str, Any]:
        return service.request_rollback(change_id)

    @mcp.tool(structured_output=True, description="Detect supported project types from known manifest files.", annotations=read)
    def detect_project_type(project_id: int) -> dict[str, Any]:
        return {"types": detect(Path(service._project(project_id)["root"]))}

    @mcp.tool(structured_output=True, description="List explicit build and test tasks available for a project.", annotations=read)
    def list_available_tasks(project_id: int) -> dict[str, Any]:
        return {"tasks": runner.list_tasks(project_id)}

    @mcp.tool(structured_output=True, description="Request a catalogued build task. Runs only after local approval.", annotations=write)
    def run_build(project_id: int, task_key: str) -> dict[str, Any]:
        if "build" not in task_key and "compile" not in task_key:
            raise ValueError("Choose a build task key")
        return runner.request(project_id, task_key)

    @mcp.tool(structured_output=True, description="Request a catalogued test task. Runs only after local approval.", annotations=write)
    def run_tests(project_id: int, task_key: str) -> dict[str, Any]:
        if "test" not in task_key:
            raise ValueError("Choose a test task key")
        return runner.request(project_id, task_key)

    @mcp.tool(structured_output=True, description="Read status and bounded output for a requested task.", annotations=read)
    def get_build_output(task_id: int) -> dict[str, Any]:
        row = service.store.task(task_id)
        service._project(row["project_id"])
        return row

    @mcp.tool(structured_output=True, description="Read short Git status without executing arbitrary shell commands.", annotations=read)
    def get_git_status(project_id: int) -> dict[str, Any]:
        return service.git(project_id)

    @mcp.tool(structured_output=True, description="Read bounded unstaged Git diff without executing arbitrary shell commands.", annotations=read)
    def get_git_diff(project_id: int) -> dict[str, Any]:
        return service.git(project_id, diff=True)

    @mcp.resource(
        MICO_WIDGET_URI,
        name="Połącz z Mico",
        description="Widżet MCP Apps łączący zwykłą rozmowę ChatGPT z desktopowym MCP Code.",
        mime_type="text/html;profile=mcp-app",
    )
    def mico_bridge_widget() -> str:
        return MICO_WIDGET_HTML

    @mcp.tool(
        structured_output=True,
        description="Open the 'Połącz z Mico' MCP Apps widget to pair this ChatGPT conversation with desktop MCP Code.",
        annotations=read,
        meta={"ui": {"resourceUri": MICO_WIDGET_URI}, "openai/outputTemplate": MICO_WIDGET_URI},
    )
    def connect_mico_widget() -> dict[str, Any]:
        return {
            "widget_uri": MICO_WIDGET_URI,
            "title": "Połącz z Mico",
            "instructions": "Wpisz w widżecie jednorazowy kod parowania wygenerowany w desktopowym MCP Code.",
        }

    @mcp.tool(
        structured_output=True,
        description="Pair the 'Połącz z Mico' widget with desktop MCP Code using a one-time pairing code.",
        annotations=write,
        meta={"ui": {"visibility": ["model", "app"]}},
    )
    def pair_mico_widget(code: str, conversation_label: str = "") -> dict[str, Any]:
        return service.store.pair_mico_widget(code, conversation_label)

    @mcp.tool(
        structured_output=True,
        description="Fetch and atomically claim the next queued Mico command for this paired widget.",
        annotations=read,
        meta={"ui": {"visibility": ["model", "app"]}},
    )
    def poll_mico_command(bridge_token: str) -> dict[str, Any]:
        cmd = service.store.claim_next_mico_command(bridge_token)
        return {"command": cmd}

    @mcp.tool(
        structured_output=True,
        description="Report widget ui/message delivery status (waiting, awaiting_confirmation, completed, failed) back to desktop Mico.",
        annotations=read,
        meta={"ui": {"visibility": ["model", "app"]}},
    )
    def report_mico_command_status(bridge_token: str, command_id: str, status: str, detail: str = "") -> dict[str, Any]:
        return service.store.update_mico_command_status(bridge_token, command_id, status, detail)

    @mcp.tool(
        structured_output=True,
        description="Submit the final reply for a desktop Mico command so it appears under that command in desktop Mico.",
        annotations=write,
        meta={"ui": {"visibility": ["model", "app"]}},
    )
    def submit_mico_reply(command_id: str, text: str) -> dict[str, Any]:
        return service.store.submit_mico_reply(command_id, text)

    @mcp.tool(
        structured_output=True,
        description="Read recent chat messages and pending user commands from the bound project app chat.",
        annotations=read,
    )
    def read_app_chat(project_id: int, limit: int = 20) -> dict[str, Any]:
        return service.store.read_app_chat(project_id, limit)

    @mcp.tool(
        structured_output=True,
        description="Send a reply back to a pending user command in the bound project app chat.",
        annotations=write,
    )
    def reply_app_chat(project_id: int, command_id: str, text: str) -> dict[str, Any]:
        return service.store.reply_app_chat(project_id, command_id, text)

    return mcp, BearerGuard(mcp.streamable_http_app(), token or local_token()), runner


