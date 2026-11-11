"""Manual packaged-server smoke test: python tests/smoke_exe.py <port>."""
import asyncio
import sys

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from mcp_code.server import token_file


async def main(port: int):
    url = f"http://127.0.0.1:{port}"
    async with httpx.AsyncClient(timeout=5) as client:
        assert (await client.get(url + "/healthz")).status_code == 200
        assert (await client.get(url + "/.well-known/oauth-protected-resource/mcp")).status_code == 404
        assert (await client.get(url + "/.well-known/oauth-protected-resource")).status_code == 404
        assert (await client.post(url + "/mcp", json={})).status_code == 401
        assert (await client.get(url + "/mcp")).status_code == 401
    token = token_file().read_text(encoding="ascii").strip()
    async with httpx.AsyncClient(headers={"Authorization": token}, timeout=10) as client:
        async with streamable_http_client(url + "/mcp", http_client=client) as (incoming, outgoing, _):
            async with ClientSession(incoming, outgoing) as session:
                await session.initialize()
                result = await session.list_tools()
                assert len(result.tools) == 22
                print(f"Packaged MCP server: {len(result.tools)} tools; OAuth discovery 404; unauthenticated MCP 401")


if __name__ == "__main__":
    asyncio.run(main(int(sys.argv[1])))
