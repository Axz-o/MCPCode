"""Public Streamable HTTP MCP Gateway and OAuth 2.1 Authorization UI for Zero Friction PoC."""
from __future__ import annotations

import base64
from dataclasses import dataclass
import html
import json
from typing import Any
from urllib.parse import urlparse

from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from starlette.routing import Route

from .logging_meta import MetadataLogger
from .oauth import OAuthError, OAuthServer
from .pairing import PairingStore
from .relay import DeviceOfflineError, RelayError, RelayHub, SessionSupersededError


@dataclass
class GatewayRuntime:
    oauth: OAuthServer
    pairing: PairingStore
    relay: RelayHub
    logger: MetadataLogger
    mode: str

    def set_public_base_url(self, url: str) -> None:
        self.oauth.set_public_base_url(url)


def _client_ip(request: Request) -> str:
    cf_ip = request.headers.get("cf-connecting-ip")
    if cf_ip:
        return cf_ip.strip()
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _parse_basic_auth(header_val: str | None) -> tuple[str, str] | None:
    if not header_val or not header_val.lower().startswith("basic "):
        return None
    try:
        decoded = base64.b64decode(header_val[6:].strip()).decode("utf-8")
        cid, secret = decoded.split(":", 1)
        return cid, secret
    except Exception:
        return None


def _is_allowed_origin(origin: str, public_base_url: str, *, allow_loopback: bool) -> bool:
    parsed = urlparse(origin.strip())
    if not parsed.scheme or not parsed.netloc:
        return False
    origin_norm = f"{parsed.scheme}://{parsed.netloc}".lower()
    base_parsed = urlparse(public_base_url)
    base_norm = f"{base_parsed.scheme}://{base_parsed.netloc}".lower()
    if origin_norm == base_norm:
        return True
    if origin_norm in {"https://chatgpt.com", "https://chat.openai.com", "https://platform.openai.com"}:
        return True
    if allow_loopback and parsed.scheme == "http" and parsed.hostname in {"127.0.0.1", "localhost"}:
        return True
    return False


