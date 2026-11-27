"""High-entropy one-time pairing store for Zero Friction PoC.

Security properties:
- Crockford Base32 12-character codes = 60 bits of entropy (>= 50 bits required).
- Stores ONLY HMAC-SHA256 digests of normalized codes; plaintext is returned once
  and never persisted or logged.
- Hard TTL cap <= 300 seconds (5 minutes).
- Atomic single-use consumption under lock; brute-force attempt caps invalidate
  outstanding codes; sliding-window per-IP and per-transaction rate limits.
"""
from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass
import hashlib
import hmac
import secrets
from threading import RLock
import time
from typing import Callable

from .logging_meta import MetadataLogger

CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
PAIRING_CODE_LEN = 12
ENTROPY_BITS = PAIRING_CODE_LEN * 5  # 60 bits
MAX_TTL_SECONDS = 300


def normalize_pairing_code(raw_code: str) -> str | None:
    """Normalize user-entered Crockford Base32 pairing code or return None."""
    cleaned = raw_code.strip().upper().replace("-", "").replace(" ", "")
    cleaned = cleaned.replace("O", "0").replace("I", "1").replace("L", "1")
    if len(cleaned) != PAIRING_CODE_LEN:
        return None
    if any(ch not in CROCKFORD_ALPHABET for ch in cleaned):
        return None
    return cleaned


def format_pairing_code(raw12: str) -> str:
    return f"{raw12[0:4]}-{raw12[4:8]}-{raw12[8:12]}"


@dataclass
class _PairingEntry:
    code_hmac: str
    device_id: str
    created_at: float
    expires_at: float
    max_attempts: int
    attempts: int = 0
    label: str = ""


@dataclass(frozen=True)
class PairingConsumeResult:
    ok: bool
    reason: str
    device_id: str | None = None
    label: str = ""


