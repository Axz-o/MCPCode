"""Text-only AI chat across OpenAI, Anthropic, and xAI. No tools, file reads, or project mutations are delegated."""
from __future__ import annotations

import json
import os
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from .secrets import SecretStore
from .store import Store

MODEL = "gpt-5.4-mini"
OPENAI_ENDPOINT = "https://api.openai.com/v1/responses"
ANTHROPIC_ENDPOINT = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"
XAI_ENDPOINT = "https://api.x.ai/v1/chat/completions"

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
}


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
    return cleaned


class ChatRuntime:
    def __init__(self, store: Store):
        self.store = store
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
            spec = _find_model(pid, mid)
            if spec:
                self._provider_id = pid
                self._model = mid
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
        else:
            raise ValueError("Unsupported AI provider")

        try:
            with urlopen(check, timeout=15) as response:
                if response.status != 200:
                    raise RuntimeError(f"{label} could not verify the key")
        except HTTPError as exc:
            raise RuntimeError(f"{label} returned HTTP {exc.code}. Check the key and model access.") from exc
        except (URLError, TimeoutError) as exc:
            raise RuntimeError(f"Could not reach {label} to verify the key.") from exc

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
        instructions = (
            f"You are an assistant in MCP Code discussing the user's project named {project['name']!r}. "
            "You have no tools, cannot see project files, and cannot run tasks or make edits. "
            "Do not claim to have done so. Suggest concrete next steps and ask for relevant code when needed."
        )
        answer = self._call_provider(provider_id, key, instructions, input_messages)
        return self.store.add_chat_exchange(project_id, text.strip(), answer, self._model)

    def _call_provider(
        self,
        provider_id: str,
        key: str,
        instructions: str,
        input_messages: list[dict[str, str]],
    ) -> str:
        spec = _find_model(provider_id, self._model)
        efforts = spec["efforts"] if spec else []
        effort = self._effort if self._effort in efforts else None

        if provider_id == "openai":
            body: dict[str, Any] = {
                "model": self._model,
                "store": False,
                "max_output_tokens": 1800,
                "instructions": instructions,
                "input": input_messages,
            }
            if effort:
                body["reasoning"] = {"effort": effort}
            request = Request(
                OPENAI_ENDPOINT,
                data=json.dumps(body).encode("utf-8"),
                method="POST",
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            )
            result = self._execute_json(request, "OpenAI API")
            if result.get("status") != "completed":
                raise RuntimeError(f"OpenAI API did not complete the response ({result.get('status', 'unknown')}).")
            parts = [
                part.get("text", "")
                for item in result.get("output", [])
                if item.get("type") == "message"
                for part in item.get("content", [])
                if part.get("type") == "output_text"
            ]
            answer = "\n".join(part for part in parts if isinstance(part, str) and part.strip()).strip()
            if not answer:
                raise RuntimeError("OpenAI API returned no text response.")
            return answer

        if provider_id == "anthropic":
            body = {
                "model": self._model,
                "max_tokens": 1800,
                "system": instructions,
                "messages": input_messages,
            }
            if effort:
                body["output_config"] = {"effort": effort}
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
            parts = [
                block.get("text", "")
                for block in result.get("content", [])
                if isinstance(block, dict) and block.get("type") == "text"
            ]
            answer = "\n".join(part for part in parts if isinstance(part, str) and part.strip()).strip()
            if not answer:
                raise RuntimeError("Anthropic API returned no text response.")
            return answer

        if provider_id == "xai":
            messages = [{"role": "system", "content": instructions}, *input_messages]
            body = {
                "model": self._model,
                "max_tokens": 1800,
                "messages": messages,
            }
            if effort:
                body["reasoning_effort"] = effort
            request = Request(
                XAI_ENDPOINT,
                data=json.dumps(body).encode("utf-8"),
                method="POST",
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            )
            result = self._execute_json(request, "xAI API")
            choices = result.get("choices", [])
            content = choices[0].get("message", {}).get("content", "") if choices else ""
            answer = content.strip() if isinstance(content, str) else ""
            if not answer:
                raise RuntimeError("xAI API returned no text response.")
            return answer

        raise ValueError("Unsupported AI provider")

    @staticmethod
    def _execute_json(request: Request, label: str) -> dict[str, Any]:
        try:
            with urlopen(request, timeout=90) as response:
                return json.load(response)
        except HTTPError as exc:
            raise RuntimeError(f"{label} returned HTTP {exc.code}. Check your key, model access and account limits.") from exc
        except (URLError, TimeoutError) as exc:
            raise RuntimeError(f"Could not reach {label}. Check the network connection.") from exc
