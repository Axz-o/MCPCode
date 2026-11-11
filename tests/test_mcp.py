import asyncio
import socket
import threading
import time

import httpx
import uvicorn
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from mcp_code.server import create_server
from mcp_code.service import Service
from mcp_code.store import Store


def test_oauth_discovery_is_404_without_metadata_or_bearer(tmp_path):
    _, app, _ = create_server(Service(Store(tmp_path / "state.db")), token="Bearer test-secret")

    async def exercise():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1") as client:
            for path in (
                "/.well-known/oauth-protected-resource/mcp",
                "/.well-known/oauth-protected-resource",
                "/.well-known/oauth-authorization-server",
                "/.well-known/openid-configuration",
            ):
                for headers in ({}, {"Authorization": "Bearer test-secret"}):
                    response = await client.get(path, headers=headers)
                    assert response.status_code == 404
                    assert response.json() == {"error": "not_found"}
            assert (await client.post("/mcp", json={})).status_code == 401
            assert (await client.get("/mcp")).status_code == 401

    asyncio.run(exercise())


def test_streamable_http_client(tmp_path):
    project = tmp_path / "project"; project.mkdir()
    (project / "hello.txt").write_text("MCP works\n", encoding="utf-8")
    service = Service(Store(tmp_path / "state.db"))
    project_id = service.add_project(str(project))["id"]
    service.store.permissions(project_id, can_edit=True)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0)); port = sock.getsockname()[1]
    _, app, _ = create_server(service, port=port, token="Bearer test-secret")
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error", access_log=False))
    thread = threading.Thread(target=server.run, daemon=True); thread.start()
    for _ in range(100):
        if server.started: break
        time.sleep(0.05)
    assert server.started

    async def exercise():
        url = f"http://127.0.0.1:{port}/mcp"
        async with httpx.AsyncClient() as client:
            missing_metadata = await client.get(f"http://127.0.0.1:{port}/.well-known/oauth-protected-resource/mcp")
            assert missing_metadata.status_code == 404
            denied = await client.post(url, json={"jsonrpc": "2.0", "method": "initialize", "id": 1})
            assert denied.status_code == 401
        async with httpx.AsyncClient(headers={"Authorization": "Bearer test-secret"}) as client:
            async with streamable_http_client(url, http_client=client) as (incoming, outgoing, _):
                async with ClientSession(incoming, outgoing) as session:
                    await session.initialize()
                    tools = await session.list_tools()
                    assert {"read_file", "write_file", "run_build"} <= {t.name for t in tools.tools}
                    result = await session.call_tool("read_file", {"project_id": project_id, "path": "hello.txt"})
                    assert not result.isError
                    assert result.structuredContent["content"] == "MCP works"
                    proposed = await session.call_tool("write_file", {"project_id": project_id, "path": "hello.txt", "content": "changed\n"})
                    assert not proposed.isError
                    assert proposed.structuredContent["status"] == "pending_local_approval"
                    assert (project / "hello.txt").read_text() == "MCP works\n"
                    service.approve(proposed.structuredContent["change_id"])
                    changed = await session.call_tool("read_file", {"project_id": project_id, "path": "hello.txt"})
                    assert changed.structuredContent["content"] == "changed"
    try:
        asyncio.run(exercise())
    finally:
        server.should_exit = True; thread.join(timeout=5)
