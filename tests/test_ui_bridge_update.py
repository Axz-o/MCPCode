from __future__ import annotations

import hashlib
import io
import json
import urllib.error
from unittest.mock import patch

import pytest

from mcp_code.service import Service
from mcp_code.store import Store
from mcp_code.ui_bridge import DesktopBridge, MAX_INSTALLER_BYTES, _parse_semver


def test_parse_semver_orders_stable_above_prerelease() -> None:
    assert _parse_semver("v0.1.0") > _parse_semver("v0.1.0-alpha")
    assert _parse_semver("v0.2.0-alpha") > _parse_semver("v0.1.0")
    assert _parse_semver("v0.1.1") > _parse_semver("0.1.0")
    assert _parse_semver("v0.3.0-rc.1") > _parse_semver("v0.2.0")
    assert _parse_semver("0.3.0rc1") > _parse_semver("0.2.0")
    assert _parse_semver("v0.3.0") > _parse_semver("v0.3.0-rc.1")
    assert _parse_semver("v0.3.0-rc.2") > _parse_semver("v0.3.0-rc.1")
    assert not (_parse_semver("v0.3.0-rc.1") > _parse_semver("v0.3.0"))


def test_check_app_update_detects_newer_release(tmp_path) -> None:
    bridge = DesktopBridge(Service(Store(tmp_path / "state.sqlite3")))
    payload = json.dumps([
        {
            "tag_name": "v9.9.9",
            "draft": False,
            "prerelease": False,
            "html_url": "https://github.com/Axz-o/MCPCode/releases/tag/v9.9.9",
            "assets": [
                {
                    "name": "MCP.Code_9.9.9_x64-setup.exe",
                    "browser_download_url": "https://github.com/Axz-o/MCPCode/releases/download/v9.9.9/MCP.Code_9.9.9_x64-setup.exe",
                }
            ],
        }
    ]).encode("utf-8")

    class FakeResp(io.BytesIO):
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False

    with patch("urllib.request.urlopen", return_value=FakeResp(payload)):
        res = bridge.dispatch("check_app_update", {})

    assert res["checked"] is True
    assert res["update_available"] is True
    assert res["latest_version"] == "v9.9.9"
    assert res["download_url"].endswith("MCP.Code_9.9.9_x64-setup.exe")


def test_check_app_update_handles_http_404_cleanly(tmp_path) -> None:
    bridge = DesktopBridge(Service(Store(tmp_path / "state.sqlite3")))
    err = urllib.error.HTTPError(
        "https://api.github.com/repos/Axz-o/MCPCode/releases",
        404,
        "Not Found",
        {},
        None,
    )
    with patch("urllib.request.urlopen", side_effect=err):
        res = bridge.dispatch("check_app_update", {})

    assert res["checked"] is False
    assert res["update_available"] is False
    assert res["error"]


def test_check_app_update_detects_prerelease_candidate(tmp_path) -> None:
    bridge = DesktopBridge(Service(Store(tmp_path / "state.sqlite3")))
    payload = json.dumps([
        {
            "tag_name": "v9.9.9-rc.1",
            "draft": False,
            "prerelease": True,
            "html_url": "https://github.com/Axz-o/MCPCode/releases/tag/v9.9.9-rc.1",
            "assets": [
                {
                    "name": "MCP.Code_9.9.9-rc.1_x64-setup.exe",
                    "browser_download_url": "https://github.com/Axz-o/MCPCode/releases/download/v9.9.9-rc.1/MCP.Code_9.9.9-rc.1_x64-setup.exe",
                }
            ],
        }
    ]).encode("utf-8")

    class FakeResp(io.BytesIO):
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False

    with patch("urllib.request.urlopen", return_value=FakeResp(payload)):
        res = bridge.dispatch("check_app_update", {})

    assert res["checked"] is True
    assert res["update_available"] is True
    assert res["prerelease"] is True
    assert res["latest_version"] == "v9.9.9-rc.1"


