import json
from decimal import Decimal
from unittest.mock import MagicMock, patch

from lambda_handler import handler, _hash_share_token


def _event(method: str, path: str, *, headers=None, body=None, resource=None, path_params=None, query=None):
    return {
        "httpMethod": method,
        "path": path,
        "resource": resource or path,
        "pathParameters": path_params or {},
        "queryStringParameters": query or {},
        "headers": headers or {},
        "body": body,
    }


def _sample_session():
    session = MagicMock()
    session.id = "session-1"
    session.user_id = "user-1"
    session.is_hidden = False
    session.to_dict.return_value = {
        "id": "session-1",
        "title": "Understanding Entropy",
        "created_at": "2026-03-02T00:00:00Z",
        "updated_at": "2026-03-02T00:10:00Z",
        "user_profile": {"name": "Private"},
        "messages": [
            {"role": "system", "content": "internal system prompt"},
            {"role": "user", "content": "Teach me entropy"},
            {"role": "assistant", "content": "Entropy is..."},
        ],
        "blocks": [
            {
                "id": "b1",
                "content": "# Entropy\nEntropy is a measure of disorder.",
                "block_type": "text",
                "created_at": "2026-03-02T00:00:10Z",
                "metadata": {
                    "user_message": "What is entropy?",
                    "thinking": "internal thoughts",
                    "tool_results": [{"tool_name": "do-not-expose"}],
                },
                "subblocks": [],
            }
        ],
    }
    return session


def test_create_session_share_stores_hashed_token_and_returns_url(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = _event(
        "POST",
        "/session/shares",
        headers={"Authorization": "Bearer good", "Origin": "https://fpai.reunifylabs.com"},
        body=json.dumps({"session_id": "session-1"}),
    )

    mock_table = MagicMock()
    with patch("lambda_handler._verify_firebase_token", return_value={"uid": "user-1", "email": "u@example.com"}), patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.get_session_shares_table", return_value=mock_table), patch(
        "lambda_handler.regenerate_video_urls_in_blocks", side_effect=lambda blocks: blocks
    ):
        mock_store.get.return_value = _sample_session()

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["share_url"].startswith("https://fpai.reunifylabs.com/shared?token=")

    saved_item = mock_table.put_item.call_args.kwargs["Item"]
    assert saved_item["share_id"] == saved_item["token_hash"]
    assert len(saved_item["share_id"]) == 64
    assert "token" not in saved_item

    full_payload = saved_item["full_payload"]
    assert "user_profile" not in full_payload["session"]
    assert all(msg["role"] in {"user", "assistant"} for msg in full_payload["session"]["messages"])


def test_create_session_share_prefers_canonical_share_base_url(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = _event(
        "POST",
        "/session/shares",
        headers={"Authorization": "Bearer good", "Origin": "https://untrusted.example"},
        body=json.dumps({"session_id": "session-1"}),
    )

    mock_table = MagicMock()
    with patch("lambda_handler._verify_firebase_token", return_value={"uid": "user-1", "email": "u@example.com"}), patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.get_session_shares_table", return_value=mock_table), patch(
        "lambda_handler.regenerate_video_urls_in_blocks", side_effect=lambda blocks: blocks
    ), patch("lambda_handler.SHARE_PUBLIC_BASE_URL", "https://share.fpai.reunifylabs.com"):
        mock_store.get.return_value = _sample_session()

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["share_url"].startswith("https://share.fpai.reunifylabs.com/shared?token=")


