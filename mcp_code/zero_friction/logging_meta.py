"""Strict allowlist-only metadata logger for Zero Friction PoC.

Never records file contents, paths, prompts, MCP payloads, pairing codes,
authorization codes, bearer/refresh tokens, or device relay tickets.
"""
from __future__ import annotations

from collections import deque
import json
import logging
from threading import Lock
import time
from typing import Any

ALLOWED_META_KEYS: frozenset[str] = frozenset(
    {"ts", "corr_id", "event", "status", "latency_ms", "size_bytes", "reason_code"}
)


def _safe_str(value: Any, *, max_len: int = 80) -> str:
    text = str(value).replace("\r", " ").replace("\n", " ").strip()
    return text[:max_len]


class MetadataLogger:
    """In-memory and standard logger enforcing strict allowlisted metadata keys."""

    def __init__(
        self,
        *,
        max_records: int = 1000,
        logger_name: str = "mcp_code.zero_friction.meta",
        emit_python_log: bool = True,
    ) -> None:
        self._lock = Lock()
        self._records: deque[dict[str, Any]] = deque(maxlen=max_records)
        self._logger = logging.getLogger(logger_name) if emit_python_log else None

    def log(
        self,
        event: str,
        *,
        status: str = "ok",
        corr_id: str | None = None,
        latency_ms: float | int | None = None,
        size_bytes: int | None = None,
        reason_code: str | None = None,
        **_ignored: Any,
    ) -> dict[str, Any]:
        entry: dict[str, Any] = {
            "ts": round(time.time(), 3),
            "event": _safe_str(event, max_len=64),
            "status": _safe_str(status, max_len=32),
        }
        if corr_id is not None:
            entry["corr_id"] = _safe_str(corr_id, max_len=64)
        if latency_ms is not None:
            entry["latency_ms"] = round(float(latency_ms), 2)
        if size_bytes is not None:
            entry["size_bytes"] = int(size_bytes)
        if reason_code is not None:
            entry["reason_code"] = _safe_str(reason_code, max_len=64)

        # Defense in depth: guarantee only allowlisted keys ever leave this method.
        sanitized = {k: v for k, v in entry.items() if k in ALLOWED_META_KEYS}
        with self._lock:
            self._records.append(sanitized)
        if self._logger is not None:
            self._logger.info("%s", json.dumps(sanitized, sort_keys=True))
        return sanitized

    def snapshot(self) -> list[dict[str, Any]]:
        with self._lock:
            return list(self._records)

    def clear(self) -> None:
        with self._lock:
            self._records.clear()