def test_launch_app_update_verifies_sha256_and_blocks_bad_repo_checksum_and_oversize(tmp_path) -> None:
    bridge = DesktopBridge(Service(Store(tmp_path / "state.sqlite3")))
    valid_url = "https://github.com/Axz-o/MCPCode/releases/download/v0.3.0-rc.1/MCP.Code_0.3.0-rc.1_x64-setup.exe"
    installer_bytes = b"MZ-installer-payload"
    good_sha = hashlib.sha256(installer_bytes).hexdigest()
    good_manifest = f"{good_sha}  MCP.Code_0.3.0-rc.1_x64-setup.exe\n".encode("utf-8")

    class FakeResp(io.BytesIO):
        def __init__(self, data: bytes, headers: dict[str, str] | None = None):
            super().__init__(data)
            self.headers = headers or {}
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False

    # 1. Valid checksum allows launching installer
    def fake_open_ok(req, timeout=0):
        url = req.full_url if hasattr(req, "full_url") else str(req)
        if url.endswith(".sha256"):
            return FakeResp(good_manifest)
        return FakeResp(installer_bytes)

    with patch("urllib.request.urlopen", side_effect=fake_open_ok), patch("os.startfile", create=True) as mock_start:
        res = bridge.dispatch("launch_app_update", {"download_url": valid_url})
    assert res["launched"] is True
    assert res["sha256"] == good_sha
    import os as _os
    assert mock_start.call_count == (1 if _os.name == "nt" else 0)

    # 2. Wrong checksum blocks launch and does not leave/run file
    bad_manifest = f"{'0' * 64}  MCP.Code_0.3.0-rc.1_x64-setup.exe\n".encode("utf-8")
    def fake_open_bad_sha(req, timeout=0):
        url = req.full_url if hasattr(req, "full_url") else str(req)
        if url.endswith(".sha256"):
            return FakeResp(bad_manifest)
        return FakeResp(installer_bytes)

    with patch("urllib.request.urlopen", side_effect=fake_open_bad_sha), patch("os.startfile", create=True) as mock_start:
        with pytest.raises(ValueError, match="SHA-256 verification failed"):
            bridge.dispatch("launch_app_update", {"download_url": valid_url})
        assert mock_start.call_count == 0

    # 3. Missing .sha256 blocks launch
    err_404 = urllib.error.HTTPError(f"{valid_url}.sha256", 404, "Not Found", {}, None)
    with patch("urllib.request.urlopen", side_effect=err_404), patch("os.startfile", create=True) as mock_start:
        with pytest.raises(ValueError, match="checksum"):
            bridge.dispatch("launch_app_update", {"download_url": valid_url})
        assert mock_start.call_count == 0

    # 4. Invalid checksum format is rejected
    for bad_fmt in (b"not-a-hash  MCP.Code_0.3.0-rc.1_x64-setup.exe\n", f"{good_sha}  other.exe\n".encode("utf-8")):
        with patch("urllib.request.urlopen", return_value=FakeResp(bad_fmt)), patch("os.startfile", create=True) as mock_start:
            with pytest.raises(ValueError):
                bridge.dispatch("launch_app_update", {"download_url": valid_url})
            assert mock_start.call_count == 0

    # 5. Oversize (>250 MiB) blocked both with Content-Length and without Content-Length
    with patch(
        "urllib.request.urlopen",
        side_effect=[FakeResp(good_manifest), FakeResp(b"MZ", {"Content-Length": str(MAX_INSTALLER_BYTES + 1)})],
    ), patch("os.startfile", create=True) as mock_start:
        with pytest.raises(ValueError, match="250 MiB"):
            bridge.dispatch("launch_app_update", {"download_url": valid_url})
        assert mock_start.call_count == 0

    class FakeChunkedStream:
        headers: dict[str, str] = {}
        def __init__(self):
            self._calls = 0
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def read(self, n=-1):
            self._calls += 1
            if self._calls <= 4005:
                return b"A" * (64 * 1024)
            return b""

    with patch(
        "urllib.request.urlopen",
        side_effect=[FakeResp(good_manifest), FakeChunkedStream()],
    ), patch("os.startfile", create=True) as mock_start:
        with pytest.raises(ValueError, match="250 MiB"):
            bridge.dispatch("launch_app_update", {"download_url": valid_url})
        assert mock_start.call_count == 0

    # 6. Disallowed repo / URL (including ax-labs or http://) is rejected
    for bad_url in (
        "https://github.com/ax-labs/MCPCode/releases/download/v0.2.0/MCP.Code_0.2.0_x64-setup.exe",
        "https://github.com/other/MCPCode/releases/download/v0.2.0/MCP.Code_0.2.0_x64-setup.exe",
        "http://github.com/Axz-o/MCPCode/releases/download/v0.2.0/MCP.Code_0.2.0_x64-setup.exe",
    ):
        with pytest.raises(ValueError, match="Unsupported update download URL"):
            bridge.dispatch("launch_app_update", {"download_url": bad_url})