def test_get_session_share_unauthenticated_returns_preview(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    token = "preview-token"
    token_hash = _hash_share_token(token)

    mock_table = MagicMock()
    mock_table.get_item.return_value = {
        "Item": {
            "share_id": token_hash,
            "token_hash": token_hash,
            "session_id": "session-1",
            "owner_user_id": "user-1",
            "created_at": "2026-03-02T00:00:00Z",
            "revoked": False,
            "preview_payload": {"title": "Understanding Entropy", "top_blocks": []},
            "full_payload": {"session": {"title": "FULL"}},
        }
    }

    with patch("lambda_handler.get_session_shares_table", return_value=mock_table):
        response = handler(
            _event(
                "GET",
                f"/session/shares/{token}",
                resource="/session/shares/{token}",
                path_params={"token": token},
            ),
            None,
        )

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["access_level"] == "preview"
    assert body["payload"]["title"] == "Understanding Entropy"


def test_get_session_share_unauth_proxy_route_serializes_decimal(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    token = "proxy-preview-token"
    token_hash = _hash_share_token(token)

    mock_table = MagicMock()
    mock_table.get_item.return_value = {
        "Item": {
            "share_id": token_hash,
            "token_hash": token_hash,
            "session_id": "session-1",
            "owner_user_id": "user-1",
            "created_at": "2026-03-02T00:00:00Z",
            "revoked": False,
            "preview_payload": {
                "title": "Entropy",
                "block_count": Decimal("3"),
                "top_blocks": [],
            },
            "full_payload": {"session": {"title": "FULL"}},
        }
    }

    with patch("lambda_handler.get_session_shares_table", return_value=mock_table):
        response = handler(
            _event(
                "GET",
                f"/session/shares/{token}",
                resource="/{proxy+}",
                path_params={"proxy": f"session/shares/{token}"},
            ),
            None,
        )

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["access_level"] == "preview"
    assert body["payload"]["block_count"] == 3


def test_get_session_share_unauth_proxy_plus_path_param(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    token = "proxy-plus-preview-token"
    token_hash = _hash_share_token(token)

    mock_table = MagicMock()
    mock_table.get_item.return_value = {
        "Item": {
            "share_id": token_hash,
            "token_hash": token_hash,
            "session_id": "session-1",
            "owner_user_id": "user-1",
            "created_at": "2026-03-02T00:00:00Z",
            "revoked": False,
            "preview_payload": {"title": "Entropy", "top_blocks": []},
            "full_payload": {"session": {"title": "FULL"}},
        }
    }

    with patch("lambda_handler.get_session_shares_table", return_value=mock_table):
        response = handler(
            _event(
                "GET",
                f"/session/shares/{token}",
                resource="/{proxy+}",
                path_params={"proxy+": f"session/shares/{token}"},
            ),
            None,
        )

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["access_level"] == "preview"
    assert body["payload"]["title"] == "Entropy"


def test_get_session_share_unauth_collection_route_accepts_query_token(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    token = "query-token"
    token_hash = _hash_share_token(token)

    mock_table = MagicMock()
    mock_table.get_item.return_value = {
        "Item": {
            "share_id": token_hash,
            "token_hash": token_hash,
            "session_id": "session-1",
            "owner_user_id": "user-1",
            "created_at": "2026-03-02T00:00:00Z",
            "revoked": False,
            "preview_payload": {"title": "Entropy via query", "top_blocks": []},
            "full_payload": {"session": {"title": "FULL"}},
        }
    }

    with patch("lambda_handler.get_session_shares_table", return_value=mock_table):
        response = handler(
            _event(
                "GET",
                "/session/shares",
                resource="/session/shares",
                query={"token": token},
            ),
            None,
        )

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["access_level"] == "preview"
    assert body["payload"]["title"] == "Entropy via query"


def test_get_session_share_authenticated_returns_full(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    token = "full-token"
    token_hash = _hash_share_token(token)

    mock_table = MagicMock()
    mock_table.get_item.return_value = {
        "Item": {
            "share_id": token_hash,
            "token_hash": token_hash,
            "session_id": "session-1",
            "owner_user_id": "user-1",
            "created_at": "2026-03-02T00:00:00Z",
            "revoked": False,
            "preview_payload": {"title": "PREVIEW"},
            "full_payload": {"session": {"title": "FULL"}},
        }
    }

    with patch("lambda_handler.get_session_shares_table", return_value=mock_table), patch(
        "lambda_handler._verify_firebase_token", return_value={"uid": "viewer-1", "email": "v@example.com"}
    ):
        response = handler(
            _event(
                "GET",
                f"/session/shares/{token}",
                resource="/session/shares/{token}",
                path_params={"token": token},
                headers={"Authorization": "Bearer good"},
            ),
            None,
        )

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["access_level"] == "full"
    assert body["payload"]["session"]["title"] == "FULL"


def test_get_session_share_revoked_returns_410(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    token = "revoked-token"
    token_hash = _hash_share_token(token)

    mock_table = MagicMock()
    mock_table.get_item.return_value = {
        "Item": {
            "share_id": token_hash,
            "token_hash": token_hash,
            "session_id": "session-1",
            "owner_user_id": "user-1",
            "created_at": "2026-03-02T00:00:00Z",
            "revoked": True,
            "preview_payload": {},
            "full_payload": {},
        }
    }

    with patch("lambda_handler.get_session_shares_table", return_value=mock_table):
        response = handler(
            _event(
                "GET",
                f"/session/shares/{token}",
                resource="/session/shares/{token}",
                path_params={"token": token},
            ),
            None,
        )

    assert response["statusCode"] == 410


def test_delete_session_share_rejects_non_owner(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    token = "owner-check-token"
    token_hash = _hash_share_token(token)

    mock_table = MagicMock()
    mock_table.get_item.return_value = {
        "Item": {
            "share_id": token_hash,
            "token_hash": token_hash,
            "session_id": "session-1",
            "owner_user_id": "owner-1",
            "created_at": "2026-03-02T00:00:00Z",
            "revoked": False,
            "preview_payload": {},
            "full_payload": {},
        }
    }

    with patch("lambda_handler.get_session_shares_table", return_value=mock_table), patch(
        "lambda_handler._verify_firebase_token", return_value={"uid": "viewer-1", "email": "v@example.com"}
    ):
        response = handler(
            _event(
                "DELETE",
                f"/session/shares/{token}",
                resource="/session/shares/{token}",
                path_params={"token": token},
                headers={"Authorization": "Bearer good"},
            ),
            None,
        )

    assert response["statusCode"] == 403


def test_list_session_shares_filters_by_owner(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")

    mock_table = MagicMock()
    mock_table.query.return_value = {
        "Items": [
            {
                "share_id": "a" * 64,
                "token_hash": "a" * 64,
                "session_id": "session-1",
                "owner_user_id": "user-1",
                "created_at": "2026-03-02T00:00:00Z",
                "revoked": False,
                "preview_payload": {"title": "one"},
            },
            {
                "share_id": "b" * 64,
                "token_hash": "b" * 64,
                "session_id": "session-1",
                "owner_user_id": "other-user",
                "created_at": "2026-03-02T00:01:00Z",
                "revoked": False,
                "preview_payload": {"title": "two"},
            },
        ]
    }

    owner_session = MagicMock()
    owner_session.is_hidden = False
    owner_session.user_id = "user-1"

    with patch("lambda_handler.get_session_shares_table", return_value=mock_table), patch(
        "lambda_handler._verify_firebase_token", return_value={"uid": "user-1", "email": "u@example.com"}
    ), patch("lambda_handler.session_store") as mock_store:
        mock_store.get.return_value = owner_session
        response = handler(
            _event(
                "GET",
                "/session/shares",
                headers={"Authorization": "Bearer good"},
                query={"session_id": "session-1"},
            ),
            None,
        )

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert len(body["items"]) == 1
    assert body["items"][0]["owner_user_id"] == "user-1"
