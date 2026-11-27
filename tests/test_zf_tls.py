"""Regression tests ensuring Zero Friction clients use the OS trust store with TLS verification enabled."""
from __future__ import annotations

import ast
import asyncio
from pathlib import Path
import ssl
import sys
import tempfile

import pytest

from mcp_code.zero_friction.desktop_agent import DesktopRelayAgent
from mcp_code.zero_friction.tls import (
    create_httpx_async_client,
    create_httpx_client,
    create_system_ssl_context,
)


def _extract_pool_ssl_context(client: object) -> ssl.SSLContext:
    transport = getattr(client, "_transport", None)
    pool = getattr(transport, "_pool", None)
    ctx = getattr(pool, "_ssl_context", None)
    assert isinstance(ctx, ssl.SSLContext)
    return ctx


def test_system_ssl_context_enforces_verification_and_loads_roots(monkeypatch: pytest.MonkeyPatch) -> None:
    if sys.platform == "win32":
        monkeypatch.delenv("SSL_CERT_FILE", raising=False)
        monkeypatch.delenv("SSL_CERT_DIR", raising=False)
    ctx = create_system_ssl_context()
    assert ctx.verify_mode == ssl.CERT_REQUIRED
    assert ctx.check_hostname is True
    stats = ctx.cert_store_stats()
    assert stats["x509_ca"] > 0
    if sys.platform == "win32":
        assert len(ssl.enum_certificates("ROOT")) > 0


def test_httpx_helpers_forbid_verify_false_and_keep_tls_enabled() -> None:
    with pytest.raises(ValueError, match="verify=False"):
        create_httpx_async_client(verify=False)
    with pytest.raises(ValueError, match="verify=False"):
        create_httpx_client(verify=False)

    async def _check() -> None:
        async with create_httpx_async_client(timeout=5.0) as ac:
            ctx = _extract_pool_ssl_context(ac)
            assert ctx.verify_mode == ssl.CERT_REQUIRED
            assert ctx.check_hostname is True

        with tempfile.TemporaryDirectory(prefix="mcp_zf_tls_") as tmp_str:
            agent = DesktopRelayAgent(
                gateway_url="https://example.invalid",
                secret_store_path=Path(tmp_str) / "dpapi.bin",
            )
            try:
                agent_ctx = _extract_pool_ssl_context(agent._http())
                assert agent_ctx.verify_mode == ssl.CERT_REQUIRED
                assert agent_ctx.check_hostname is True
            finally:
                await agent.stop()

    asyncio.run(_check())
    with create_httpx_client(timeout=5.0) as sc:
        sctx = _extract_pool_ssl_context(sc)
        assert sctx.verify_mode == ssl.CERT_REQUIRED
        assert sctx.check_hostname is True


def test_no_verify_false_in_zero_friction_package() -> None:
    pkg_dir = Path(__file__).resolve().parent.parent / "mcp_code" / "zero_friction"
    for py_file in pkg_dir.glob("*.py"):
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                for kw in node.keywords:
                    if kw.arg == "verify" and isinstance(kw.value, ast.Constant) and kw.value.value is False:
                        raise AssertionError(f"Forbidden verify=False call in {py_file.name}:{node.lineno}")
                if py_file.name != "tls.py" and isinstance(node.func, ast.Attribute):
                    if isinstance(node.func.value, ast.Name) and node.func.value.id == "httpx":
                        if node.func.attr in {"Client", "AsyncClient"}:
                            raise AssertionError(
                                f"Direct httpx.{node.func.attr} call in {py_file.name}:{node.lineno}; use tls helpers"
                            )
            if isinstance(node, ast.Attribute) and node.attr == "CERT_NONE":
                raise AssertionError(f"Forbidden ssl.CERT_NONE in {py_file.name}:{node.lineno}")