def _authorize_html(
    *,
    action_url: str,
    tx_id: str,
    csrf_token: str,
    client_name: str,
    scope: str,
    error_message: str | None = None,
) -> str:
    err_block = (
        f'<div class="error" role="alert">{html.escape(error_message)}</div>'
        if error_message
        else ""
    )
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Connect MCP Code (Zero Friction PoC)</title>
  <style>
    body {{ font-family: system-ui, sans-serif; background: #0f1115; color: #f1f5f9; margin: 0; padding: 24px; }}
    .card {{ max-width: 440px; margin: 40px auto; background: #181b22; border: 1px solid #2b3140; border-radius: 12px; padding: 24px; }}
    h1 {{ font-size: 20px; margin: 0 0 8px; }}
    p, li {{ font-size: 14px; color: #cbd5e1; line-height: 1.5; }}
    label {{ display: block; font-size: 13px; margin: 16px 0 6px; font-weight: 600; }}
    input[type=text] {{ width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #3b4254; background: #0d1016; color: #fff; font-family: monospace; font-size: 16px; letter-spacing: 1px; }}
    .consent {{ display: flex; gap: 8px; align-items: flex-start; margin: 16px 0; font-size: 13px; color: #e2e8f0; }}
    .actions {{ display: flex; gap: 10px; margin-top: 20px; }}
    button {{ padding: 10px 16px; border-radius: 8px; border: 0; font-weight: 600; cursor: pointer; }}
    .primary {{ background: #2563eb; color: #fff; flex: 1; }}
    .secondary {{ background: #2b3140; color: #e2e8f0; }}
    .error {{ background: #7f1d1d; border: 1px solid #ef4444; color: #fee2e2; padding: 10px; border-radius: 8px; font-size: 13px; margin-bottom: 12px; }}
  </style>
</head>
<body>
  <main class="card">
    <h1>Pair MCP Code with {html.escape(client_name)}</h1>
    <p>Enter the one-time pairing code displayed in your local MCP Code desktop app.</p>
    <ul>
      <li><strong>Scope:</strong> <code>{html.escape(scope)}</code> (read-only PoC)</li>
      <li><strong>Writes / edits:</strong> disabled in this PoC</li>
    </ul>
    {err_block}
    <form method="post" action="{html.escape(action_url)}">
      <input type="hidden" name="tx_id" value="{html.escape(tx_id)}" />
      <input type="hidden" name="csrf_token" value="{html.escape(csrf_token)}" />
      <label for="pairing_code">One-time pairing code (12 chars)</label>
      <input id="pairing_code" name="pairing_code" type="text" autocomplete="one-time-code" required placeholder="XXXX-XXXX-XXXX" />
      <label class="consent">
        <input type="checkbox" name="consent" value="yes" required />
        <span>I authorize this ChatGPT connection to read only my selected sample project folder while my desktop relay is connected.</span>
      </label>
      <div class="actions">
        <button class="primary" type="submit" name="decision" value="approve">Authorize Read-Only Access</button>
        <button class="secondary" type="submit" name="decision" value="deny" formnovalidate>Cancel</button>
      </div>
    </form>
  </main>
</body>
</html>"""


def _tool_definitions(mode: str) -> list[dict[str, Any]]:
    read_annotations = {
        "readOnlyHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
        "openWorldHint": False,
    }
    tools: list[dict[str, Any]] = [
        {
            "name": "device_status",
            "description": "Check whether the bound local MCP Code desktop relay is connected.",
            "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
            "annotations": read_annotations,
        }
    ]
    if mode == "readonly_files":
        tools.extend(
            [
                {
                    "name": "get_profile",
                    "description": "Return the opaque stable profile id for the paired connection.",
                    "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
                    "outputSchema": {
                        "$schema": "https://json-schema.org/draft/2020-12/schema",
                        "type": "object",
                        "properties": {
                            "id": {"type": "string", "minLength": 1, "pattern": "\\S"},
                            "nickname": {"type": "string"},
                        },
                        "required": ["id"],
                        "additionalProperties": False,
                    },
                    "annotations": read_annotations,
                    "_meta": {"openai/profile": True},
                },
                {
                    "name": "list_files",
                    "description": "List immediate entries inside the bound sample project folder (read-only).",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "path": {"type": "string", "default": "."},
                            "offset": {"type": "integer", "minimum": 0, "default": 0},
                            "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 50},
                        },
                        "additionalProperties": False,
                    },
                    "annotations": read_annotations,
                },
                {
                    "name": "read_file",
                    "description": "Read bounded UTF-8 lines from a file inside the bound sample project folder. Secret files are blocked.",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "path": {"type": "string"},
                            "start_line": {"type": "integer", "minimum": 1, "default": 1},
                            "max_lines": {"type": "integer", "minimum": 1, "maximum": 200, "default": 120},
                        },
                        "required": ["path"],
                        "additionalProperties": False,
                    },
                    "annotations": read_annotations,
                },
            ]
        )
    return tools


def create_gateway_app(
    public_base_url: str,
    *,
    hmac_key: bytes,
    mode: str = "readonly_files",
    allow_loopback_redirects: bool = False,
    poll_wait_seconds: float = 20.0,
    device_stale_seconds: float = 35.0,
    cimd_fetcher=None,
) -> tuple[Starlette, GatewayRuntime]:
    if mode not in {"status_only", "readonly_files"}:
        raise ValueError("mode must be 'status_only' or 'readonly_files'")

    logger = MetadataLogger()
    pairing = PairingStore(hmac_key=hmac_key, logger=logger)
    oauth = OAuthServer(
        public_base_url=public_base_url,
        pairing_store=pairing,
        allow_loopback_redirects=allow_loopback_redirects,
        cimd_fetcher=cimd_fetcher,
        logger=logger,
    )
    relay = RelayHub(device_stale_seconds=device_stale_seconds, logger=logger)
    runtime = GatewayRuntime(oauth=oauth, pairing=pairing, relay=relay, logger=logger, mode=mode)
    mcp_sessions: dict[str, dict[str, Any]] = {}

    async def healthz(_request: Request) -> JSONResponse:
        return JSONResponse({"ok": True, "mode": mode, "zero_friction_poc": True})

    async def well_known_prm(_request: Request) -> JSONResponse:
        return JSONResponse(oauth.protected_resource_metadata())

    async def well_known_as(_request: Request) -> JSONResponse:
        return JSONResponse(oauth.authorization_server_metadata())

    async def well_known_jwks(_request: Request) -> JSONResponse:
        return JSONResponse(oauth.jwks())

    async def oauth_register(request: Request) -> JSONResponse:
        try:
            body = await request.json()
            if not isinstance(body, dict):
                raise OAuthError("invalid_client_metadata", "JSON object required")
            created = oauth.register_client(body)
            return JSONResponse(created, status_code=201)
        except OAuthError as exc:
            return JSONResponse({"error": exc.error, "error_description": exc.description}, status_code=exc.status_code)
        except Exception:
            return JSONResponse({"error": "invalid_client_metadata"}, status_code=400)

    async def oauth_authorize_get(request: Request) -> Response:
        qp = request.query_params
        try:
            tx = oauth.start_authorize(
                client_id=qp.get("client_id", ""),
                redirect_uri=qp.get("redirect_uri", ""),
                response_type=qp.get("response_type", ""),
                code_challenge=qp.get("code_challenge", ""),
                code_challenge_method=qp.get("code_challenge_method", ""),
                scope=qp.get("scope"),
                state=qp.get("state"),
                resource=qp.get("resource"),
            )
            page = _authorize_html(
                action_url=f"{oauth.public_base_url}/oauth/authorize",
                tx_id=tx.tx_id,
                csrf_token=tx.csrf_token,
                client_name="ChatGPT",
                scope=tx.scope,
            )
            return HTMLResponse(page)
        except OAuthError as exc:
            return JSONResponse({"error": exc.error, "error_description": exc.description}, status_code=exc.status_code)

    async def oauth_authorize_post(request: Request) -> Response:
        form = await request.form()
        tx_id = str(form.get("tx_id", ""))
        csrf_token = str(form.get("csrf_token", ""))
        raw_code = str(form.get("pairing_code", ""))
        decision = str(form.get("decision", "approve"))
        consent = "yes" if (decision != "deny" and str(form.get("consent", "")) == "yes") else "no"
        try:
            res = oauth.complete_authorize(
                tx_id,
                csrf_token=csrf_token,
                raw_code=raw_code,
                consent=consent,
                ip_addr=_client_ip(request),
            )
            if res.get("done"):
                return RedirectResponse(url=res["redirect_url"], status_code=302)
            tx = oauth.get_transaction(tx_id)
            if tx is None:
                return JSONResponse({"error": "invalid_request", "error_description": "Transaction expired"}, status_code=400)
            reason = res.get("error_reason", "invalid")
            msg_map = {
                "invalid": "Invalid pairing code. Check the 12-character code in MCP Code desktop.",
                "expired": "Pairing code expired (max 5 minutes). Generate a new code.",
                "replay": "Pairing code already used. Generate a new code.",
                "code_invalidated": "Too many failed attempts; code invalidated. Generate a new code.",
                "rate_limited": "Too many attempts from this address. Wait before retrying.",
            }
            page = _authorize_html(
                action_url=f"{oauth.public_base_url}/oauth/authorize",
                tx_id=tx.tx_id,
                csrf_token=tx.csrf_token,
                client_name="ChatGPT",
                scope=tx.scope,
                error_message=msg_map.get(reason, "Pairing failed."),
            )
            return HTMLResponse(page, status_code=int(res.get("status_code", 400)))
        except OAuthError as exc:
            return JSONResponse({"error": exc.error, "error_description": exc.description}, status_code=exc.status_code)

    async def oauth_token(request: Request) -> JSONResponse:
        form = await request.form()
        params = {k: str(v) for k, v in form.items()}
        basic = _parse_basic_auth(request.headers.get("authorization"))
        try:
            tokens = oauth.exchange_token(params, basic_auth=basic)
            return JSONResponse(tokens, headers={"Cache-Control": "no-store", "Pragma": "no-cache"})
        except OAuthError as exc:
            return JSONResponse({"error": exc.error, "error_description": exc.description}, status_code=exc.status_code)

    async def oauth_revoke(request: Request) -> JSONResponse:
        form = await request.form()
        token = str(form.get("token", ""))
        oauth.revoke_token(token)
        return JSONResponse({}, status_code=200)

    async def relay_challenge(request: Request) -> JSONResponse:
        try:
            body = await request.json()
            res = relay.issue_challenge(str(body.get("device_id", "")))
            return JSONResponse(res)
        except RelayError as exc:
            return JSONResponse({"error": exc.code, "error_description": exc.message}, status_code=exc.status_code)
        except Exception:
            return JSONResponse({"error": "bad_request"}, status_code=400)

    async def relay_register(request: Request) -> JSONResponse:
        try:
            body = await request.json()
            res = relay.register_device(
                device_id=str(body.get("device_id", "")),
                public_key_b64=str(body.get("public_key_b64", "")),
                nonce=str(body.get("nonce", "")),
                signature_b64=str(body.get("signature_b64", "")),
                label=str(body.get("label", "")),
            )
            return JSONResponse(res)
        except RelayError as exc:
            return JSONResponse({"error": exc.code, "error_description": exc.message}, status_code=exc.status_code)
        except Exception:
            return JSONResponse({"error": "bad_request"}, status_code=400)

    async def relay_pairing(request: Request) -> JSONResponse:
        try:
            body = await request.json()
            device_id = str(body.get("device_id", ""))
            ticket = str(body.get("relay_ticket", ""))
            session = relay.authenticate_device(device_id, ticket)
            ttl = int(body.get("ttl_seconds", 300))
            created = pairing.create_code(session.device_id, ttl_seconds=ttl, label=session.label)
            return JSONResponse(created, headers={"Cache-Control": "no-store"})
        except RelayError as exc:
            return JSONResponse({"error": exc.code, "error_description": exc.message}, status_code=exc.status_code)
        except Exception:
            return JSONResponse({"error": "bad_request"}, status_code=400)

    async def relay_poll(request: Request) -> Response:
        try:
            body = await request.json()
            device_id = str(body.get("device_id", ""))
            ticket = str(body.get("relay_ticket", ""))
            wait_s = min(float(body.get("wait_seconds", poll_wait_seconds)), poll_wait_seconds)
            task = await relay.poll(device_id, ticket, wait_seconds=wait_s)
            if task is None:
                return Response(status_code=204)
            return JSONResponse({"task": task})
        except SessionSupersededError as exc:
            return JSONResponse({"error": exc.code, "error_description": exc.message}, status_code=exc.status_code)
        except RelayError as exc:
            return JSONResponse({"error": exc.code, "error_description": exc.message}, status_code=exc.status_code)
        except Exception:
            return JSONResponse({"error": "bad_request"}, status_code=400)

    async def relay_response(request: Request) -> JSONResponse:
        try:
            body = await request.json()
            relay.submit_response(
                device_id=str(body.get("device_id", "")),
                relay_ticket=str(body.get("relay_ticket", "")),
                task_id=str(body.get("task_id", "")),
                payload=body.get("payload", {}),
            )
            return JSONResponse({"ok": True})
        except RelayError as exc:
            return JSONResponse({"error": exc.code, "error_description": exc.message}, status_code=exc.status_code)
        except Exception:
            return JSONResponse({"error": "bad_request"}, status_code=400)

    async def relay_disconnect(request: Request) -> JSONResponse:
        try:
            body = await request.json()
            revoked = relay.disconnect_device(
                device_id=str(body.get("device_id", "")),
                relay_ticket=str(body.get("relay_ticket", "")),
                oauth_server=oauth,
            )
            return JSONResponse({"ok": True, "revoked_grants": revoked})
        except RelayError as exc:
            return JSONResponse({"error": exc.code, "error_description": exc.message}, status_code=exc.status_code)
        except Exception:
            return JSONResponse({"error": "bad_request"}, status_code=400)

    def _chunked_json(
        payload: dict[str, Any],
        *,
        status_code: int = 200,
        headers: dict[str, str] | None = None,
    ) -> StreamingResponse:
        # Emit valid HTTP/1.1 chunked JSON on /mcp to avoid Windows loopback filter mangling Content-Length.
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")

        async def _chunks():
            yield raw

        return StreamingResponse(
            _chunks(),
            status_code=status_code,
            media_type="application/json",
            headers=headers,
        )

    def _unauthorized_mcp() -> StreamingResponse:
        prm = f"{oauth.public_base_url}/.well-known/oauth-protected-resource"
        return _chunked_json(
            {"error": "unauthorized"},
            status_code=401,
            headers={"WWW-Authenticate": f'Bearer resource_metadata="{prm}", scope="mcp:read"'},
        )

    def _authorize_mcp_request(request: Request):
        origin = request.headers.get("origin")
        if origin and not _is_allowed_origin(origin, oauth.public_base_url, allow_loopback=allow_loopback_redirects):
            return None, _chunked_json({"error": "forbidden_origin"}, status_code=403)
        auth_header = request.headers.get("authorization", "")
        if not auth_header.startswith("Bearer "):
            return None, _unauthorized_mcp()
        token = auth_header[7:].strip()
        try:
            grant = oauth.verify_access_token(token)
            return grant, None
        except OAuthError:
            return None, _unauthorized_mcp()

    def _rpc_result(rpc_id: Any, result: dict[str, Any], headers: dict[str, str] | None = None) -> StreamingResponse:
        return _chunked_json({"jsonrpc": "2.0", "id": rpc_id, "result": result}, headers=headers)

    def _rpc_error(rpc_id: Any, code: int, message: str, status_code: int = 200) -> StreamingResponse:
        return _chunked_json(
            {"jsonrpc": "2.0", "id": rpc_id, "error": {"code": code, "message": message}},
            status_code=status_code,
        )

    async def mcp_endpoint(request: Request) -> Response:
        raw_bytes = b""
        if request.method == "POST":
            cl_hdr = request.headers.get("content-length")
            if cl_hdr and cl_hdr.isdigit() and int(cl_hdr) > 512_000:
                return _rpc_error(None, -32600, "Request body exceeds PoC limit", status_code=413)
            raw_bytes = await request.body()
            if len(raw_bytes) > 512_000:
                return _rpc_error(None, -32600, "Request body exceeds PoC limit", status_code=413)

        grant, err_resp = _authorize_mcp_request(request)
        if err_resp is not None:
            return err_resp

        if request.method == "GET":
            return Response(status_code=405, headers={"Allow": "POST, DELETE"})
        if request.method == "DELETE":
            sid = request.headers.get("mcp-session-id")
            if sid:
                mcp_sessions.pop(sid, None)
            return Response(status_code=204)

        try:
            msg = json.loads(raw_bytes.decode("utf-8"))
        except Exception:
            return _rpc_error(None, -32700, "Parse error", status_code=400)

        if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
            return _rpc_error(None, -32600, "Invalid JSON-RPC request", status_code=400)

        method = msg.get("method")
        rpc_id = msg.get("id")
        params = msg.get("params") if isinstance(msg.get("params"), dict) else {}

        # Notifications have no id and return 202 Accepted.
        if rpc_id is None:
            logger.log("mcp_notification", status="ok", corr_id=grant.grant_id[:12], reason_code=str(method or ""))
            return Response(status_code=202)

        if method == "initialize":
            import secrets

            sid = f"mcps_{secrets.token_urlsafe(18)}"
            mcp_sessions[sid] = {"grant_id": grant.grant_id, "user_sub": grant.user_sub}
            proto = str(params.get("protocolVersion") or "2025-11-25")
            logger.log("mcp_initialize", status="ok", corr_id=grant.grant_id[:12])
            return _rpc_result(
                rpc_id,
                {
                    "protocolVersion": proto,
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": {"name": "MCP Code Zero Friction PoC", "version": "0.3.0-poc"},
                },
                headers={"Mcp-Session-Id": sid},
            )

        sid = request.headers.get("mcp-session-id")
        if sid:
            sess = mcp_sessions.get(sid)
            if sess is None or sess["grant_id"] != grant.grant_id:
                return _chunked_json({"error": "invalid_session"}, status_code=404)

        if method == "ping":
            return _rpc_result(rpc_id, {})

        if method == "tools/list":
            logger.log("mcp_tools_list", status="ok", corr_id=grant.grant_id[:12])
            return _rpc_result(rpc_id, {"tools": _tool_definitions(mode)})

        if method == "tools/call":
            tool_name = str(params.get("name", ""))
            args = params.get("arguments")
            if args is None:
                args = {}
            if not isinstance(args, dict):
                return _rpc_error(rpc_id, -32602, "Tool arguments must be an object")

            allowed_names = {t["name"] for t in _tool_definitions(mode)}
            if tool_name not in allowed_names:
                logger.log("mcp_tool_denied", status="denied", corr_id=grant.grant_id[:12], reason_code="unknown_tool")
                return _rpc_error(rpc_id, -32601, f"Tool '{tool_name}' is not available in PoC read-only mode")

            if tool_name == "device_status":
                status_payload = relay.device_status(grant)
                logger.log("mcp_tool_call", status="ok", corr_id=grant.grant_id[:12], reason_code="device_status")
                return _rpc_result(
                    rpc_id,
                    {
                        "content": [{"type": "text", "text": json.dumps(status_payload)}],
                        "structuredContent": status_payload,
                        "isError": False,
                    },
                )

            if tool_name == "get_profile":
                status_payload = relay.device_status(grant)
                profile_payload = {"id": grant.user_sub, "nickname": status_payload["device_label"]}
                logger.log("mcp_tool_call", status="ok", corr_id=grant.grant_id[:12], reason_code="get_profile")
                return _rpc_result(
                    rpc_id,
                    {
                        "content": [{"type": "text", "text": json.dumps(profile_payload)}],
                        "structuredContent": profile_payload,
                        "isError": False,
                    },
                )

            # Strictly forward only explicitly allowed read-only arguments.
            if tool_name == "list_files":
                clean_args = {
                    "path": str(args.get("path", ".")),
                    "offset": max(0, int(args.get("offset", 0))),
                    "limit": max(1, min(int(args.get("limit", 50)), 100)),
                }
            elif tool_name == "read_file":
                if "path" not in args or not isinstance(args["path"], str):
                    return _rpc_error(rpc_id, -32602, "read_file requires string path")
                clean_args = {
                    "path": args["path"],
                    "start_line": max(1, int(args.get("start_line", 1))),
                    "max_lines": max(1, min(int(args.get("max_lines", 120)), 200)),
                }
            else:
                return _rpc_error(rpc_id, -32601, "Tool not enabled")

            try:
                dispatched = await relay.dispatch(grant, tool_name, clean_args)
                if dispatched.get("isError"):
                    msg_text = str(dispatched.get("error", "Local read error"))[:200]
                    return _rpc_result(
                        rpc_id,
                        {
                            "content": [{"type": "text", "text": msg_text}],
                            "isError": True,
                        },
                    )
                structured = dispatched.get("data", {})
                return _rpc_result(
                    rpc_id,
                    {
                        "content": [{"type": "text", "text": json.dumps(structured, ensure_ascii=False)}],
                        "structuredContent": structured,
                        "isError": False,
                    },
                )
            except DeviceOfflineError:
                return _rpc_result(
                    rpc_id,
                    {
                        "content": [{"type": "text", "text": "Paired desktop device is offline. Keep MCP Code desktop open and try again."}],
                        "isError": True,
                    },
                )
            except RelayError as exc:
                return _rpc_result(
                    rpc_id,
                    {
                        "content": [{"type": "text", "text": f"Relay error: {exc.code}"}],
                        "isError": True,
                    },
                )

        return _rpc_error(rpc_id, -32601, f"Unsupported method: {method}")

    routes = [
        Route("/healthz", healthz, methods=["GET"]),
        Route("/.well-known/oauth-protected-resource", well_known_prm, methods=["GET"]),
        Route("/.well-known/oauth-protected-resource/mcp", well_known_prm, methods=["GET"]),
        Route("/.well-known/oauth-authorization-server", well_known_as, methods=["GET"]),
        Route("/.well-known/openid-configuration", well_known_as, methods=["GET"]),
        Route("/.well-known/jwks.json", well_known_jwks, methods=["GET"]),
        Route("/oauth/register", oauth_register, methods=["POST"]),
        Route("/oauth/authorize", oauth_authorize_get, methods=["GET"]),
        Route("/oauth/authorize", oauth_authorize_post, methods=["POST"]),
        Route("/oauth/token", oauth_token, methods=["POST"]),
        Route("/oauth/revoke", oauth_revoke, methods=["POST"]),
        Route("/relay/challenge", relay_challenge, methods=["POST"]),
        Route("/relay/register", relay_register, methods=["POST"]),
        Route("/relay/pairing", relay_pairing, methods=["POST"]),
        Route("/relay/poll", relay_poll, methods=["POST"]),
        Route("/relay/response", relay_response, methods=["POST"]),
        Route("/relay/disconnect", relay_disconnect, methods=["POST"]),
        Route("/mcp", mcp_endpoint, methods=["POST", "GET", "DELETE"]),
    ]
    app = Starlette(routes=routes)
    app.router.redirect_slashes = False
    return app, runtime
