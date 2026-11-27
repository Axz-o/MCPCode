"""TLS trust-store helpers for Zero Friction public Gateway and relay clients."""
from __future__ import annotations

from pathlib import Path
import ssl
from typing import Any

import httpx


def create_system_ssl_context() -> ssl.SSLContext:
    """Build an SSLContext using the OS trust store plus certifi roots, with full verification."""
    ctx = ssl.create_default_context()
    ctx.check_hostname = True
    ctx.verify_mode = ssl.CERT_REQUIRED
    try:
        import certifi

        ca_bundle = Path(certifi.where())
        if ca_bundle.is_file():
            ctx.load_verify_locations(cafile=str(ca_bundle))
    except ImportError:
        pass
    return ctx


def _resolve_verify_arg(kwargs: dict[str, Any]) -> dict[str, Any]:
    resolved = dict(kwargs)
    verify = resolved.get("verify", True)
    if verify is False or verify is None:
        raise ValueError("Disabling TLS verification (verify=False) is forbidden")
    if isinstance(verify, ssl.SSLContext):
        if verify.verify_mode != ssl.CERT_REQUIRED or not verify.check_hostname:
            raise ValueError("Custom SSLContext must enforce CERT_REQUIRED and check_hostname=True")
    elif verify is True:
        resolved["verify"] = create_system_ssl_context()
    return resolved


def create_httpx_async_client(**kwargs: Any) -> httpx.AsyncClient:
    """Create an httpx.AsyncClient with OS trust-store TLS verification enabled."""
    return httpx.AsyncClient(**_resolve_verify_arg(kwargs))


def create_httpx_client(**kwargs: Any) -> httpx.Client:
    """Create an httpx.Client with OS trust-store TLS verification enabled."""
    return httpx.Client(**_resolve_verify_arg(kwargs))
