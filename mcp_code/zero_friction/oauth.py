"""OAuth 2.1 Authorization Server and Token Verifier for Zero Friction PoC.

Supports:
- RFC 9728 Protected Resource Metadata (/.well-known/oauth-protected-resource)
- RFC 8414 Authorization Server Metadata (/.well-known/oauth-authorization-server)
- RFC 9207 Issuer Identification (iss on authorize responses)
- RFC 8707 Resource Indicators (resource -> JWT aud)
- RFC 7636 PKCE (S256 strictly required)
- DCR (RFC 7591) and ChatGPT CIMD client identification
- RFC 7009 Token Revocation + immediate grant deactivation
- EdDSA (Ed25519) signed access tokens + /.well-known/jwks.json
"""
from __future__ import annotations

import base64
from dataclasses import dataclass, field
import hashlib
import hmac
import ipaddress
import re
import secrets
from threading import RLock
import time
from typing import Any, Callable
from urllib.parse import urlencode, urlparse

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
import httpx
import jwt

from .logging_meta import MetadataLogger
from .pairing import PairingStore
from .tls import create_httpx_client

_PKCE_VERIFIER_RE = re.compile(r"^[A-Za-z0-9\-._~]{43,128}$")


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _pkce_s256(verifier: str) -> str:
    return _b64url(hashlib.sha256(verifier.encode("ascii")).digest())


def _is_loopback_host(hostname: str | None) -> bool:
    return hostname in {"127.0.0.1", "localhost", "::1"}


def _is_ip_literal(hostname: str | None) -> bool:
    if not hostname:
        return True
    try:
        ipaddress.ip_address(hostname.strip("[]"))
        return True
    except ValueError:
        return False


class OAuthError(Exception):
    def __init__(self, error: str, description: str, status_code: int = 400) -> None:
        super().__init__(description)
        self.error = error
        self.description = description
        self.status_code = status_code


@dataclass
class RegisteredClient:
    client_id: str
    redirect_uris: tuple[str, ...]
    auth_method: str
    client_secret_sha256: str | None = None
    client_name: str = ""
    is_cimd: bool = False


@dataclass
class AuthorizeTransaction:
    tx_id: str
    csrf_token: str
    client_id: str
    redirect_uri: str
    code_challenge: str
    resource: str
    scope: str
    state: str | None
    expires_at: float
    consumed: bool = False


@dataclass
class Grant:
    grant_id: str
    user_sub: str
    device_id: str
    scope: str
    client_id: str
    label: str = ""
    active: bool = True
    created_at: float = field(default_factory=time.time)


@dataclass
class _AuthCode:
    code_sha256: str
    client_id: str
    redirect_uri: str
    code_challenge: str
    resource: str
    grant_id: str
    expires_at: float


@dataclass
class _RefreshTokenRecord:
    token_sha256: str
    grant_id: str
    client_id: str
    resource: str
    scope: str
    expires_at: float