class PairingStore:
    """Thread-safe atomic pairing code store storing HMAC digests only."""

    def __init__(
        self,
        hmac_key: bytes,
        *,
        max_ttl_seconds: int = MAX_TTL_SECONDS,
        max_attempts_per_code: int = 5,
        ip_limit_per_min: int = 10,
        tx_limit: int = 5,
        clock: Callable[[], float] | None = None,
        logger: MetadataLogger | None = None,
    ) -> None:
        if len(hmac_key) < 16:
            raise ValueError("hmac_key must be at least 16 bytes")
        self._hmac_key = hmac_key
        self._max_ttl = min(int(max_ttl_seconds), MAX_TTL_SECONDS)
        if self._max_ttl < 1:
            raise ValueError("max_ttl_seconds must be positive")
        self._max_attempts = max(1, int(max_attempts_per_code))
        self._ip_limit = max(1, int(ip_limit_per_min))
        self._tx_limit = max(1, int(tx_limit))
        self._clock = clock or time.monotonic
        self._logger = logger or MetadataLogger(emit_python_log=False)
        self._lock = RLock()

        self._active_by_hmac: dict[str, _PairingEntry] = {}
        self._consumed_hmacs: deque[str] = deque(maxlen=4096)
        self._expired_hmacs: deque[str] = deque(maxlen=4096)
        self._invalidated_hmacs: deque[str] = deque(maxlen=4096)
        self._ip_hits: dict[str, deque[float]] = defaultdict(deque)
        self._tx_hits: dict[str, int] = defaultdict(int)

    def _digest(self, normalized_code: str) -> str:
        return hmac.new(self._hmac_key, normalized_code.encode("ascii"), hashlib.sha256).hexdigest()

    def _sweep_expired(self, now: float) -> None:
        expired = [k for k, v in self._active_by_hmac.items() if now > v.expires_at]
        for k in expired:
            self._active_by_hmac.pop(k, None)
            self._expired_hmacs.append(k)

    def create_code(self, device_id: str, *, ttl_seconds: int = MAX_TTL_SECONDS, label: str = "") -> dict:
        if not device_id:
            raise ValueError("device_id is required")
        ttl = max(1, min(int(ttl_seconds), self._max_ttl))
        raw12 = "".join(secrets.choice(CROCKFORD_ALPHABET) for _ in range(PAIRING_CODE_LEN))
        code_hmac = self._digest(raw12)
        now = self._clock()

        with self._lock:
            self._sweep_expired(now)
            # Keep at most one outstanding unconsumed code per device.
            stale_keys = [k for k, v in self._active_by_hmac.items() if v.device_id == device_id]
            for k in stale_keys:
                self._active_by_hmac.pop(k, None)
                self._invalidated_hmacs.append(k)
            self._active_by_hmac[code_hmac] = _PairingEntry(
                code_hmac=code_hmac,
                device_id=device_id,
                created_at=now,
                expires_at=now + ttl,
                max_attempts=self._max_attempts,
                label=label[:64],
            )
        self._logger.log("pairing_code_created", status="ok", reason_code=f"ttl_{ttl}s")
        return {
            "code": format_pairing_code(raw12),
            "expires_in": ttl,
            "entropy_bits": ENTROPY_BITS,
        }

    def active_digests_count(self) -> int:
        with self._lock:
            self._sweep_expired(self._clock())
            return len(self._active_by_hmac)

    def _check_rate_limits(self, ip_addr: str, tx_id: str, now: float) -> bool:
        hits = self._ip_hits[ip_addr]
        cutoff = now - 60.0
        while hits and hits[0] < cutoff:
            hits.popleft()
        if len(hits) >= self._ip_limit:
            return False
        if self._tx_hits[tx_id] >= self._tx_limit:
            return False
        hits.append(now)
        self._tx_hits[tx_id] += 1
        return True

    def consume_code(
        self,
        raw_code: str,
        *,
        ip_addr: str = "unknown",
        tx_id: str = "default",
    ) -> PairingConsumeResult:
        now = self._clock()
        with self._lock:
            if not self._check_rate_limits(ip_addr, tx_id, now):
                self._logger.log("pairing_consume", status="denied", reason_code="rate_limited")
                return PairingConsumeResult(ok=False, reason="rate_limited")

            self._sweep_expired(now)
            normalized = normalize_pairing_code(raw_code)
            if normalized is not None:
                cand_hmac = self._digest(normalized)

                # Constant-time checks across active entries first.
                matched_key: str | None = None
                for key in list(self._active_by_hmac.keys()):
                    if hmac.compare_digest(key, cand_hmac):
                        matched_key = key
                if matched_key is not None:
                    entry = self._active_by_hmac.pop(matched_key)
                    self._consumed_hmacs.append(matched_key)
                    self._logger.log("pairing_consume", status="ok", reason_code="consumed")
                    return PairingConsumeResult(ok=True, reason="ok", device_id=entry.device_id, label=entry.label)

                if any(hmac.compare_digest(h, cand_hmac) for h in self._consumed_hmacs):
                    self._logger.log("pairing_consume", status="denied", reason_code="replay")
                    return PairingConsumeResult(ok=False, reason="replay")
                if any(hmac.compare_digest(h, cand_hmac) for h in self._expired_hmacs):
                    self._logger.log("pairing_consume", status="denied", reason_code="expired")
                    return PairingConsumeResult(ok=False, reason="expired")
                if any(hmac.compare_digest(h, cand_hmac) for h in self._invalidated_hmacs):
                    self._logger.log("pairing_consume", status="denied", reason_code="code_invalidated")
                    return PairingConsumeResult(ok=False, reason="code_invalidated")

            # Mismatch: increment attempt counters on active codes and invalidate exhausted ones.
            invalidated_now = False
            for key, entry in list(self._active_by_hmac.items()):
                entry.attempts += 1
                if entry.attempts >= entry.max_attempts:
                    self._active_by_hmac.pop(key, None)
                    self._invalidated_hmacs.append(key)
                    invalidated_now = True

            reason = "code_invalidated" if invalidated_now else "invalid"
            self._logger.log("pairing_consume", status="denied", reason_code=reason)
            return PairingConsumeResult(ok=False, reason=reason)
