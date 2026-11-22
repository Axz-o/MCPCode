import io
import json
from urllib.error import HTTPError

import pytest

from mcp_code.chat import ChatRuntime, MODEL
from mcp_code.store import Store


class FakeResponse(io.BytesIO):
    status = 200


def test_chat_sends_real_request_without_tools_and_saves_project_history(tmp_path, monkeypatch):
    store = Store(tmp_path / "state.db")
    first = store.add_project("First", str(tmp_path / "first"))
    second = store.add_project("Second", str(tmp_path / "second"))
    calls = []

    def fake_urlopen(request, timeout):
        calls.append(request)
        if request.get_method() == "GET":
            return FakeResponse(b"{}")
        body = json.loads(request.data)
        assert request.full_url == "https://api.openai.com/v1/responses"
        assert body["model"] == MODEL
        assert body["store"] is False
        assert "tools" not in body
        assert body["input"] == [{"role": "user", "content": "How should I start?"}]
        return FakeResponse(json.dumps({"status": "completed", "output": [
            {"type": "message", "content": [{"type": "output_text", "text": "Start with a small test."}]}
        ]}).encode())

    monkeypatch.setattr("mcp_code.chat.urlopen", fake_urlopen)
    runtime = ChatRuntime(store)
    assert runtime.set_key("sk-test-key")["configured"]
    exchange = runtime.send(first, "How should I start?")
    assert [item["role"] for item in exchange] == ["user", "assistant"]
    assert exchange[1]["content"] == "Start with a small test."
    assert runtime.history(second) == []
    assert len(runtime.history(first)) == 2
    assert len(calls) == 2


def test_chat_failure_does_not_create_fake_messages(tmp_path, monkeypatch):
    store = Store(tmp_path / "state.db")
    project = store.add_project("First", str(tmp_path / "first"))
    runtime = ChatRuntime(store)
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-key")

    def fail(request, timeout):
        raise HTTPError(request.full_url, 401, "Unauthorized", {}, None)

    monkeypatch.setattr("mcp_code.chat.urlopen", fail)
    with pytest.raises(RuntimeError, match="HTTP 401"):
        runtime.send(project, "Hello")
    assert runtime.history(project) == []
    with pytest.raises(ValueError, match="6000"):
        runtime.send(project, "x" * 6001)


def test_project_name_is_editable_without_changing_folder_or_permissions(tmp_path):
    store = Store(tmp_path / "state.db")
    project = store.add_project("Old", str(tmp_path / "folder"))
    store.permissions(project, can_edit=True)
    updated = store.rename_project(project, "  New name  ")
    assert updated["name"] == "New name"
    assert updated["root"] == str(tmp_path / "folder")
    assert updated["can_edit"] == 1
    with pytest.raises(ValueError):
        store.rename_project(project, "  ")


def test_chat_providers_selection_effort_and_secret_redaction(tmp_path, monkeypatch):
    store = Store(tmp_path / "state.db")
    project = store.add_project("Repo", str(tmp_path / "repo"))
    requests = []

    def fake_urlopen(request, timeout):
        requests.append((request.full_url, request.get_method(), dict(request.header_items()), json.loads(request.data) if request.data else None))
        if request.get_method() == "GET":
            return FakeResponse(b"{}")
        if "anthropic.com" in request.full_url:
            return FakeResponse(json.dumps({"content": [{"type": "text", "text": "Anthropic reply"}]}).encode())
        if "api.x.ai" in request.full_url:
            return FakeResponse(json.dumps({"choices": [{"message": {"content": "xAI reply"}}]}).encode())
        if "generativelanguage.googleapis.com" in request.full_url:
            return FakeResponse(json.dumps({
                "candidates": [{"content": {"parts": [{"text": "Gemini reply"}]}}]
            }).encode())
        return FakeResponse(json.dumps({"status": "completed", "output": [
            {"type": "message", "content": [{"type": "output_text", "text": "OpenAI reply"}]}
        ]}).encode())

    monkeypatch.setattr("mcp_code.chat.urlopen", fake_urlopen)
    runtime = ChatRuntime(store)

    # Anthropic with effort=high
    st_ant = runtime.set_key("sk-ant-secret-123", provider="anthropic")
    assert "sk-ant-secret-123" not in json.dumps(st_ant)
    runtime.set_selection("anthropic", "claude-sonnet-4-6", "high")
    ex_ant = runtime.send(project, "Hello Claude")
    assert ex_ant[1]["content"] == "Anthropic reply"
    url, method, _, body = requests[-1]
    assert url == "https://api.anthropic.com/v1/messages"
    assert body["model"] == "claude-sonnet-4-6"
    assert body["output_config"] == {"effort": "high"}

    # xAI with effort=xhigh
    st_xai = runtime.set_key("xai-secret-456", provider="xai")
    assert "xai-secret-456" not in json.dumps(st_xai)
    runtime.set_selection("xai", "grok-4.7", "xhigh")
    ex_xai = runtime.send(project, "Hello Grok")
    assert ex_xai[1]["content"] == "xAI reply"
    url, method, _, body = requests[-1]
    assert url == "https://api.x.ai/v1/chat/completions"
    assert body["model"] == "grok-4.7"
    assert body["reasoning_effort"] == "xhigh"

    # Google (Gemini) default model & explicit selection + persistence
    st_gem = runtime.set_key("AIza-secret-999", provider="gemini")
    assert "AIza-secret-999" not in json.dumps(st_gem)
    runtime.set_selection("gemini", "gemini-3.5-flash-lite", None)
    ex_gem = runtime.send(project, "Hello Gemini")
    assert ex_gem[1]["content"] == "Gemini reply"
    url, method, headers, body = requests[-1]
    assert url == "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
    assert headers.get("X-goog-api-key") == "AIza-secret-999"
    assert body["contents"][-1] == {"role": "user", "parts": [{"text": "Hello Gemini"}]}

    # Persistence of manually selected Gemini model across restart
    runtime.set_selection("gemini", "gemini-4-hydrogen", None)
    reloaded_gem = ChatRuntime(store)
    assert reloaded_gem.status()["provider_id"] == "gemini"
    assert reloaded_gem.status()["model"] == "gemini-4-hydrogen"

    # Model without effort support omits effort parameter
    runtime.set_selection("openai", "gpt-4.1-mini", None)
    runtime.set_key("sk-openai-789", provider="openai")
    runtime.send(project, "Hello GPT")
    _, _, _, body = requests[-1]
    assert body["model"] == "gpt-4.1-mini"
    assert "reasoning" not in body

    # Persistence across new ChatRuntime instance via DPAPI SecretStore
    reloaded = ChatRuntime(store)
    status = reloaded.status()
    assert status["provider_id"] == "openai"
    assert status["model"] == "gpt-4.1-mini"
    assert all(p["configured"] for p in status["providers"])
    assert "sk-openai-789" not in json.dumps(status)
    assert "sk-ant-secret-123" not in json.dumps(status)
    assert "xai-secret-456" not in json.dumps(status)
    assert "AIza-secret-999" not in json.dumps(status)

    # Remove key
    after_clear = reloaded.clear_key("xai")
    xai_info = next(p for p in after_clear["providers"] if p["id"] == "xai")
    assert xai_info["configured"] is False