class OAuthServer:
    """In-memory OAuth 2.1 + PKCE S256 Authorization Server."""

    SUPPORTED_SCOPES = frozenset({"mcp:read"})

    def __init__(
        self,
        public_base_url: str,
        pairing_store: PairingStore,
        *,
        allow_loopback_redirects: bool = False,
        access_token_ttl: int = 900,
        refresh_token_ttl: int = 86400,
        cimd_fetcher: Callable[[str], dict[str, Any]] | None = None,
        clock: Callable[[], float] | None = None,
        logger: MetadataLogger | None = None,
    ) -> None:
        self._lock = RLock()
        self._pairing_store = pairing_store
        self._allow_loopback_redirects = allow_loopback_redirects
        self._access_ttl = max(60, int(access_token_ttl))
        self._refresh_ttl = max(300, int(refresh_token_ttl))
        self._cimd_fetcher = cimd_fetcher
        self._clock = clock or time.monotonic
        self._logger = logger or MetadataLogger(emit_python_log=False)

        self._public_base_url = ""
        self.set_public_base_url(public_base_url)

        self._private_key = Ed25519PrivateKey.generate()
        self._public_key = self._private_key.public_key()
        self._kid = f"zf-{secrets.token_hex(6)}"

        self._clients: dict[str, RegisteredClient] = {}
        self._transactions: dict[str, AuthorizeTransaction] = {}
        self._auth_codes: dict[str, _AuthCode] = {}
        self._used_auth_codes: set[str] = set()
        self._grants: dict[str, Grant] = {}
        self._refresh_tokens: dict[str, _RefreshTokenRecord] = {}

    @property
    def public_base_url(self) -> str:
        with self._lock:
            return self._public_base_url

    def set_public_base_url(self, url: str) -> None:
        cleaned = url.strip().rstrip("/")
        parsed = urlparse(cleaned)
        if parsed.scheme == "https" and parsed.netloc:
            pass
        elif parsed.scheme == "http" and _is_loopback_host(parsed.hostname):
            pass
        else:
            raise ValueError("public_base_url must be https:// or loopback http://")
        with self._lock:
            self._public_base_url = cleaned

    def protected_resource_metadata(self) -> dict[str, Any]:
        base = self.public_base_url
        return {
            "resource": f"{base}/mcp",
            "authorization_servers": [base],
            "scopes_supported": ["mcp:read"],
            "bearer_methods_supported": ["header"],
        }

    def authorization_server_metadata(self) -> dict[str, Any]:
        base = self.public_base_url
        return {
            "issuer": base,
            "authorization_response_iss_parameter_supported": True,
            "authorization_endpoint": f"{base}/oauth/authorize",
            "token_endpoint": f"{base}/oauth/token",
            "registration_endpoint": f"{base}/oauth/register",
            "revocation_endpoint": f"{base}/oauth/revoke",
            "jwks_uri": f"{base}/.well-known/jwks.json",
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code", "refresh_token"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["none", "client_secret_post", "client_secret_basic"],
            "client_id_metadata_document_supported": True,
            "scopes_supported": ["mcp:read"],
        }

    def jwks(self) -> dict[str, Any]:
        raw_pub = self._public_key.public_bytes(Encoding.Raw, PublicFormat.Raw)
        return {
            "keys": [
                {
                    "kty": "OKP",
                    "crv": "Ed25519",
                    "alg": "EdDSA",
                    "use": "sig",
                    "kid": self._kid,
                    "x": _b64url(raw_pub),
                }
            ]
        }

    def is_allowed_redirect_uri(self, uri: str) -> bool:
        if not uri or any(c.isspace() for c in uri):
            return False
        parsed = urlparse(uri)
        if parsed.fragment:
            return False
        if parsed.scheme == "https" and parsed.hostname == "chatgpt.com":
            if parsed.path == "/connector_platform_oauth_redirect":
                return True
            if parsed.path.startswith("/connector/oauth/") and len(parsed.path) > len("/connector/oauth/"):
                return True
            return False
        if parsed.scheme == "https" and parsed.hostname == "platform.openai.com":
            return bool(parsed.path)
        if self._allow_loopback_redirects and parsed.scheme == "http" and _is_loopback_host(parsed.hostname):
            return parsed.port is not None
        return False

    def register_client(self, payload: dict[str, Any]) -> dict[str, Any]:
        redirect_uris = payload.get("redirect_uris")
        if not isinstance(redirect_uris, list) or not redirect_uris or not all(isinstance(u, str) for u in redirect_uris):
            raise OAuthError("invalid_client_metadata", "redirect_uris must be a non-empty list")
        for uri in redirect_uris:
            if not self.is_allowed_redirect_uri(uri):
                raise OAuthError("invalid_redirect_uri", "Redirect URI is not allowlisted")

        auth_method = str(payload.get("token_endpoint_auth_method", "none")).strip() or "none"
        if auth_method not in {"none", "client_secret_post", "client_secret_basic"}:
            raise OAuthError("invalid_client_metadata", "Unsupported token_endpoint_auth_method")

        client_id = f"dcr_{secrets.token_hex(12)}"
        client_secret: str | None = None
        secret_hash: str | None = None
        if auth_method != "none":
            client_secret = f"cs_{secrets.token_urlsafe(24)}"
            secret_hash = _sha256_hex(client_secret)

        client_name = str(payload.get("client_name", "MCP Client"))[:64]
        record = RegisteredClient(
            client_id=client_id,
            redirect_uris=tuple(redirect_uris),
            auth_method=auth_method,
            client_secret_sha256=secret_hash,
            client_name=client_name,
        )
        with self._lock:
            self._clients[client_id] = record

        self._logger.log("oauth_dcr_register", status="ok", reason_code=auth_method)
        out: dict[str, Any] = {
            "client_id": client_id,
            "redirect_uris": list(redirect_uris),
            "token_endpoint_auth_method": auth_method,
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "client_name": client_name,
        }
        if client_secret is not None:
            out["client_secret"] = client_secret
            out["client_secret_expires_at"] = 0
        return out

    def _resolve_client(self, client_id: str) -> RegisteredClient:
        with self._lock:
            existing = self._clients.get(client_id)
        if existing is not None:
            return existing

        parsed = urlparse(client_id)
        if parsed.scheme != "https" or not parsed.netloc:
            raise OAuthError("invalid_client", "Unknown client_id")
        if _is_ip_literal(parsed.hostname) or _is_loopback_host(parsed.hostname):
            raise OAuthError("invalid_client", "CIMD URL host is not permitted")

        doc: dict[str, Any] | None = None
        if self._cimd_fetcher is not None:
            doc = self._cimd_fetcher(client_id)
        elif parsed.hostname == "chatgpt.com" and (
            parsed.path == "/oauth/client.json"
            or (parsed.path.startswith("/oauth/") and parsed.path.endswith("/client.json"))
        ):
            try:
                with create_httpx_client(timeout=2.0, follow_redirects=False) as http_client:
                    resp = http_client.get(client_id)
                if resp.status_code == 200 and len(resp.content) <= 16_384:
                    doc = resp.json()
            except Exception:
                doc = None
            if doc is None:
                # Official ChatGPT CIMD documents authorize ChatGPT connector callback redirects.
                doc = {
                    "client_id": client_id,
                    "client_name": "ChatGPT",
                    "redirect_uris": ["https://chatgpt.com/connector_platform_oauth_redirect"],
                    "token_endpoint_auth_methods_supported": ["none", "private_key_jwt"],
                }
        else:
            raise OAuthError("invalid_client", "Unsupported CIMD origin")

        if not isinstance(doc, dict) or doc.get("client_id") != client_id:
            raise OAuthError("invalid_client", "CIMD client_id mismatch")
        redirects = doc.get("redirect_uris")
        if not isinstance(redirects, list) or not redirects:
            raise OAuthError("invalid_client", "CIMD missing redirect_uris")
        valid_redirects = tuple(u for u in redirects if isinstance(u, str) and self.is_allowed_redirect_uri(u))
        if not valid_redirects:
            raise OAuthError("invalid_redirect_uri", "CIMD has no allowlisted redirect URIs")

        cimd_client = RegisteredClient(
            client_id=client_id,
            redirect_uris=valid_redirects,
            auth_method="none",
            client_name=str(doc.get("client_name", "ChatGPT"))[:64],
            is_cimd=True,
        )
        with self._lock:
            self._clients[client_id] = cimd_client
        return cimd_client

    def validate_resource(self, resource: str | None) -> str:
        base = self.public_base_url
        canonical = f"{base}/mcp"
        if resource is None or not resource.strip():
            return canonical
        cleaned = resource.strip().rstrip("/")
        if cleaned in {base, canonical}:
            return canonical
        raise OAuthError("invalid_target", "Unsupported resource parameter")

    def _validate_scope(self, scope: str | None) -> str:
        if not scope or not scope.strip():
            return "mcp:read"
        parts = [p for p in scope.split() if p]
        if any(p not in self.SUPPORTED_SCOPES for p in parts):
            raise OAuthError("invalid_scope", "Only read-only mcp:read scope is supported in PoC")
        return "mcp:read"

    def start_authorize(
        self,
        *,
        client_id: str,
        redirect_uri: str,
        response_type: str,
        code_challenge: str,
        code_challenge_method: str,
        scope: str | None = None,
        state: str | None = None,
        resource: str | None = None,
    ) -> AuthorizeTransaction:
        client = self._resolve_client(client_id)
        if not self.is_allowed_redirect_uri(redirect_uri):
            raise OAuthError("invalid_redirect_uri", "Redirect URI not permitted")
        if redirect_uri not in client.redirect_uris and not (
            client.is_cimd and urlparse(redirect_uri).hostname == "chatgpt.com"
        ):
            raise OAuthError("invalid_redirect_uri", "Redirect URI does not match client metadata")
        if response_type != "code":
            raise OAuthError("unsupported_response_type", "Only response_type=code is supported")
        if code_challenge_method != "S256" or not code_challenge or len(code_challenge) < 32:
            raise OAuthError("invalid_request", "PKCE S256 code_challenge is required")
        canonical_resource = self.validate_resource(resource)
        clean_scope = self._validate_scope(scope)

        now = self._clock()
        tx = AuthorizeTransaction(
            tx_id=f"tx_{secrets.token_urlsafe(18)}",
            csrf_token=secrets.token_urlsafe(24),
            client_id=client.client_id,
            redirect_uri=redirect_uri,
            code_challenge=code_challenge,
            resource=canonical_resource,
            scope=clean_scope,
            state=state,
            expires_at=now + 300.0,
        )
        with self._lock:
            self._transactions[tx.tx_id] = tx
        self._logger.log("oauth_authorize_start", status="ok", corr_id=tx.tx_id[:12])
        return tx

    def get_transaction(self, tx_id: str) -> AuthorizeTransaction | None:
        now = self._clock()
        with self._lock:
            tx = self._transactions.get(tx_id)
            if tx is None or tx.consumed or now > tx.expires_at:
                return None
            return tx

    def _build_callback_url(self, redirect_uri: str, params: dict[str, str]) -> str:
        sep = "&" if "?" in redirect_uri else "?"
        return f"{redirect_uri}{sep}{urlencode(params)}"

    def complete_authorize(
        self,
        tx_id: str,
        *,
        csrf_token: str,
        raw_code: str,
        consent: str,
        ip_addr: str = "unknown",
    ) -> dict[str, Any]:
        now = self._clock()
        with self._lock:
            tx = self._transactions.get(tx_id)
            if tx is None or tx.consumed or now > tx.expires_at:
                raise OAuthError("invalid_request", "Authorization transaction expired or unknown")
            if not csrf_token or not hmac.compare_digest(csrf_token, tx.csrf_token):
                raise OAuthError("invalid_request", "Invalid CSRF token", status_code=403)

            if consent != "yes":
                tx.consumed = True
                params = {"error": "access_denied", "iss": self.public_base_url}
                if tx.state is not None:
                    params["state"] = tx.state
                self._logger.log("oauth_authorize_denied", status="denied", corr_id=tx.tx_id[:12])
                return {"done": True, "redirect_url": self._build_callback_url(tx.redirect_uri, params)}

        consume = self._pairing_store.consume_code(raw_code, ip_addr=ip_addr, tx_id=tx_id)
        if not consume.ok:
            status = 429 if consume.reason == "rate_limited" else 400
            return {"done": False, "error_reason": consume.reason, "status_code": status}

        raw_auth_code = f"ac_{secrets.token_urlsafe(32)}"
        code_hash = _sha256_hex(raw_auth_code)
        now = self._clock()
        with self._lock:
            if tx.consumed:
                raise OAuthError("invalid_request", "Authorization transaction already completed")
            tx.consumed = True
            grant = Grant(
                grant_id=f"gr_{secrets.token_hex(12)}",
                user_sub=f"usr_{secrets.token_hex(12)}",
                device_id=str(consume.device_id),
                scope=tx.scope,
                client_id=tx.client_id,
                label=consume.label,
                active=True,
            )
            self._grants[grant.grant_id] = grant
            self._auth_codes[code_hash] = _AuthCode(
                code_sha256=code_hash,
                client_id=tx.client_id,
                redirect_uri=tx.redirect_uri,
                code_challenge=tx.code_challenge,
                resource=tx.resource,
                grant_id=grant.grant_id,
                expires_at=now + 60.0,
            )

        params = {"code": raw_auth_code, "iss": self.public_base_url}
        if tx.state is not None:
            params["state"] = tx.state
        self._logger.log("oauth_authorize_complete", status="ok", corr_id=grant.grant_id[:12])
        return {
            "done": True,
            "redirect_url": self._build_callback_url(tx.redirect_uri, params),
            "grant_id": grant.grant_id,
        }

    def _authenticate_token_client(self, params: dict[str, str], basic_auth: tuple[str, str] | None) -> str:
        client_id = params.get("client_id") or (basic_auth[0] if basic_auth else "")
        if not client_id:
            raise OAuthError("invalid_client", "Missing client_id", status_code=401)
        client = self._resolve_client(client_id)
        if client.auth_method == "none":
            return client.client_id
        secret: str | None = None
        if client.auth_method == "client_secret_basic" and basic_auth:
            if basic_auth[0] != client.client_id:
                raise OAuthError("invalid_client", "Client mismatch", status_code=401)
            secret = basic_auth[1]
        elif client.auth_method == "client_secret_post":
            secret = params.get("client_secret")
        if not secret or not client.client_secret_sha256:
            raise OAuthError("invalid_client", "Missing client credentials", status_code=401)
        if not hmac.compare_digest(_sha256_hex(secret), client.client_secret_sha256):
            raise OAuthError("invalid_client", "Invalid client credentials", status_code=401)
        return client.client_id

    def _mint_tokens(self, grant: Grant, resource: str) -> dict[str, Any]:
        wall_now = int(time.time())
        base = self.public_base_url
        claims = {
            "iss": base,
            "sub": grant.user_sub,
            "aud": resource,
            "scope": grant.scope,
            "grant_id": grant.grant_id,
            "client_id": grant.client_id,
            "iat": wall_now,
            "nbf": wall_now,
            "exp": wall_now + self._access_ttl,
            "jti": secrets.token_urlsafe(16),
        }
        access_token = jwt.encode(claims, self._private_key, algorithm="EdDSA", headers={"kid": self._kid})
        raw_refresh = f"rt_{secrets.token_urlsafe(32)}"
        refresh_hash = _sha256_hex(raw_refresh)
        with self._lock:
            self._refresh_tokens[refresh_hash] = _RefreshTokenRecord(
                token_sha256=refresh_hash,
                grant_id=grant.grant_id,
                client_id=grant.client_id,
                resource=resource,
                scope=grant.scope,
                expires_at=self._clock() + self._refresh_ttl,
            )
        return {
            "access_token": access_token,
            "token_type": "Bearer",
            "expires_in": self._access_ttl,
            "refresh_token": raw_refresh,
            "scope": grant.scope,
        }

    def exchange_token(self, params: dict[str, str], *, basic_auth: tuple[str, str] | None = None) -> dict[str, Any]:
        grant_type = params.get("grant_type", "")
        client_id = self._authenticate_token_client(params, basic_auth)
        now = self._clock()

        if grant_type == "authorization_code":
            raw_code = params.get("code", "")
            redirect_uri = params.get("redirect_uri", "")
            verifier = params.get("code_verifier", "")
            if not raw_code or not redirect_uri or not verifier:
                raise OAuthError("invalid_request", "Missing code, redirect_uri, or code_verifier")
            if not _PKCE_VERIFIER_RE.match(verifier):
                raise OAuthError("invalid_grant", "Malformed PKCE code_verifier")

            code_hash = _sha256_hex(raw_code)
            with self._lock:
                record = self._auth_codes.pop(code_hash, None)
                if record is None:
                    if code_hash in self._used_auth_codes:
                        raise OAuthError("invalid_grant", "Authorization code already used")
                    raise OAuthError("invalid_grant", "Invalid authorization code")
                self._used_auth_codes.add(code_hash)
                grant = self._grants.get(record.grant_id)

            if now > record.expires_at:
                raise OAuthError("invalid_grant", "Authorization code expired")
            if record.client_id != client_id or record.redirect_uri != redirect_uri:
                raise OAuthError("invalid_grant", "Client or redirect_uri mismatch")
            if not hmac.compare_digest(_pkce_s256(verifier), record.code_challenge):
                raise OAuthError("invalid_grant", "PKCE verification failed")

            req_resource = params.get("resource")
            if req_resource is not None and req_resource.strip():
                canonical = self.validate_resource(req_resource)
                if canonical != record.resource:
                    raise OAuthError("invalid_target", "Resource mismatch")

            if grant is None or not grant.active:
                raise OAuthError("invalid_grant", "Grant is revoked")

            self._logger.log("oauth_token_issue", status="ok", corr_id=grant.grant_id[:12])
            return self._mint_tokens(grant, record.resource)

        if grant_type == "refresh_token":
            raw_refresh = params.get("refresh_token", "")
            if not raw_refresh:
                raise OAuthError("invalid_request", "Missing refresh_token")
            refresh_hash = _sha256_hex(raw_refresh)
            with self._lock:
                rec = self._refresh_tokens.pop(refresh_hash, None)
                grant = self._grants.get(rec.grant_id) if rec else None
            if rec is None or now > rec.expires_at:
                raise OAuthError("invalid_grant", "Invalid or expired refresh token")
            if rec.client_id != client_id or grant is None or not grant.active:
                raise OAuthError("invalid_grant", "Refresh token revoked or client mismatch")
            self._logger.log("oauth_token_refresh", status="ok", corr_id=grant.grant_id[:12])
            return self._mint_tokens(grant, rec.resource)

        raise OAuthError("unsupported_grant_type", "Unsupported grant_type")

    def verify_access_token(self, token: str) -> Grant:
        base = self.public_base_url
        try:
            claims = jwt.decode(
                token,
                self._public_key,
                algorithms=["EdDSA"],
                audience=[base, f"{base}/mcp"],
                issuer=base,
                options={"require": ["exp", "iss", "sub", "aud", "grant_id", "jti"]},
            )
        except jwt.PyJWTError as exc:
            raise OAuthError("invalid_token", "Token validation failed", status_code=401) from exc

        grant_id = str(claims.get("grant_id", ""))
        scopes = str(claims.get("scope", "")).split()
        if "mcp:read" not in scopes:
            raise OAuthError("insufficient_scope", "Missing mcp:read scope", status_code=401)

        with self._lock:
            grant = self._grants.get(grant_id)
        if grant is None or not grant.active or grant.user_sub != claims.get("sub"):
            raise OAuthError("invalid_token", "Grant revoked or unknown", status_code=401)
        return grant

    def revoke_grant(self, grant_id: str) -> bool:
        with self._lock:
            grant = self._grants.get(grant_id)
            if grant is None:
                return False
            grant.active = False
            dead = [k for k, v in self._refresh_tokens.items() if v.grant_id == grant_id]
            for k in dead:
                self._refresh_tokens.pop(k, None)
        self._logger.log("oauth_grant_revoked", status="ok", corr_id=grant_id[:12])
        return True

    def revoke_device_grants(self, device_id: str) -> int:
        with self._lock:
            targets = [g.grant_id for g in self._grants.values() if g.device_id == device_id and g.active]
        count = 0
        for gid in targets:
            if self.revoke_grant(gid):
                count += 1
        return count

    def revoke_token(self, token: str) -> bool:
        if not token:
            return False
        refresh_hash = _sha256_hex(token)
        grant_id: str | None = None
        with self._lock:
            rec = self._refresh_tokens.get(refresh_hash)
            if rec is not None:
                grant_id = rec.grant_id
        if grant_id is None:
            try:
                claims = jwt.decode(
                    token,
                    self._public_key,
                    algorithms=["EdDSA"],
                    options={"verify_aud": False, "verify_exp": False},
                )
                grant_id = str(claims.get("grant_id", "")) or None
            except jwt.PyJWTError:
                grant_id = None
        if grant_id:
            return self.revoke_grant(grant_id)
        return False
