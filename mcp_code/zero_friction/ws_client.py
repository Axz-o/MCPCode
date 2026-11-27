"""Minimal zero-dependency RFC 6455 asyncio WebSocket client with OS trust-store TLS."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import os
import struct
from urllib.parse import urlparse

from .tls import create_system_ssl_context

_WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

OPCODE_CONTINUATION = 0x0
OPCODE_TEXT = 0x1
OPCODE_BINARY = 0x2
OPCODE_CLOSE = 0x8
OPCODE_PING = 0x9
OPCODE_PONG = 0xA


class WebSocketError(RuntimeError):
    """Base error for WebSocket transport failures."""


class WebSocketHandshakeError(WebSocketError):
    """Raised when the HTTP/1.1 101 Switching Protocols handshake fails."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(f"WebSocket handshake failed ({status_code}): {message}")
        self.status_code = status_code


class WebSocketClosedError(WebSocketError):
    """Raised when the WebSocket connection is closed."""

    def __init__(self, code: int = 1000, reason: str = "") -> None:
        super().__init__(f"WebSocket closed ({code}): {reason}")
        self.code = code
        self.reason = reason


class AsyncWebSocketClient:
    """Lightweight RFC 6455 client over asyncio streams using system TLS trust store."""

    def __init__(
        self,
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
        *,
        max_message_bytes: int = 1_048_576,
    ) -> None:
        self._reader = reader
        self._writer = writer
        self._max_message_bytes = max_message_bytes
        self._write_lock = asyncio.Lock()
        self._closed = False

    @property
    def closed(self) -> bool:
        return self._closed or self._writer.is_closing()

    @classmethod
    async def connect(
        cls,
        url: str,
        *,
        headers: dict[str, str] | None = None,
        connect_timeout: float = 10.0,
        max_message_bytes: int = 1_048_576,
    ) -> "AsyncWebSocketClient":
        parsed = urlparse(url)
        scheme = parsed.scheme.lower()
        if scheme not in {"ws", "wss"}:
            raise ValueError(f"Unsupported WebSocket scheme: {parsed.scheme}")
        host = parsed.hostname
        if not host:
            raise ValueError("WebSocket URL missing host")
        port = parsed.port or (443 if scheme == "wss" else 80)
        path = parsed.path or "/"
        if parsed.query:
            path = f"{path}?{parsed.query}"

        ssl_ctx = create_system_ssl_context() if scheme == "wss" else None
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(host, port, ssl=ssl_ctx, server_hostname=host if ssl_ctx else None),
            timeout=connect_timeout,
        )

        try:
            ws_key = base64.b64encode(os.urandom(16)).decode("ascii")
            host_header = host if (port in {80, 443} and parsed.port is None) else f"{host}:{port}"
            req_lines = [
                f"GET {path} HTTP/1.1",
                f"Host: {host_header}",
                "Upgrade: websocket",
                "Connection: Upgrade",
                f"Sec-WebSocket-Key: {ws_key}",
                "Sec-WebSocket-Version: 13",
            ]
            if headers:
                for k, v in headers.items():
                    if "\r" in k or "\n" in k or "\r" in v or "\n" in v:
                        raise ValueError("Invalid header character")
                    req_lines.append(f"{k}: {v}")
            req_lines.append("")
            req_lines.append("")
            writer.write("\r\n".join(req_lines).encode("ascii"))
            await asyncio.wait_for(writer.drain(), timeout=connect_timeout)

            raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=connect_timeout)
            head_text = raw_head.decode("latin-1")
            lines = head_text.split("\r\n")
            status_line = lines[0] if lines else ""
            parts = status_line.split(" ", 2)
            if len(parts) < 2 or not parts[1].isdigit():
                raise WebSocketHandshakeError(0, status_line or "Malformed HTTP response")
            status_code = int(parts[1])
            if status_code != 101:
                raise WebSocketHandshakeError(status_code, parts[2] if len(parts) > 2 else "Rejected")

            resp_headers: dict[str, str] = {}
            for line in lines[1:]:
                if ":" in line:
                    k, v = line.split(":", 1)
                    resp_headers[k.strip().lower()] = v.strip()

            expected_accept = base64.b64encode(
                hashlib.sha1(f"{ws_key}{_WS_GUID}".encode("ascii")).digest()
            ).decode("ascii")
            if resp_headers.get("sec-websocket-accept") != expected_accept:
                raise WebSocketHandshakeError(101, "Invalid Sec-WebSocket-Accept")

            return cls(reader, writer, max_message_bytes=max_message_bytes)
        except Exception:
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass
            raise

    async def _send_frame(self, opcode: int, payload: bytes) -> None:
        if self._closed:
            raise WebSocketClosedError(1000, "Already closed")
        mask_key = os.urandom(4)
        length = len(payload)
        header = bytearray([0x80 | (opcode & 0x0F)])
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", length))
        header.extend(mask_key)
        masked = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))

        async with self._write_lock:
            self._writer.write(bytes(header) + masked)
            await self._writer.drain()

    async def send_text(self, text: str) -> None:
        await self._send_frame(OPCODE_TEXT, text.encode("utf-8"))

    async def send_ping(self, payload: bytes = b"") -> None:
        await self._send_frame(OPCODE_PING, payload[:125])

    async def _read_frame(self) -> tuple[bool, int, bytes]:
        try:
            b1, b2 = await self._reader.readexactly(2)
        except (asyncio.IncompleteReadError, ConnectionError) as exc:
            self._closed = True
            raise WebSocketClosedError(1006, str(exc)) from exc

        fin = bool(b1 & 0x80)
        opcode = b1 & 0x0F
        masked = bool(b2 & 0x80)
        length = b2 & 0x7F

        if length == 126:
            (length,) = struct.unpack("!H", await self._reader.readexactly(2))
        elif length == 127:
            (length,) = struct.unpack("!Q", await self._reader.readexactly(8))

        if length > self._max_message_bytes:
            await self.close(1009, "Message too large")
            raise WebSocketClosedError(1009, "Message too large")

        mask_key = await self._reader.readexactly(4) if masked else b""
        payload = await self._reader.readexactly(length) if length else b""
        if masked:
            payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))
        return fin, opcode, payload

    async def recv_text(self, *, timeout: float | None = None) -> str:
        async def _recv_loop() -> str:
            fragments: list[bytes] = []
            total_bytes = 0
            expecting_continuation = False

            while True:
                fin, opcode, payload = await self._read_frame()
                if opcode == OPCODE_PING:
                    await self._send_frame(OPCODE_PONG, payload[:125])
                    continue
                if opcode == OPCODE_PONG:
                    continue
                if opcode == OPCODE_CLOSE:
                    code = struct.unpack("!H", payload[:2])[0] if len(payload) >= 2 else 1000
                    reason = payload[2:].decode("utf-8", errors="replace") if len(payload) > 2 else ""
                    await self.close(code, reason)
                    raise WebSocketClosedError(code, reason)

                if opcode in {OPCODE_TEXT, OPCODE_BINARY}:
                    if expecting_continuation:
                        raise WebSocketError("Unexpected non-continuation frame")
                    fragments = [payload]
                    total_bytes = len(payload)
                    expecting_continuation = not fin
                    if fin:
                        return b"".join(fragments).decode("utf-8")
                elif opcode == OPCODE_CONTINUATION:
                    if not expecting_continuation:
                        raise WebSocketError("Unexpected continuation frame")
                    total_bytes += len(payload)
                    if total_bytes > self._max_message_bytes:
                        await self.close(1009, "Message too large")
                        raise WebSocketClosedError(1009, "Message too large")
                    fragments.append(payload)
                    if fin:
                        return b"".join(fragments).decode("utf-8")
                else:
                    raise WebSocketError(f"Unsupported opcode: {opcode}")

        if timeout is None:
            return await _recv_loop()
        return await asyncio.wait_for(_recv_loop(), timeout=timeout)

    async def close(self, code: int = 1000, reason: str = "") -> None:
        if self._closed:
            return
        try:
            payload = struct.pack("!H", code) + reason.encode("utf-8")[:123]
            await self._send_frame(OPCODE_CLOSE, payload)
        except Exception:
            pass
        finally:
            self._closed = True
            self._writer.close()
            try:
                await self._writer.wait_closed()
            except Exception:
                pass