def test_chat_distinct_errors_for_503_429_and_timeout(tmp_path, monkeypatch):
    store = Store(tmp_path / "state.db")
    project = store.add_project("Repo", str(tmp_path / "repo"))
    runtime = ChatRuntime(store)
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-test-key-12345")
    runtime.set_selection("gemini", "gemini-3.5-flash-lite", None)
    monkeypatch.setattr("mcp_code.chat.time.sleep", lambda _secs: None)

    # 503 retries once, then recovers on 200
    attempts = {"count": 0}

    def retry_then_ok(request, timeout):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise HTTPError(request.full_url, 503, "Service Unavailable", {}, io.BytesIO(b'{"error":{"message":"high demand"}}'))
        return FakeResponse(json.dumps({"candidates": [{"content": {"parts": [{"text": "OK"}]}}]}).encode())

    monkeypatch.setattr("mcp_code.chat.urlopen", retry_then_ok)
    res = runtime.send(project, "Odpowiedz tylko: OK")
    assert attempts["count"] == 2
    assert res[1]["content"] == "OK"

    # Persistent 503 raises distinct 503 message
    def always_503(request, timeout):
        raise HTTPError(request.full_url, 503, "Service Unavailable", {}, io.BytesIO(b'{"error":{"message":"overloaded"}}'))

    monkeypatch.setattr("mcp_code.chat.urlopen", always_503)
    with pytest.raises(RuntimeError, match="HTTP 503.*overloaded"):
        runtime.send(project, "Test 503")

    # 429 raises distinct rate-limit message
    def rate_limited(request, timeout):
        raise HTTPError(request.full_url, 429, "Too Many Requests", {}, io.BytesIO(b'{"error":{"message":"quota exceeded"}}'))

    monkeypatch.setattr("mcp_code.chat.urlopen", rate_limited)
    with pytest.raises(RuntimeError, match="HTTP 429.*rate limit or quota exceeded"):
        runtime.send(project, "Test 429")

    # Timeout raises distinct timeout message
    def timed_out(request, timeout):
        raise TimeoutError("timed out")

    monkeypatch.setattr("mcp_code.chat.urlopen", timed_out)
    with pytest.raises(RuntimeError, match="timed out"):
        runtime.send(project, "Test timeout")


def test_chat_api_mode_proposes_files_with_command_id(tmp_path, monkeypatch):
    folder = tmp_path / "site"
    folder.mkdir()
    store = Store(tmp_path / "state.db")
    project = store.add_project("Site", str(folder))
    store.permissions(project, can_read=True, can_edit=True)
    runtime = ChatRuntime(store)
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-test-key-12345")
    runtime.set_selection("gemini", "gemini-3.5-flash-lite", None)

    turn = {"n": 0}

    def fake_urlopen(request, timeout):
        turn["n"] += 1
        body = json.loads(request.data)
        assert "tools" in body
        if turn["n"] == 1:
            return FakeResponse(json.dumps({
                "candidates": [{
                    "content": {
                        "parts": [{
                            "functionCall": {
                                "name": "propose_file",
                                "args": {"path": "index.html", "content": "<h1>Hello</h1>"},
                            }
                        }]
                    }
                }]
            }).encode())
        # Second call carries functionResponse with ok/staged id
        func_resp = body["contents"][-1]["parts"][0]["functionResponse"]["response"]
        assert func_resp["status"] == "pending_local_approval"
        return FakeResponse(json.dumps({
            "candidates": [{"content": {"parts": [{"text": "Staged index.html for approval."}]}}]
        }).encode())

    monkeypatch.setattr("mcp_code.chat.urlopen", fake_urlopen)
    exchange = runtime.send(project, "Create a simple website")
    assert exchange[0]["command_id"] and exchange[0]["command_id"].startswith("api-")
    assert exchange[1]["command_id"] == exchange[0]["command_id"]
    pending = store.changes(status="pending")
    assert len(pending) == 1
    assert pending[0]["path"] == "index.html"
    assert pending[0]["command_id"] == exchange[0]["command_id"]
    runtime.service.approve(pending[0]["id"])
    assert (folder / "index.html").read_text(encoding="utf-8") == "<h1>Hello</h1>"
