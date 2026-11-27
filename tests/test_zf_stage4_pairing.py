"""Stage 4 tests: Pairing >=50-bit entropy, <=5m TTL, HMAC-only, atomic single-consume, rate limits, log hygiene."""
from __future__ import annotations

import logging
import secrets
from concurrent.futures import ThreadPoolExecutor

from mcp_code.zero_friction.logging_meta import ALLOWED_META_KEYS, MetadataLogger
from mcp_code.zero_friction.pairing import ENTROPY_BITS, MAX_TTL_SECONDS, PairingStore


def test_stage4_pairing_security_properties(caplog):
    now = [1000.0]
    logger = MetadataLogger(logger_name="mcp_code.zero_friction.test_s4", emit_python_log=True)
    store = PairingStore(
        hmac_key=secrets.token_bytes(32),
        max_ttl_seconds=300,
        max_attempts_per_code=5,
        ip_limit_per_min=10,
        tx_limit=5,
        clock=lambda: now[0],
        logger=logger,
    )

    with caplog.at_level(logging.INFO, logger="mcp_code.zero_friction.test_s4"):
        # 1. Entropy >= 50 bits and TTL clamped to <= 300s even if larger TTL requested.
        issued = store.create_code("dev_s4_1", ttl_seconds=9999, label="SecretLabPath")
        assert issued["entropy_bits"] >= 50
        assert issued["entropy_bits"] == ENTROPY_BITS == 60
        assert issued["expires_in"] <= MAX_TTL_SECONDS == 300
        code_plain = issued["code"]

        # 2. Verify plaintext code never stored in internal store or emitted in logs.
        normalized_plain = code_plain.replace("-", "")
        for stored_hmac, entry in store._active_by_hmac.items():
            assert normalized_plain not in stored_hmac
            assert code_plain not in repr(entry)
        assert normalized_plain not in caplog.text
        assert code_plain not in caplog.text

        # Verify all MetadataLogger records strictly respect allowlisted keys only.
        for rec in logger.snapshot():
            assert set(rec.keys()) <= ALLOWED_META_KEYS

        # 3. Atomic concurrent consume: 2 threads race on exact same code -> 1 ok, 1 replay.
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(store.consume_code, code_plain, ip_addr="198.51.100.1", tx_id="tx_a")
            f2 = pool.submit(store.consume_code, code_plain, ip_addr="198.51.100.2", tx_id="tx_b")
            results = [f1.result(), f2.result()]
        assert sum(1 for r in results if r.ok) == 1
        assert sum(1 for r in results if not r.ok and r.reason == "replay") == 1
        assert normalized_plain not in caplog.text

        # 4. Expired code (> 300s) is rejected cleanly.
        exp_issued = store.create_code("dev_s4_2", ttl_seconds=120)
        now[0] += 121.0
        exp_res = store.consume_code(exp_issued["code"], ip_addr="198.51.100.3", tx_id="tx_exp")
        assert not exp_res.ok
        assert exp_res.reason == "expired"

        # 5. Brute-force 5 bad guesses invalidate an active code so even real code fails afterwards.
        bf_issued = store.create_code("dev_s4_3", ttl_seconds=300)
        for idx in range(5):
            r = store.consume_code("0000-0000-0000", ip_addr=f"198.51.100.{10 + idx}", tx_id=f"tx_bf_{idx}")
            assert not r.ok
        assert bf_issued["code"].replace("-", "") not in caplog.text
        after_bf = store.consume_code(bf_issued["code"], ip_addr="198.51.100.99", tx_id="tx_bf_real")
        assert not after_bf.ok
        assert after_bf.reason == "code_invalidated"

        # 6. Per-IP sliding window rate limiting blocks burst beyond ip_limit_per_min=10.
        ip = "203.0.113.55"
        for i in range(10):
            r = store.consume_code("1111-2222-3333", ip_addr=ip, tx_id=f"tx_rl_{i}")
            assert r.reason == "invalid"
        limited = store.consume_code("1111-2222-3333", ip_addr=ip, tx_id="tx_rl_10")
        assert not limited.ok
        assert limited.reason == "rate_limited"
