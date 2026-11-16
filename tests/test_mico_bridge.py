"""Tests for the Mico -> ChatGPT MCP Apps widget bridge and approval flow."""
from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from mcp_code.mico_widget import MICO_WIDGET_URI
from mcp_code.server import create_server
from mcp_code.service import Service
from mcp_code.store import Store


def test_mico_pairing_and_idempotent_command_queue(tmp_path: Path):
    store = Store(tmp_path / "state.db")
    service = Service(store)
    proj_dir = tmp_path / "test_proj"
    proj_dir.mkdir()
    pid = service.add_project(str(proj_dir), "test")["id"]

    pairing = store.create_mico_pairing(pid)
    assert pairing["status"] == "pending"
    assert pairing["code"].startswith("MICO-")

    paired = store.pair_mico_widget(pairing["code"], "chatgpt.com")
    assert paired["project_id"] == pid
    assert paired["project_name"] == "test"
    token = paired["bridge_token"]

    # One-time code cannot be reused
    with pytest.raises(ValueError):
        store.pair_mico_widget(pairing["code"])

    queued = store.enqueue_mico_command(pid, "Odpowiedz tylko MICO_OK")
    cmd_id = queued["command"]["id"]
    assert queued["command"]["status"] == "queued"
    assert queued["message"]["command_id"] == cmd_id

    # First poll claims the command
    claimed = store.claim_next_mico_command(token)
    assert claimed is not None
    assert claimed["command_id"] == cmd_id
    assert claimed["text"] == "Odpowiedz tylko MICO_OK"

    # Second poll / widget refresh must NOT return the same command again
    assert store.claim_next_mico_command(token) is None

    # Status updates: waiting (Oczekuje na odpowiedź) and awaiting_confirmation (Wymaga potwierdzenia)
    waiting = store.update_mico_command_status(token, cmd_id, "waiting", "Wysłano przez ui/message")
    assert waiting["status"] == "waiting"

    # Submit reply via submit_mico_reply -> stores single assistant reply & sets completed
    reply1 = store.submit_mico_reply(cmd_id, "MICO_OK")
    assert reply1["status"] == "completed"
    assert reply1["duplicate"] is False
    reply2 = store.submit_mico_reply(cmd_id, "MICO_OK duplicate")
    assert reply2["duplicate"] is True

    msgs = store.chat_messages(pid)
    assistant_msgs = [m for m in msgs if m["role"] == "assistant" and m["command_id"] == cmd_id]
    assert len(assistant_msgs) == 1
    assert assistant_msgs[0]["content"] == "MICO_OK"

    # Revoking pairing blocks new submit_mico_reply
    cmd2 = store.enqueue_mico_command(pid, "Test after revoke")["command"]["id"]
    store.revoke_mico_pairing(pid)
    with pytest.raises(PermissionError):
        store.submit_mico_reply(cmd2, "Should fail")


def test_mico_command_links_change_and_reject_vs_approve(tmp_path: Path):
    store = Store(tmp_path / "state.db")
    service = Service(store)
    proj_dir = tmp_path / "test"
    proj_dir.mkdir()
    readme = proj_dir / "README.md"
    readme.write_text("# Old Header\n\nBody\n", encoding="utf-8")

    pid = service.add_project(str(proj_dir), "test")["id"]
    store.permissions(pid, can_read=True, can_edit=True)
    pairing = store.create_mico_pairing(pid)
    paired = store.pair_mico_widget(pairing["code"])
    token = paired["bridge_token"]

    queued = store.enqueue_mico_command(pid, "Zmień nagłówek testowego README.md na MICO TEST")
    cmd_id = queued["command"]["id"]
    store.claim_next_mico_command(token)
    store.update_mico_command_status(token, cmd_id, "waiting", "")

    # Stage change without explicit command_id -> auto-links to active Mico command
    staged1 = service.stage(pid, "patch", "README.md", "# MICO TEST", old_text="# Old Header")
    assert staged1["command_id"] == cmd_id
    assert readme.read_text(encoding="utf-8") == "# Old Header\n\nBody\n"

    # Reject leaves file untouched
    service.reject(staged1["change_id"])
    assert readme.read_text(encoding="utf-8") == "# Old Header\n\nBody\n"

    # Re-stage and Approve writes exact diff
    staged2 = service.stage(pid, "patch", "README.md", "# MICO TEST", old_text="# Old Header")
    assert staged2["command_id"] == cmd_id
    service.approve(staged2["change_id"])
    assert readme.read_text(encoding="utf-8") == "# MICO TEST\n\nBody\n"


def test_mcp_server_exposes_mico_apps_widget_and_tools(tmp_path: Path):
    store = Store(tmp_path / "state.db")
    service = Service(store)
    mcp, _, _ = create_server(service, port=8765, token="Bearer test-token")

    async def inspect():
        tools = await mcp.list_tools()
        resources = await mcp.list_resources()
        widget_contents = await mcp.read_resource(MICO_WIDGET_URI)
        return tools, resources, widget_contents

    tools, resources, widget_contents = asyncio.run(inspect())
    by_name = {t.name: t for t in tools}
    assert "connect_mico_widget" in by_name
    assert "pair_mico_widget" in by_name
    assert "poll_mico_command" in by_name
    assert "report_mico_command_status" in by_name
    assert "submit_mico_reply" in by_name
    assert by_name["connect_mico_widget"].meta["ui"]["resourceUri"] == MICO_WIDGET_URI

    res_uris = {str(r.uri): r for r in resources}
    assert MICO_WIDGET_URI in res_uris
    assert res_uris[MICO_WIDGET_URI].mimeType == "text/html;profile=mcp-app"

    html = "".join(part.content for part in widget_contents)
    assert "ui/initialize" in html
    assert "ui/message" in html
    assert "submit_mico_reply" in html
    assert 'target: "active"' in html
    assert "send: true" in html
    assert r'\n\n[Mico command_id: ' in html

    # Verify the embedded <script> has valid JavaScript syntax (no Python-unescaped \n or \")
    import re, shutil, subprocess
    node = shutil.which("node")
    if node:
        match = re.search(r"<script>([\s\S]*?)</script>", html)
        assert match is not None
        js_file = tmp_path / "widget.js"
        js_file.write_text(match.group(1), encoding="utf-8")
        proc = subprocess.run([node, "--check", str(js_file)], capture_output=True, text=True)
        assert proc.returncode == 0, f"Widget JS syntax error: {proc.stderr}"


def test_late_waiting_does_not_overwrite_completed(tmp_path: Path) -> None:
    proj_dir = tmp_path / "proj"
    proj_dir.mkdir()
    store = Store(tmp_path / "state.db")
    pid = store.add_project("proj", str(proj_dir))
    pairing = store.create_mico_pairing(pid)
    paired = store.pair_mico_widget(pairing["code"], "chatgpt.com")
    queued = store.enqueue_mico_command(pid, "halo")
    cmd_id = queued["command"]["id"]
    store.claim_next_mico_command(paired["bridge_token"])

    # Model calls submit_mico_reply before widget's report_mico_command_status("waiting") lands
    store.submit_mico_reply(cmd_id, "Cześć!")
    late = store.update_mico_command_status(paired["bridge_token"], cmd_id, "waiting", "Spóźniony status")
    assert late["status"] == "completed"
