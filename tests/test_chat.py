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
