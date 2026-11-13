"""Text-only OpenAI chat. No tools, file reads, or project mutations are delegated to the model."""
from __future__ import annotations

import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from .store import Store

MODEL = "gpt-5.4-mini"
ENDPOINT = "https://api.openai.com/v1/responses"


class ChatRuntime:
    def __init__(self, store: Store):
        self.store = store
        self._session_key: str | None = None

    def status(self):
        return {"provider": "OpenAI API", "model": MODEL,
                "configured": bool(self._session_key or os.environ.get("OPENAI_API_KEY", "").strip())}

    def set_key(self, key: str):
        if not isinstance(key, str) or not key.startswith("sk-") or len(key) > 300 or any(char.isspace() for char in key):
            raise ValueError("Enter a valid OpenAI API key")
        check = Request(f"https://api.openai.com/v1/models/{MODEL}", headers={"Authorization": f"Bearer {key}"})
        try:
            with urlopen(check, timeout=15) as response:
                if response.status != 200:
                    raise RuntimeError("OpenAI API could not verify the model")
        except HTTPError as exc:
            raise RuntimeError(f"OpenAI API returned HTTP {exc.code}. Check the key and model access.") from exc
        except (URLError, TimeoutError) as exc:
            raise RuntimeError("Could not reach OpenAI API to verify the key.") from exc
        self._session_key = key
        return self.status()

    def clear_key(self):
        self._session_key = None
        return self.status()

    def history(self, project_id: int):
        return self.store.chat_messages(project_id)

    def send(self, project_id: int, text: str):
        project = self.store.project(project_id)
        if not isinstance(text, str) or not text.strip() or len(text) > 6000:
            raise ValueError("Message must contain 1–6000 characters")
        key = self._session_key or os.environ.get("OPENAI_API_KEY", "").strip()
        if not key:
            raise ValueError("OpenAI API is not connected. Add an API key in Settings.")
        history = self.store.chat_messages(project_id, 20)
        input_messages = [{"role": row["role"], "content": row["content"]} for row in history]
        input_messages.append({"role": "user", "content": text.strip()})
        payload = json.dumps({
            "model": MODEL, "store": False, "max_output_tokens": 1800,
            "instructions": f"You are an assistant in MCP Code discussing the user's project named {project['name']!r}. You have no tools, cannot see project files, and cannot run tasks or make edits. Do not claim to have done so. Suggest concrete next steps and ask for relevant code when needed.",
            "input": input_messages,
        }).encode("utf-8")
        request = Request(ENDPOINT, data=payload, method="POST", headers={
            "Authorization": f"Bearer {key}", "Content-Type": "application/json",
        })
        try:
            with urlopen(request, timeout=90) as response:
                result = json.load(response)
        except HTTPError as exc:
            raise RuntimeError(f"OpenAI API returned HTTP {exc.code}. Check your key, model access and account limits.") from exc
        except (URLError, TimeoutError) as exc:
            raise RuntimeError("Could not reach OpenAI API. Check the network connection.") from exc
        if result.get("status") != "completed":
            raise RuntimeError(f"OpenAI API did not complete the response ({result.get('status', 'unknown')}).")
        parts = [part.get("text", "") for item in result.get("output", []) if item.get("type") == "message"
                 for part in item.get("content", []) if part.get("type") == "output_text"]
        answer = "\n".join(part for part in parts if isinstance(part, str) and part.strip()).strip()
        if not answer:
            raise RuntimeError("OpenAI API returned no text response.")
        return self.store.add_chat_exchange(project_id, text.strip(), answer, MODEL)
