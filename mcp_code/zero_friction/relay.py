"""Outbound device relay hub with Ed25519 challenge-response and strict isolation.

Security & privacy guarantees:
- Devices register via Ed25519 challenge-response; public keys are pinned per device_id.
- Relay tickets are rotated on every connect/reconnect and stored hashed (SHA-256).
- Reconnect increments session_gen and supersedes any stale poller channel.
- Requests route strictly from server-side OAuth Grant.device_id (never client input).
- Payloads exist transiently in RAM only during dispatch and are never persisted or logged.
"""
from __future__ import annotations

import asyncio
import base64
from dataclasses import dataclass, field
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Callable

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from .logging_meta import MetadataLogger
from .oauth import Grant, OAuthServer


def _b64url_decode(value: str) -> bytes:
    padded = value + "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


class RelayError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


class DeviceOfflineError(RelayError):
    def __init__(self, message: str = "Bound device is offline") -> None:
        super().__init__(503, "device_offline", message)


class SessionSupersededError(RelayError):
    def __init__(self, message: str = "Relay session superseded or disconnected") -> None:
        super().__init__(409, "session_superseded", message)


@dataclass
class _ChallengeRecord:
    device_id: str
    nonce: str
    expires_at: float


@dataclass
class _DeviceSession:
    device_id: str
    public_key_bytes: bytes
    label: str = ""
    session_gen: int = 0
    ticket_sha256: str | None = None
    ticket_expires_at: float = 0.0
    connected: bool = False
    last_seen: float = 0.0
    active_polls: int = 0
    queue: asyncio.Queue[dict[str, Any]] = field(default_factory=asyncio.Queue)
    cancel_event: asyncio.Event = field(default_factory=asyncio.Event)

    def is_online(self, now: float, stale_after: float) -> bool:
        if not self.connected or self.ticket_sha256 is None:
            return False
        if self.active_polls > 0:
            return True
        return (now - self.last_seen) <= stale_after


@dataclass
class _PendingTask:
    task_id: str
    device_id: str
    session_gen: int
    future: asyncio.Future[dict[str, Any]]


