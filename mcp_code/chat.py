"""Text-only AI chat across OpenAI, Anthropic, xAI, and Google Gemini. No tools, file reads, or project mutations are delegated."""
from __future__ import annotations

import json
import os
import socket
import time
import uuid
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from .secrets import SecretStore
from .service import Service
from .store import Store

MODEL = "gpt-5.4-mini"
OPENAI_ENDPOINT = "https://api.openai.com/v1/responses"
ANTHROPIC_ENDPOINT = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"
XAI_ENDPOINT = "https://api.x.ai/v1/chat/completions"
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

PROVIDERS: dict[str, dict[str, Any]] = {
    "openai": {
        "id": "openai",
        "label": "OpenAI",
        "api_label": "OpenAI API",
        "env_var": "OPENAI_API_KEY",
        "available": True,
        "models": [
            {"id": "gpt-5.4-mini", "label": "GPT-5.4 mini", "efforts": ["low", "medium", "high"], "default_effort": "medium"},
            {"id": "gpt-5.4", "label": "GPT-5.4", "efforts": ["low", "medium", "high"], "default_effort": "medium"},
            {"id": "gpt-4.1-mini", "label": "GPT-4.1 mini", "efforts": [], "default_effort": None},
        ],
    },
    "anthropic": {
        "id": "anthropic",
        "label": "Anthropic (Claude)",
        "api_label": "Anthropic API",
        "env_var": "ANTHROPIC_API_KEY",
        "available": True,
        "models": [
            {"id": "claude-sonnet-4-6", "label": "Claude Sonnet 4.6", "efforts": ["low", "medium", "high"], "default_effort": "medium"},
            {"id": "claude-opus-4-6", "label": "Claude Opus 4.6", "efforts": ["low", "medium", "high", "max"], "default_effort": "medium"},
            {"id": "claude-haiku-4-5", "label": "Claude Haiku 4.5", "efforts": [], "default_effort": None},
        ],
    },
    "xai": {
        "id": "xai",
        "label": "xAI (Grok)",
        "api_label": "xAI API",
        "env_var": "XAI_API_KEY",
        "available": True,
        "models": [
            {"id": "grok-4.7", "label": "Grok 4.7", "efforts": ["low", "medium", "high", "xhigh"], "default_effort": "medium"},
            {"id": "grok-3-mini", "label": "Grok 3 mini", "efforts": ["low", "high"], "default_effort": "low"},
            {"id": "grok-3", "label": "Grok 3", "efforts": [], "default_effort": None},
        ],
    },
    "gemini": {
        "id": "gemini",
        "label": "Google (Gemini)",
        "api_label": "Gemini API",
        "env_var": "GEMINI_API_KEY",
        "available": True,
        "models": [
            {"id": "gemini-3.5-flash-lite", "label": "Gemini 3.5 Flash-Lite", "efforts": [], "default_effort": None},
            {"id": "gemini-4-hydrogen", "label": "Gemini 4 Hydrogen", "efforts": [], "default_effort": None},
            {"id": "gemini-3.8-flash", "label": "Gemini 3.8 Flash", "efforts": [], "default_effort": None},
            {"id": "gemini-3.1-flash-lite", "label": "Gemini 3.1 Flash-Lite", "efforts": [], "default_effort": None},
            {"id": "gemini-3.6-flash", "label": "Gemini 3.6 Flash", "efforts": [], "default_effort": None},
        ],
    },
}


def _extract_http_error(exc: HTTPError) -> str:
    try:
        raw = exc.read().decode("utf-8", errors="replace").strip()
        if not raw:
            return ""
        data = json.loads(raw)
        if isinstance(data, dict):
            err = data.get("error")
            if isinstance(err, dict) and isinstance(err.get("message"), str):
                return err["message"].strip()[:240]
            if isinstance(data.get("message"), str):
                return data["message"].strip()[:240]
        return raw[:200]
    except Exception:
        return ""


def _format_http_error(label: str, exc: HTTPError, *, for_verify: bool = False) -> RuntimeError:
    detail = _extract_http_error(exc)
    suffix = f" ({detail})" if detail else ""
    if exc.code == 503:
        return RuntimeError(
            f"{label} returned HTTP 503 (model temporarily overloaded or unavailable){suffix}. Wait a moment or pick another model."
        )
    if exc.code == 429:
        return RuntimeError(
            f"{label} returned HTTP 429 (rate limit or quota exceeded){suffix}. Wait before retrying or switch models."
        )
    hint = "Check the key and model access." if for_verify else "Check your key, model access and account limits."
    return RuntimeError(f"{label} returned HTTP {exc.code}{suffix}. {hint}")


