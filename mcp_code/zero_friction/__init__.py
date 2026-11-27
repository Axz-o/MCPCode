"""Feature-flagged Zero Friction PoC package (isolated from Secure Tunnel RC3)."""
from __future__ import annotations

import os

from .desktop_agent import DEFAULT_GATEWAY_URL, DesktopRelayAgent, resolve_gateway_url
from .gateway import GatewayRuntime, create_gateway_app
from .logging_meta import ALLOWED_META_KEYS, MetadataLogger
from .oauth import Grant, OAuthError, OAuthServer
from .pairing import ENTROPY_BITS, MAX_TTL_SECONDS, PAIRING_CODE_LEN, PairingConsumeResult, PairingStore
from .relay import DeviceOfflineError, RelayError, RelayHub, SessionSupersededError
from .tls import create_httpx_async_client, create_httpx_client, create_system_ssl_context
from .workers_connector import GatewaySessionInfo, LocalGatewayConnector
from .ws_client import AsyncWebSocketClient, WebSocketClosedError, WebSocketError, WebSocketHandshakeError


def is_zero_friction_enabled() -> bool:
    """Return True only when the Zero Friction feature flag is explicitly enabled."""
    return os.environ.get("MCP_CODE_ZERO_FRICTION", "").strip().lower() in {"1", "true", "yes", "on"}


__all__ = [
    "ALLOWED_META_KEYS",
    "AsyncWebSocketClient",
    "DEFAULT_GATEWAY_URL",
    "DesktopRelayAgent",
    "DeviceOfflineError",
    "ENTROPY_BITS",
    "GatewayRuntime",
    "GatewaySessionInfo",
    "Grant",
    "LocalGatewayConnector",
    "MAX_TTL_SECONDS",
    "MetadataLogger",
    "OAuthError",
    "OAuthServer",
    "PAIRING_CODE_LEN",
    "PairingConsumeResult",
    "PairingStore",
    "RelayError",
    "RelayHub",
    "SessionSupersededError",
    "WebSocketClosedError",
    "WebSocketError",
    "WebSocketHandshakeError",
    "create_gateway_app",
    "create_httpx_async_client",
    "create_httpx_client",
    "create_system_ssl_context",
    "is_zero_friction_enabled",
    "resolve_gateway_url",
]
