import json
from unittest.mock import Mock, patch

import admin_handler


def _event(
    path,
    *,
    query=None,
    claims=None,
    resource=None,
    path_params=None,
    method="GET",
):
    request_context = {}
    if claims is not None:
        request_context = {"authorizer": {"claims": claims}}
    return {
        "httpMethod": method,
        "path": path,
        "resource": resource or path,
        "queryStringParameters": query or {},
        "pathParameters": path_params or {},
        "headers": {},
        "requestContext": request_context,
    }


def _body(resp):
    return json.loads(resp["body"])


def test_admin_requires_authorizer_claims(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL_ALLOWLIST", "admin@example.com")
    resp = admin_handler.handler(_event("/admin/overview", claims=None), None)
    assert resp["statusCode"] == 401


def test_admin_allowlist_rejects_unknown_email(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL_ALLOWLIST", "admin@example.com")
    resp = admin_handler.handler(
        _event("/admin/overview", claims={"email": "other@example.com", "sub": "u1"}),
        None,
    )
    assert resp["statusCode"] == 403


def test_admin_overview_happy_path(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL_ALLOWLIST", "admin@example.com")

    sample_job = {
        "id": "j1",
        "session_id": "s1",
        "owner_user_id": "u1",
        "status": "COMPLETED",
        "created_at": "2026-03-02T10:00:00+00:00",
        "updated_at": "2026-03-02T10:00:04+00:00",
        "result": json.dumps({
            "block": {
                "content": "hello",
                "metadata": {
                    "model": "gpt-5.2",
                    "response_kind": "answer",
                    "generation_usage": {"total_tokens": 123},
                    "generation_llm_calls": 1,
                    "tool_results": [{"tool_name": "search_wiki_images"}],
                },
            }
        }),
    }

    with patch("admin_handler._get_job_items", return_value=[sample_job]), patch(
        "admin_handler._filter_trace_logs", return_value=[]
    ), patch("admin_handler._metric_sum", return_value=0.0):
        resp = admin_handler.handler(
            _event("/admin/overview", claims={"email": "admin@example.com", "sub": "u-admin"}),
            None,
        )

    assert resp["statusCode"] == 200
    payload = _body(resp)
    assert payload["jobs"]["completed"] == 1
    assert payload["jobs"]["failed"] == 0


def test_admin_jobs_endpoint_contract(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL_ALLOWLIST", "admin@example.com")

    with patch("admin_handler._get_job_items", return_value=[
        {
            "id": "j1",
            "session_id": "s1",
            "owner_user_id": "u1",
            "status": "FAILED",
            "created_at": "2026-03-02T10:00:00+00:00",
            "updated_at": "2026-03-02T10:00:08+00:00",
            "error": "boom",
            "result": json.dumps({"block": {"content": "x", "metadata": {"model": "gpt-5.2"}}}),
        }
    ]):
        resp = admin_handler.handler(
            _event("/admin/jobs", query={"status": "FAILED"}, claims={"email": "admin@example.com", "sub": "u-admin"}),
            None,
        )

    assert resp["statusCode"] == 200
    payload = _body(resp)
    assert isinstance(payload.get("items"), list)
    assert payload["items"][0]["status"] == "FAILED"


def test_recent_chats_uses_snippets_not_full_transcript(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL_ALLOWLIST", "admin@example.com")

    long_text = "A" * 1000

    jobs = [
        {
            "id": "j1",
            "session_id": "s1",
            "owner_user_id": "u1",
            "status": "COMPLETED",
            "created_at": "2026-03-02T10:00:00+00:00",
            "updated_at": "2026-03-02T10:00:04+00:00",
            "result": json.dumps(
                {
                    "block": {
                        "content": "answer content",
                        "metadata": {
                            "model": "gpt-5.2",
                            "generation_usage": {"total_tokens": 42},
                            "generation_llm_calls": 1,
                            "tool_results": [{"tool_name": "search_brave_images"}],
                        },
                    }
                }
            ),
        }
    ]

    event_item = {"messages_json": json.dumps([{"role": "user", "content": long_text}, {"role": "assistant", "content": "ok"}])}

    with patch("admin_handler._get_job_items", return_value=jobs), patch(
        "admin_handler._get_session_item_for_job", return_value=event_item
    ):
        resp = admin_handler.handler(
            _event("/admin/chats/recent", claims={"email": "admin@example.com", "sub": "u-admin"}),
            None,
        )

    assert resp["statusCode"] == 200
    payload = _body(resp)
    snippet = payload["items"][0]["message_metadata"]["snippets"][0]["snippet"]
    assert len(snippet) <= 223
    assert snippet != long_text


def test_chat_detail_route_returns_404_when_job_missing(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL_ALLOWLIST", "admin@example.com")

    mock_table = Mock()
    mock_table.get_item.return_value = {}

    with patch("admin_handler._get_table", return_value=mock_table):
        resp = admin_handler.handler(
            _event(
                "/admin/chats/does-not-exist",
                resource="/admin/chats/{job_id}",
                path_params={"job_id": "does-not-exist"},
                claims={"email": "admin@example.com", "sub": "u-admin"},
            ),
            None,
        )

    assert resp["statusCode"] == 404