def _is_timeout_error(exc: Exception) -> bool:
    if isinstance(exc, (TimeoutError, socket.timeout)):
        return True
    reason = getattr(exc, "reason", None)
    if isinstance(reason, (TimeoutError, socket.timeout)):
        return True
    return "timed out" in str(exc).lower()


def _format_network_error(label: str, exc: Exception, *, for_verify: bool = False) -> RuntimeError:
    if _is_timeout_error(exc):
        suffix = " while verifying the key" if for_verify else ""
        return RuntimeError(f"{label} request timed out{suffix}. Try again or pick a faster model.")
    suffix = " to verify the key" if for_verify else ". Check the network connection"
    return RuntimeError(f"Could not reach {label}{suffix}.")


def _find_model(provider_id: str, model_id: str) -> dict[str, Any] | None:
    provider = PROVIDERS.get(provider_id)
    if not provider:
        return None
    return next((m for m in provider["models"] if m["id"] == model_id), None)


def _validate_key_format(provider_id: str, key: str) -> str:
    if not isinstance(key, str):
        raise ValueError("Enter a valid API key")
    cleaned = key.strip()
    if not cleaned or len(cleaned) > 400 or any(char.isspace() for char in cleaned):
        raise ValueError("Enter a valid API key")
    if provider_id == "openai" and not cleaned.startswith("sk-"):
        raise ValueError("Enter a valid OpenAI API key")
    if provider_id == "anthropic" and not cleaned.startswith("sk-ant-"):
        raise ValueError("Enter a valid Anthropic API key (starts with sk-ant-)")
    if provider_id == "xai" and not (cleaned.startswith("xai-") or cleaned.startswith("sk-")):
        raise ValueError("Enter a valid xAI API key (starts with xai-)")
    if provider_id == "gemini" and len(cleaned) < 8:
        raise ValueError("Enter a valid Google Gemini API key")
    return cleaned


_WORKSPACE_TOOLS: list[dict[str, Any]] = [
    {
        "name": "list_files",
        "description": "List files and folders inside the active project directory.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Relative directory path, defaults to '.'."},
                "depth": {"type": "integer", "description": "Directory traversal depth (1-4)."},
            },
        },
    },
    {
        "name": "read_file",
        "description": "Read a text file inside the active project.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Relative path to the file."},
                "start_line": {"type": "integer", "description": "1-based starting line number."},
                "max_lines": {"type": "integer", "description": "Maximum lines to read (up to 400)."},
            },
            "required": ["path"],
        },
    },
    {
        "name": "search_files",
        "description": "Search for a text substring inside files of the active project.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Text to search for."},
            },
            "required": ["query"],
        },
    },
    {
        "name": "propose_file",
        "description": (
            "Stage creating a new file or updating an existing file in the project approval queue. "
            "The user approves the staged file to write it to disk."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Relative file path inside the project (e.g. 'index.html')."},
                "content": {"type": "string", "description": "Complete UTF-8 file contents."},
            },
            "required": ["path", "content"],
        },
    },
    {
        "name": "propose_delete",
        "description": "Stage deleting an existing file in the project approval queue.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Relative file path to delete."},
            },
            "required": ["path"],
        },
    },
]

_MAX_TOOL_ROUNDS = 10


def _openai_tools() -> list[dict[str, Any]]:
    return [{"type": "function", **tool} for tool in _WORKSPACE_TOOLS]


def _anthropic_tools() -> list[dict[str, Any]]:
    return [
        {"name": tool["name"], "description": tool["description"], "input_schema": tool["parameters"]}
        for tool in _WORKSPACE_TOOLS
    ]


def _xai_tools() -> list[dict[str, Any]]:
    return [{"type": "function", "function": tool} for tool in _WORKSPACE_TOOLS]


def _gemini_tools() -> list[dict[str, Any]]:
    return [{"functionDeclarations": _WORKSPACE_TOOLS}]


