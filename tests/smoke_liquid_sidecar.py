"""Smoke test the packaged private bridge without touching the user's local database."""
import json
import os
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

import httpx


def main() -> int:
    exe = Path(__file__).resolve().parents[1] / "ui" / "src-tauri" / "binaries" / "mcp-code-sidecar.exe"
    if not exe.is_file():
        raise SystemExit(f"Missing sidecar: {exe}")
    with tempfile.TemporaryDirectory() as data_dir:
        env = os.environ.copy()
        env["LOCALAPPDATA"] = data_dir
        env["PYTHONIOENCODING"] = "cp1252"
        process = subprocess.Popen([str(exe)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.PIPE, text=True, encoding="utf-8", env=env)
        try:
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]

            def request(id: int, method: str, params: dict | None = None):
                process.stdin.write(json.dumps({"id": id, "method": method, "params": params or {}}) + "\n")
                process.stdin.flush()
                line = process.stdout.readline()
                if not line:
                    raise RuntimeError(f"Sidecar exited: {process.stderr.read()[:1000]}")
                result = json.loads(line)
                assert result["id"] == id, result
                assert result["ok"], result
                return result["result"]

            snapshot = request(1, "snapshot")
            assert snapshot["projects"] == []
            status = request(2, "start_mcp", {"port": port})
            assert status["state"] == "running", status
            assert httpx.get(f"http://127.0.0.1:{port}/.well-known/oauth-protected-resource/mcp").status_code == 404
            assert httpx.get(f"http://127.0.0.1:{port}/mcp").status_code == 401
            assert request(3, "stop_mcp")["state"] == "stopped"
            project_dir = Path(data_dir) / "zażółć"
            project_dir.mkdir()
            assert request(4, "add_project", {"root": str(project_dir)})["name"] == project_dir.name
            process.stdin.close()
            assert process.wait(timeout=10) == 0
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=5)
    print("Packaged sidecar: UTF-8 IPC OK, OAuth discovery 404, unauthenticated MCP 401")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
