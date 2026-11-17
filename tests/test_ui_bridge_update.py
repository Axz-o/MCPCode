from __future__ import annotations

import io
import json
import urllib.error
from unittest.mock import patch

from mcp_code.service import Service
from mcp_code.store import Store
from mcp_code.ui_bridge import DesktopBridge, _parse_semver


def test_parse_semver_orders_stable_above_prerelease() -> None:
    assert _parse_semver("v0.1.0") > _parse_semver("v0.1.0-alpha")
    assert _parse_semver("v0.2.0-alpha") > _parse_semver("v0.1.0")
    assert _parse_semver("v0.1.1") > _parse_semver("0.1.0")


def test_check_app_update_detects_newer_release(tmp_path) -> None:
    bridge = DesktopBridge(Service(Store(tmp_path / "state.sqlite3")))
    payload = json.dumps([
        {
            "tag_name": "v0.2.0",
            "draft": False,
            "prerelease": False,
            "html_url": "https://github.com/Axz-o/MCPCode/releases/tag/v0.2.0",
            "assets": [
                {
                    "name": "MCP.Code_0.2.0_x64-setup.exe",
                    "browser_download_url": "https://github.com/Axz-o/MCPCode/releases/download/v0.2.0/MCP.Code_0.2.0_x64-setup.exe",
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
    assert res["latest_version"] == "v0.2.0"
    assert res["download_url"].endswith("MCP.Code_0.2.0_x64-setup.exe")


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
