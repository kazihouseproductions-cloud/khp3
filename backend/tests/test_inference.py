"""Provider boundaries with synthetic inputs. Never make a network request."""

import importlib.util
import json
from pathlib import Path

import pytest


def relay():
    path = Path(__file__).resolve().parents[2] / "deploy" / "khp3" / "inference.py"
    spec = importlib.util.spec_from_file_location("private_relay", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_explicit_provider_payload(monkeypatch):
    m = relay()
    calls = []
    monkeypatch.setattr(m, "credential", lambda: "example")

    def fake(conn, path, body, headers):
        calls.append((conn.host, path, body, headers))
        return {
            "status": "completed",
            "output": [
                {
                    "type": "message",
                    "role": "assistant",
                    "content": [{"type": "output_text", "text": "Example title"}],
                }
            ],
        }

    monkeypatch.setattr(m, "post", fake)
    assert m.external("Fictional title") == "Example title"
    assert len(calls) == 1
    host, path, body, headers = calls[0]
    assert (host, path) == ("api.openai.com", "/v1/responses")
    assert body == {
        "model": "gpt-4.1-mini",
        "instructions": m.INSTRUCTIONS,
        "input": "Fictional title",
        "max_output_tokens": 256,
        "store": False,
        "tools": [],
    }
    assert "example" not in json.dumps(body)
    assert headers == {"Authorization": "Bearer example"}


@pytest.mark.parametrize("status", [302, 401, 429, 503])
def test_provider_errors_are_private(status):
    m = relay()

    class Connection:
        closed = False

        def request(self, *args):
            pass

        def getresponse(self):
            return self

        def read(self, *args):
            raise AssertionError("Provider error body accessed")

        def close(self):
            self.closed = True

    conn = Connection()
    conn.status = status
    with pytest.raises(ValueError, match="Provider unavailable"):
        m.post(conn, "/v1/responses", {}, {})
    assert conn.closed


def test_offline_does_not_read_key(monkeypatch):
    m = relay()

    def fake(conn, path, body, headers):
        assert (conn.host, conn.port) == ("127.0.0.1", 8910)
        assert path == "/v1/chat/completions" and not headers
        assert body["messages"][-1] == {"role": "user", "content": "A test"}
        assert not body["chat_template_kwargs"]["enable_thinking"]
        return {"choices": [{"finish_reason": "stop", "message": {"content": "Test title"}}]}

    monkeypatch.setattr(m, "post", fake)
    monkeypatch.setattr(m, "credential", lambda: pytest.fail("Unexpected key access"))
    assert m.local("A test") == "Test title"