class RelayHub:
    """Ephemeral RAM-only relay between public /mcp gateway and outbound desktop agents."""

    def __init__(
        self,
        *,
        ticket_ttl_seconds: int = 300,
        device_stale_seconds: float = 35.0,
        max_response_bytes: int = 262_144,
        clock: Callable[[], float] | None = None,
        logger: MetadataLogger | None = None,
    ) -> None:
        self._ticket_ttl = max(30, int(ticket_ttl_seconds))
        self._stale_after = max(2.0, float(device_stale_seconds))
        self._max_response_bytes = int(max_response_bytes)
        self._clock = clock or time.monotonic
        self._logger = logger or MetadataLogger(emit_python_log=False)

        self._challenges: dict[str, _ChallengeRecord] = {}
        self._devices: dict[str, _DeviceSession] = {}
        self._pending: dict[str, _PendingTask] = {}

    def issue_challenge(self, device_id: str) -> dict[str, Any]:
        if not device_id or len(device_id) > 64:
            raise RelayError(400, "invalid_device_id", "Invalid device_id")
        now = self._clock()
        # Purge stale challenges.
        for k in [k for k, v in self._challenges.items() if now > v.expires_at]:
            self._challenges.pop(k, None)
        nonce = base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode("ascii")
        self._challenges[nonce] = _ChallengeRecord(device_id=device_id, nonce=nonce, expires_at=now + 60.0)
        self._logger.log("relay_challenge", status="ok", corr_id=device_id[:12])
        return {"nonce": nonce, "expires_in": 60}

    def register_device(
        self,
        *,
        device_id: str,
        public_key_b64: str,
        nonce: str,
        signature_b64: str,
        label: str = "",
    ) -> dict[str, Any]:
        if not device_id or len(device_id) > 64:
            raise RelayError(400, "invalid_device_id", "Invalid device_id")
        now = self._clock()
        challenge = self._challenges.pop(nonce, None)
        if challenge is None or challenge.device_id != device_id or now > challenge.expires_at:
            self._logger.log("relay_register", status="denied", reason_code="invalid_challenge")
            raise RelayError(401, "invalid_challenge", "Challenge nonce invalid or expired")

        try:
            pub_bytes = _b64url_decode(public_key_b64)
            sig_bytes = _b64url_decode(signature_b64)
            pub_key = Ed25519PublicKey.from_public_bytes(pub_bytes)
        except Exception as exc:
            raise RelayError(400, "invalid_key", "Malformed Ed25519 key or signature") from exc

        existing = self._devices.get(device_id)
        if existing is not None and not hmac.compare_digest(existing.public_key_bytes, pub_bytes):
            self._logger.log("relay_register", status="denied", reason_code="device_key_mismatch")
            raise RelayError(403, "device_key_mismatch", "Public key does not match pinned device")

        payload = f"mcp-zf-register:{device_id}:{nonce}".encode("utf-8")
        try:
            pub_key.verify(sig_bytes, payload)
        except InvalidSignature as exc:
            self._logger.log("relay_register", status="denied", reason_code="invalid_signature")
            raise RelayError(401, "invalid_signature", "Ed25519 signature verification failed") from exc

        new_ticket = f"rtk_{secrets.token_urlsafe(32)}"
        ticket_hash = _sha256_hex(new_ticket)
        safe_label = str(label or "Desktop Device")[:48]

        if existing is None:
            session = _DeviceSession(
                device_id=device_id,
                public_key_bytes=pub_bytes,
                label=safe_label,
                session_gen=1,
                ticket_sha256=ticket_hash,
                ticket_expires_at=now + self._ticket_ttl,
                connected=True,
                last_seen=now,
            )
            self._devices[device_id] = session
        else:
            # Supersede previous channel immediately.
            existing.cancel_event.set()
            existing.session_gen += 1
            existing.ticket_sha256 = ticket_hash
            existing.ticket_expires_at = now + self._ticket_ttl
            existing.connected = True
            existing.last_seen = now
            if safe_label:
                existing.label = safe_label
            existing.queue = asyncio.Queue()
            existing.cancel_event = asyncio.Event()
            session = existing

        self._logger.log("relay_register", status="ok", corr_id=device_id[:12], reason_code=f"gen_{session.session_gen}")
        return {
            "device_id": device_id,
            "relay_ticket": new_ticket,
            "session_gen": session.session_gen,
            "expires_in": self._ticket_ttl,
        }

    def authenticate_device(self, device_id: str, relay_ticket: str) -> _DeviceSession:
        session = self._devices.get(device_id)
        if session is None or not session.connected or not session.ticket_sha256 or not relay_ticket:
            raise RelayError(401, "unauthorized_device", "Device not connected")
        now = self._clock()
        if now > session.ticket_expires_at:
            raise RelayError(401, "ticket_expired", "Relay ticket expired")
        cand = _sha256_hex(relay_ticket)
        if not hmac.compare_digest(cand, session.ticket_sha256):
            raise RelayError(401, "invalid_ticket", "Relay ticket rejected")
        return session

    async def poll(self, device_id: str, relay_ticket: str, *, wait_seconds: float = 20.0) -> dict[str, Any] | None:
        session = self.authenticate_device(device_id, relay_ticket)
        gen = session.session_gen
        queue = session.queue
        cancel_event = session.cancel_event

        session.active_polls += 1
        session.last_seen = self._clock()
        get_task = asyncio.create_task(queue.get())
        cancel_task = asyncio.create_task(cancel_event.wait())
        try:
            done, pending = await asyncio.wait(
                {get_task, cancel_task},
                timeout=max(0.05, float(wait_seconds)),
                return_when=asyncio.FIRST_COMPLETED,
            )
            for p in pending:
                p.cancel()
            if cancel_task in done or session.session_gen != gen or not session.connected:
                raise SessionSupersededError()
            if get_task in done:
                return get_task.result()
            return None
        finally:
            session.active_polls = max(0, session.active_polls - 1)
            session.last_seen = self._clock()
            for t in (get_task, cancel_task):
                if not t.done():
                    t.cancel()
                    try:
                        await t
                    except asyncio.CancelledError:
                        pass

    def submit_response(self, device_id: str, relay_ticket: str, task_id: str, payload: dict[str, Any]) -> None:
        session = self.authenticate_device(device_id, relay_ticket)
        session.last_seen = self._clock()
        pending = self._pending.get(task_id)
        if pending is None or pending.device_id != device_id or pending.session_gen != session.session_gen:
            raise RelayError(404, "unknown_task", "Task not found for active session")
        if not pending.future.done():
            pending.future.set_result(payload)

    def disconnect_device(self, device_id: str, relay_ticket: str, oauth_server: OAuthServer) -> int:
        session = self.authenticate_device(device_id, relay_ticket)
        session.connected = False
        session.ticket_sha256 = None
        session.session_gen += 1
        session.cancel_event.set()
        for tid, task in list(self._pending.items()):
            if task.device_id == device_id and not task.future.done():
                task.future.set_exception(DeviceOfflineError("Device disconnected"))
                self._pending.pop(tid, None)
        revoked_count = oauth_server.revoke_device_grants(device_id)
        self._logger.log("relay_disconnect", status="ok", corr_id=device_id[:12], reason_code=f"revoked_{revoked_count}")
        return revoked_count

    def device_status(self, grant: Grant) -> dict[str, Any]:
        if not grant.active:
            raise RelayError(401, "grant_revoked", "Grant has been revoked")
        session = self._devices.get(grant.device_id)
        now = self._clock()
        online = session.is_online(now, self._stale_after) if session else False
        return {
            "connected": bool(online),
            "device_label": session.label if session else "unknown",
            "session_gen": session.session_gen if session else 0,
            "mode": "read_only_poc",
        }

    def mark_offline_for_test(self, device_id: str) -> None:
        session = self._devices.get(device_id)
        if session is not None:
            session.connected = False
            session.last_seen = 0.0
            session.cancel_event.set()

    async def dispatch(
        self,
        grant: Grant,
        tool_name: str,
        arguments: dict[str, Any],
        *,
        timeout_seconds: float = 25.0,
    ) -> dict[str, Any]:
        if not grant.active:
            raise RelayError(401, "grant_revoked", "Grant has been revoked")
        session = self._devices.get(grant.device_id)
        now = self._clock()
        if session is None or not session.is_online(now, self._stale_after):
            self._logger.log("relay_dispatch", status="error", corr_id=grant.grant_id[:12], reason_code="device_offline")
            raise DeviceOfflineError("Bound desktop device is offline")

        task_id = f"tsk_{secrets.token_urlsafe(12)}"
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[dict[str, Any]] = loop.create_future()
        self._pending[task_id] = _PendingTask(
            task_id=task_id,
            device_id=grant.device_id,
            session_gen=session.session_gen,
            future=fut,
        )
        t0 = time.monotonic()
        try:
            await session.queue.put({"task_id": task_id, "tool": tool_name, "arguments": arguments})
            result = await asyncio.wait_for(fut, timeout=max(0.5, float(timeout_seconds)))
            encoded_len = len(json.dumps(result, ensure_ascii=False).encode("utf-8"))
            if encoded_len > self._max_response_bytes:
                raise RelayError(502, "response_too_large", "Bounded PoC response limit exceeded")
            self._logger.log(
                "relay_dispatch",
                status="ok",
                corr_id=task_id[:12],
                latency_ms=(time.monotonic() - t0) * 1000.0,
                size_bytes=encoded_len,
            )
            return result
        except asyncio.TimeoutError as exc:
            self._logger.log("relay_dispatch", status="error", corr_id=task_id[:12], reason_code="timeout")
            raise RelayError(504, "device_timeout", "Desktop device timed out responding") from exc
        finally:
            self._pending.pop(task_id, None)