class ChatRuntime:
    def __init__(self, store: Store):
        self.store = store
        self.service = Service(store)
        self.secrets = SecretStore(store.path.with_name("secrets.dpapi"))
        self._prefs_path = store.path.with_name("chat-prefs.json")
        self._session_keys: dict[str, str] = {}
        self._provider_id = "openai"
        self._model = MODEL
        self._effort: str | None = "medium"
        self._load_prefs()

    def _load_prefs(self) -> None:
        if not self._prefs_path.is_file():
            return
        try:
            data = json.loads(self._prefs_path.read_text(encoding="utf-8"))
        except Exception:
            return
        pid = data.get("provider_id")
        mid = data.get("model")
        effort = data.get("effort")
        if isinstance(pid, str) and pid in PROVIDERS and isinstance(mid, str):
            spec = _find_model(pid, mid) or PROVIDERS[pid]["models"][0]
            self._provider_id = pid
            self._model = spec["id"]
            efforts = spec["efforts"]
            self._effort = effort if effort in efforts else spec["default_effort"]

    def _save_prefs(self) -> None:
        try:
            self._prefs_path.parent.mkdir(parents=True, exist_ok=True)
            self._prefs_path.write_text(
                json.dumps({"provider_id": self._provider_id, "model": self._model, "effort": self._effort}),
                encoding="utf-8",
            )
        except Exception:
            pass

    def _resolve_key(self, provider_id: str) -> tuple[str | None, str]:
        session_val = self._session_keys.get(provider_id)
        if session_val:
            return session_val, "secure_store"
        stored = self.secrets.get(f"provider:{provider_id}")
        if stored:
            return stored, "secure_store"
        env_var = PROVIDERS[provider_id]["env_var"]
        env_val = os.environ.get(env_var, "").strip()
        if env_val:
            return env_val, "env"
        return None, "none"

    def _verify_remote(self, provider_id: str, key: str) -> None:
        if provider_id == "openai":
            check = Request(f"https://api.openai.com/v1/models/{MODEL}", headers={"Authorization": f"Bearer {key}"})
            label = "OpenAI API"
        elif provider_id == "anthropic":
            check = Request(
                "https://api.anthropic.com/v1/models",
                headers={"x-api-key": key, "anthropic-version": ANTHROPIC_VERSION},
            )
            label = "Anthropic API"
        elif provider_id == "xai":
            check = Request("https://api.x.ai/v1/models", headers={"Authorization": f"Bearer {key}"})
            label = "xAI API"
        elif provider_id == "gemini":
            check = Request(GEMINI_API_BASE, headers={"x-goog-api-key": key})
            label = "Gemini API"
        else:
            raise ValueError("Unsupported AI provider")

        try:
            with urlopen(check, timeout=15) as response:
                if response.status != 200:
                    raise RuntimeError(f"{label} could not verify the key")
        except HTTPError as exc:
            raise _format_http_error(label, exc, for_verify=True) from exc
        except (URLError, TimeoutError, socket.timeout) as exc:
            raise _format_network_error(label, exc, for_verify=True) from exc

    def status(self) -> dict[str, Any]:
        providers_out = []
        for pid, meta in PROVIDERS.items():
            _, source = self._resolve_key(pid)
            providers_out.append({
                "id": pid,
                "label": meta["label"],
                "configured": source != "none",
                "source": source,
                "env_var": meta["env_var"],
                "available": meta["available"],
                "models": meta["models"],
            })
        active_meta = PROVIDERS[self._provider_id]
        _, active_source = self._resolve_key(self._provider_id)
        return {
            "provider": active_meta["api_label"],
            "provider_id": self._provider_id,
            "model": self._model,
            "effort": self._effort,
            "configured": active_source != "none",
            "providers": providers_out,
        }

    def set_key(self, key: str, provider: str = "openai", verify: bool = True) -> dict[str, Any]:
        if provider not in PROVIDERS:
            raise ValueError("Unsupported AI provider")
        cleaned = _validate_key_format(provider, key)
        if verify:
            self._verify_remote(provider, cleaned)
        self._session_keys[provider] = cleaned
        self.secrets.set(f"provider:{provider}", cleaned)
        # If current active provider is unconfigured, auto-select newly configured provider
        _, current_source = self._resolve_key(self._provider_id)
        if current_source == "none" or self._provider_id == provider:
            if self._provider_id != provider:
                first_model = PROVIDERS[provider]["models"][0]
                self._provider_id = provider
                self._model = first_model["id"]
                self._effort = first_model["default_effort"]
                self._save_prefs()
        return self.status()

    def verify_key(self, provider: str = "openai", key: str | None = None) -> dict[str, Any]:
        if provider not in PROVIDERS:
            raise ValueError("Unsupported AI provider")
        if key is not None and key.strip():
            cleaned = _validate_key_format(provider, key)
        else:
            cleaned, _ = self._resolve_key(provider)
            if not cleaned:
                raise ValueError(f"No {PROVIDERS[provider]['label']} key configured to verify")
        self._verify_remote(provider, cleaned)
        return self.status()

    def clear_key(self, provider: str = "openai") -> dict[str, Any]:
        if provider not in PROVIDERS:
            raise ValueError("Unsupported AI provider")
        self._session_keys.pop(provider, None)
        self.secrets.delete(f"provider:{provider}")
        return self.status()

    def set_selection(self, provider: str, model: str, effort: str | None = None) -> dict[str, Any]:
        if provider not in PROVIDERS:
            raise ValueError("Unsupported AI provider")
        spec = _find_model(provider, model)
        if not spec:
            raise ValueError(f"Unsupported model {model!r} for {provider}")
        efforts = spec["efforts"]
        if not efforts:
            resolved_effort = None
        elif effort is None:
            resolved_effort = spec["default_effort"]
        elif effort in efforts:
            resolved_effort = effort
        else:
            raise ValueError(f"Unsupported effort level {effort!r} for {model}")
        self._provider_id = provider
        self._model = model
        self._effort = resolved_effort
        self._save_prefs()
        return self.status()

    def history(self, project_id: int):
        return self.store.chat_messages(project_id)

    def send(self, project_id: int, text: str):
        project = self.store.project(project_id)
        if not isinstance(text, str) or not text.strip() or len(text) > 6000:
            raise ValueError("Message must contain 1–6000 characters")
        provider_id = self._provider_id
        key, _ = self._resolve_key(provider_id)
        if not key:
            label = PROVIDERS[provider_id]["label"]
            raise ValueError(f"{label} is not connected. Add an API key in Settings -> Connections.")
        history = self.store.chat_messages(project_id, 20)
        input_messages = [{"role": row["role"], "content": row["content"]} for row in history]
        input_messages.append({"role": "user", "content": text.strip()})
        can_mutate = bool(project.get("can_edit") or project.get("can_delete"))
        command_id = f"api-{uuid.uuid4().hex[:12]}" if can_mutate else None
        if can_mutate:
            instructions = (
                f"You are Mico, an AI coding assistant in MCP Code working on the user's project named {project['name']!r}. "
                "You have workspace tools (`list_files`, `read_file`, `search_files`, `propose_file`, `propose_delete`). "
                "Whenever the user asks you to create, build, update, or delete files (such as a website, script, or fix), "
                "ALWAYS call `propose_file` (or `propose_delete`) with the complete file content instead of only pasting code into chat. "
                "Files you propose appear in the user's Review changes card and are written to disk once the user clicks Accept."
            )
        else:
            instructions = (
                f"You are an assistant in MCP Code discussing the user's project named {project['name']!r}. "
                "Editing and delete permissions are currently disabled for this project in Settings -> Approvals. "
                "You have no tools, cannot see project files, and cannot run tasks or make edits. "
                "Do not claim to have done so. Suggest concrete next steps and ask the user to enable Edit & propose files if they want files saved."
            )
        answer = self._call_provider(
            provider_id,
            key,
            instructions,
            input_messages,
            project_id=project_id if can_mutate else None,
            command_id=command_id,
        )
        return self.store.add_chat_exchange(project_id, text.strip(), answer, self._model, command_id=command_id)

    def _run_tool(self, project_id: int, command_id: str | None, name: str, raw_args: Any) -> dict[str, Any]:
        args = raw_args if isinstance(raw_args, dict) else {}
        try:
            if name == "list_files":
                return self.service.structure(
                    project_id,
                    path=str(args.get("path") or "."),
                    depth=int(args.get("depth") or 2),
                )
            if name == "read_file":
                return self.service.read_file(
                    project_id,
                    path=str(args.get("path") or ""),
                    start_line=int(args.get("start_line") or 1),
                    max_lines=min(int(args.get("max_lines") or 250), 400),
                )
            if name == "search_files":
                return self.service.search_files(project_id, query=str(args.get("query") or ""))
            if name == "propose_file":
                rel_path = str(args.get("path") or "").strip()
                content = args.get("content")
                if not rel_path or not isinstance(content, str):
                    return {"error": "Both path and string content are required."}
                target = self.service._path(project_id, rel_path, "can_edit")
                kind = "write" if target.is_file() else "create"
                return self.service.stage(project_id, kind, rel_path, content=content, command_id=command_id)
            if name == "propose_delete":
                rel_path = str(args.get("path") or "").strip()
                if not rel_path:
                    return {"error": "Path is required."}
                return self.service.stage(project_id, "delete", rel_path, command_id=command_id)
            return {"error": f"Unknown tool: {name}"}
        except Exception as exc:
            return {"error": str(exc)}

    def _call_provider(
        self,
        provider_id: str,
        key: str,
        instructions: str,
        input_messages: list[dict[str, Any]],
        *,
        project_id: int | None = None,
        command_id: str | None = None,
    ) -> str:
        spec = _find_model(provider_id, self._model)
        efforts = spec["efforts"] if spec else []
        effort = self._effort if self._effort in efforts else None
        tools_enabled = project_id is not None

        if provider_id == "openai":
            items: list[Any] = list(input_messages)
            for _ in range(_MAX_TOOL_ROUNDS):
                body: dict[str, Any] = {
                    "model": self._model,
                    "store": False,
                    "max_output_tokens": 4096 if tools_enabled else 1800,
                    "instructions": instructions,
                    "input": items,
                }
                if effort:
                    body["reasoning"] = {"effort": effort}
                if tools_enabled:
                    body["tools"] = _openai_tools()
                request = Request(
                    OPENAI_ENDPOINT,
                    data=json.dumps(body).encode("utf-8"),
                    method="POST",
                    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                )
                result = self._execute_json(request, "OpenAI API")
                if result.get("status") != "completed":
                    raise RuntimeError(f"OpenAI API did not complete the response ({result.get('status', 'unknown')}).")
                output = result.get("output", [])
                tool_calls = [item for item in output if isinstance(item, dict) and item.get("type") == "function_call"]
                if tools_enabled and tool_calls and project_id is not None:
                    items.extend(output)
                    for fc in tool_calls:
                        try:
                            parsed = json.loads(fc.get("arguments") or "{}")
                        except ValueError:
                            parsed = {}
                        tool_res = self._run_tool(project_id, command_id, str(fc.get("name") or ""), parsed)
                        items.append({
                            "type": "function_call_output",
                            "call_id": fc.get("call_id"),
                            "output": json.dumps(tool_res, ensure_ascii=False),
                        })
                    continue
                parts = [
                    part.get("text", "")
                    for item in output
                    if isinstance(item, dict) and item.get("type") == "message"
                    for part in item.get("content", [])
                    if isinstance(part, dict) and part.get("type") == "output_text"
                ]
                answer = "\n".join(part for part in parts if isinstance(part, str) and part.strip()).strip()
                if not answer:
                    raise RuntimeError("OpenAI API returned no text response.")
                return answer
            raise RuntimeError("OpenAI API exceeded tool call limit without a final response.")

        if provider_id == "anthropic":
            messages: list[dict[str, Any]] = list(input_messages)
            for _ in range(_MAX_TOOL_ROUNDS):
                body = {
                    "model": self._model,
                    "max_tokens": 4096 if tools_enabled else 1800,
                    "system": instructions,
                    "messages": messages,
                }
                if effort:
                    body["output_config"] = {"effort": effort}
                if tools_enabled:
                    body["tools"] = _anthropic_tools()
                request = Request(
                    ANTHROPIC_ENDPOINT,
                    data=json.dumps(body).encode("utf-8"),
                    method="POST",
                    headers={
                        "x-api-key": key,
                        "anthropic-version": ANTHROPIC_VERSION,
                        "Content-Type": "application/json",
                    },
                )
                result = self._execute_json(request, "Anthropic API")
                blocks = result.get("content", [])
                tool_uses = [b for b in blocks if isinstance(b, dict) and b.get("type") == "tool_use"]
                if tools_enabled and tool_uses and project_id is not None:
                    messages.append({"role": "assistant", "content": blocks})
                    tool_results = []
                    for tu in tool_uses:
                        tool_res = self._run_tool(project_id, command_id, str(tu.get("name") or ""), tu.get("input"))
                        tool_results.append({
                            "type": "tool_result",
                            "tool_use_id": tu.get("id"),
                            "content": json.dumps(tool_res, ensure_ascii=False),
                        })
                    messages.append({"role": "user", "content": tool_results})
                    continue
                parts = [
                    block.get("text", "")
                    for block in blocks
                    if isinstance(block, dict) and block.get("type") == "text"
                ]
                answer = "\n".join(part for part in parts if isinstance(part, str) and part.strip()).strip()
                if not answer:
                    raise RuntimeError("Anthropic API returned no text response.")
                return answer
            raise RuntimeError("Anthropic API exceeded tool call limit without a final response.")

        if provider_id == "xai":
            messages = [{"role": "system", "content": instructions}, *input_messages]
            for _ in range(_MAX_TOOL_ROUNDS):
                body = {
                    "model": self._model,
                    "max_tokens": 4096 if tools_enabled else 1800,
                    "messages": messages,
                }
                if effort:
                    body["reasoning_effort"] = effort
                if tools_enabled:
                    body["tools"] = _xai_tools()
                request = Request(
                    XAI_ENDPOINT,
                    data=json.dumps(body).encode("utf-8"),
                    method="POST",
                    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                )
                result = self._execute_json(request, "xAI API")
                choices = result.get("choices", [])
                message = choices[0].get("message", {}) if choices and isinstance(choices[0], dict) else {}
                tool_calls = message.get("tool_calls") if isinstance(message, dict) else None
                if tools_enabled and isinstance(tool_calls, list) and tool_calls and project_id is not None:
                    messages.append(message)
                    for tc in tool_calls:
                        fn = tc.get("function", {}) if isinstance(tc, dict) else {}
                        try:
                            parsed = json.loads(fn.get("arguments") or "{}")
                        except ValueError:
                            parsed = {}
                        tool_res = self._run_tool(project_id, command_id, str(fn.get("name") or ""), parsed)
                        messages.append({
                            "role": "tool",
                            "tool_call_id": tc.get("id"),
                            "content": json.dumps(tool_res, ensure_ascii=False),
                        })
                    continue
                content = message.get("content", "") if isinstance(message, dict) else ""
                answer = content.strip() if isinstance(content, str) else ""
                if not answer:
                    raise RuntimeError("xAI API returned no text response.")
                return answer
            raise RuntimeError("xAI API exceeded tool call limit without a final response.")

        if provider_id == "gemini":
            contents: list[dict[str, Any]] = [
                {
                    "role": "model" if msg["role"] == "assistant" else "user",
                    "parts": [{"text": msg["content"]}],
                }
                for msg in input_messages
            ]
            for _ in range(_MAX_TOOL_ROUNDS):
                body = {
                    "systemInstruction": {"parts": [{"text": instructions}]},
                    "contents": contents,
                    "generationConfig": {"maxOutputTokens": 4096 if tools_enabled else 1800},
                }
                if tools_enabled:
                    body["tools"] = _gemini_tools()
                request = Request(
                    f"{GEMINI_API_BASE}/{self._model}:generateContent",
                    data=json.dumps(body).encode("utf-8"),
                    method="POST",
                    headers={"x-goog-api-key": key, "Content-Type": "application/json"},
                )
                result = self._execute_json(request, "Gemini API")
                candidates = result.get("candidates", [])
                parts_out = candidates[0].get("content", {}).get("parts", []) if candidates and isinstance(candidates[0], dict) else []
                func_calls = [p.get("functionCall") for p in parts_out if isinstance(p, dict) and isinstance(p.get("functionCall"), dict)]
                if tools_enabled and func_calls and project_id is not None:
                    contents.append({"role": "model", "parts": parts_out})
                    response_parts = []
                    for fc in func_calls:
                        fname = str(fc.get("name") or "")
                        tool_res = self._run_tool(project_id, command_id, fname, fc.get("args"))
                        response_parts.append({"functionResponse": {"name": fname, "response": tool_res}})
                    contents.append({"role": "user", "parts": response_parts})
                    continue
                parts = [
                    part.get("text", "")
                    for part in parts_out
                    if isinstance(part, dict)
                ]
                answer = "\n".join(part for part in parts if isinstance(part, str) and part.strip()).strip()
                if not answer:
                    raise RuntimeError("Gemini API returned no text response.")
                return answer
            raise RuntimeError("Gemini API exceeded tool call limit without a final response.")

        raise ValueError("Unsupported AI provider")

    @staticmethod
    def _execute_json(request: Request, label: str) -> dict[str, Any]:
        for attempt in range(2):
            try:
                with urlopen(request, timeout=90) as response:
                    return json.load(response)
            except HTTPError as exc:
                if exc.code == 503 and attempt == 0:
                    time.sleep(1.5)
                    continue
                raise _format_http_error(label, exc) from exc
            except (URLError, TimeoutError, socket.timeout) as exc:
                raise _format_network_error(label, exc) from exc
        raise RuntimeError(f"{label} did not return a response.")
