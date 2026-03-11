"""
Unit tests for the Lambda handler.
"""

import json
import sys
import os
import time
import types

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import lambda_handler
from lambda_handler import handler, create_response

from unittest.mock import patch, MagicMock


def test_health_endpoint():
    """Test the health check endpoint."""
    event = {
        "httpMethod": "GET",
        "path": "/health",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["status"] == "healthy"


def test_root_endpoint():
    """Test the root endpoint returns health."""
    event = {
        "httpMethod": "GET",
        "path": "/",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 200


def test_tools_endpoint():
    """Test the tools listing endpoint."""
    event = {
        "httpMethod": "GET",
        "path": "/tools",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert "tools" in body
    assert len(body["tools"]) > 0


def test_get_memory_endpoint_returns_saved_profile(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch("lambda_handler.user_store") as mock_user_store:
        mock_verify.return_value = {"uid": "user-1", "email": "user@example.com"}
        mock_user = MagicMock()
        mock_user.profile = {"knowledge_level": "Advanced", "other_context": "Prefers concise"}
        mock_user_store.get.return_value = mock_user

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["has_memory"] is True
    assert body["memory"]["knowledge_level"] == "Advanced"


def test_put_memory_persists_onboarding_fields(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "PUT",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "first_name": "Jane",
                "last_name": "Doe",
                "nickname": "J",
                "onboarding_goals": ["curiosity", "career_work", "curiosity"],
                "discovery_source": "others",
                "discovery_source_other": "Podcast",
                "user_role": "engineer",
                "background_level": "I work in software and want practical explanations.",
                "complete_onboarding": True,
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist, patch("lambda_handler._load_saved_user_profile") as mock_load:
        mock_verify.return_value = {"uid": "user-1", "email": "jane@example.com"}
        mock_load.side_effect = [
            {},  # existing memory before merge
            {
                "first_name": "Jane",
                "last_name": "Doe",
                "nickname": "J",
                "preferred_name": "J",
                "onboarding_goals": ["curiosity", "career_work"],
                "discovery_source": "others",
                "discovery_source_other": "Podcast",
                "user_role": "engineer",
                "background_level": "I work in software and want practical explanations.",
                "onboarding_version": "v1",
                "onboarding_completed_at": "2026-03-04T11:00:00",
            },
        ]

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["memory"]["first_name"] == "Jane"
    assert body["memory"]["last_name"] == "Doe"
    assert body["memory"]["preferred_name"] == "J"
    assert body["memory"]["onboarding_goals"] == ["curiosity", "career_work"]
    assert body["memory"]["onboarding_version"] == "v1"
    assert "onboarding_completed_at" in body["memory"]

    mock_persist.assert_called_once()
    persisted_payload = mock_persist.call_args.args[1]
    assert persisted_payload["first_name"] == "Jane"
    assert persisted_payload["last_name"] == "Doe"
    assert persisted_payload["preferred_name"] == "J"
    assert persisted_payload["onboarding_goals"] == ["curiosity", "career_work"]
    assert persisted_payload["user_role"] == "engineer"
    assert persisted_payload["onboarding_version"] == "v1"
    assert "onboarding_completed_at" in persisted_payload


def test_put_memory_rejects_missing_required_field_when_complete_onboarding(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "PUT",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "first_name": "Jane",
                "nickname": "J",
                "onboarding_goals": ["curiosity"],
                "discovery_source": "search",
                "user_role": "engineer",
                "background_level": "Beginner in AI.",
                "complete_onboarding": True,
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist, patch("lambda_handler._load_saved_user_profile") as mock_load:
        mock_verify.return_value = {"uid": "user-1", "email": "jane@example.com"}
        mock_load.return_value = {}
        response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert body["success"] is False
    assert "Missing required field: last_name" in body["error"]
    mock_persist.assert_not_called()


def test_put_memory_allows_missing_background_when_complete_onboarding(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "PUT",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "first_name": "Jane",
                "last_name": "Doe",
                "nickname": "J",
                "onboarding_goals": ["curiosity"],
                "discovery_source": "search",
                "user_role": "engineer",
                "complete_onboarding": True,
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist, patch("lambda_handler._load_saved_user_profile") as mock_load:
        mock_verify.return_value = {"uid": "user-1", "email": "jane@example.com"}
        mock_load.side_effect = [
            {},
            {
                "first_name": "Jane",
                "last_name": "Doe",
                "nickname": "J",
                "preferred_name": "J",
                "onboarding_goals": ["curiosity"],
                "discovery_source": "search",
                "user_role": "engineer",
                "onboarding_version": "v1",
                "onboarding_completed_at": "2026-03-05T12:00:00",
            },
        ]
        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["memory"]["onboarding_version"] == "v1"
    assert "onboarding_completed_at" in body["memory"]

    mock_persist.assert_called_once()
    persisted_payload = mock_persist.call_args.args[1]
    assert "background_level" not in persisted_payload


def test_put_memory_rejects_invalid_discovery_source(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "PUT",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "discovery_source": "newsletter",
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist:
        mock_verify.return_value = {"uid": "user-1", "email": "jane@example.com"}
        response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert body["success"] is False
    assert "Invalid discovery_source" in body["error"]
    mock_persist.assert_not_called()


def test_put_memory_requires_source_other_when_discovery_source_others(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "PUT",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "first_name": "Jane",
                "last_name": "Doe",
                "onboarding_goals": ["curiosity"],
                "discovery_source": "others",
                "user_role": "engineer",
                "background_level": "Beginner in AI.",
                "complete_onboarding": True,
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist, patch("lambda_handler._load_saved_user_profile") as mock_load:
        mock_verify.return_value = {"uid": "user-1", "email": "jane@example.com"}
        mock_load.return_value = {}
        response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert body["success"] is False
    assert "Missing required field: discovery_source_other" in body["error"]
    mock_persist.assert_not_called()


def test_put_memory_accepts_profile_only_patch(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "PUT",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "first_name": "Jane",
                "last_name": "Doe",
                "nickname": "",
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist, patch("lambda_handler._load_saved_user_profile") as mock_load:
        mock_verify.return_value = {"uid": "user-1", "email": "jane@example.com"}
        mock_load.side_effect = [
            {"first_name": "Old", "nickname": "OldNick"},
            {"first_name": "Jane", "last_name": "Doe", "nickname": "", "preferred_name": "Jane"},
        ]
        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["memory"]["first_name"] == "Jane"
    assert body["memory"]["last_name"] == "Doe"
    assert body["memory"]["preferred_name"] == "Jane"
    mock_persist.assert_called_once()


def test_put_memory_legacy_payload_is_still_accepted(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "PUT",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "name": "Jane Doe",
                "dob": "1996-04-17",
                "interest": "AI, robotics",
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist, patch("lambda_handler._load_saved_user_profile") as mock_load:
        mock_verify.return_value = {"uid": "user-1", "email": "jane@example.com"}
        mock_load.return_value = {
            "name": "Jane Doe",
            "dob": "1996-04-17",
            "interest": "AI, robotics",
        }
        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["memory"]["name"] == "Jane Doe"
    assert body["memory"]["dob"] == "1996-04-17"
    assert body["memory"]["interest"] == "AI, robotics"
    mock_persist.assert_called_once_with(
        "user-1",
        {"name": "Jane Doe", "dob": "1996-04-17", "interest": "AI, robotics"},
        email="jane@example.com",
    )


def test_delete_memory_endpoint_clears_profile(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "DELETE",
        "path": "/memory",
        "headers": {"Authorization": "Bearer test-token"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler._clear_saved_user_profile"
    ) as mock_clear:
        mock_verify.return_value = {"uid": "user-1", "email": "user@example.com"}
        mock_clear.return_value = True

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["cleared"] is True
    mock_clear.assert_called_once_with("user-1")


def test_cors_preflight():
    """Test CORS preflight request."""
    event = {
        "httpMethod": "OPTIONS",
        "path": "/chat",
        "headers": {"Origin": "https://fpai.reunifylabs.com"},
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 200
    assert response["headers"]["Access-Control-Allow-Origin"] == "https://fpai.reunifylabs.com"


def test_not_found():
    """Test 404 for unknown routes."""
    event = {
        "httpMethod": "GET",
        "path": "/unknown",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 404


def test_chat_missing_question():
    """Test chat endpoint with missing question."""
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({}),
    }
    
    response = handler(event, None)
    
    # Still 400 because missing question is validated before async job creation
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body


def test_continue_missing_session_id():
    """Test continue endpoint with missing session_id."""
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps({"question": "follow up"}),
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body


def test_images_missing_query():
    """Test images endpoint with missing query."""
    event = {
        "httpMethod": "GET",
        "path": "/images",
        "queryStringParameters": {},
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body


def test_images_invalid_limit_query_param():
    """Invalid GET limit should return 400 instead of crashing."""
    event = {
        "httpMethod": "GET",
        "path": "/images",
        "queryStringParameters": {"query": "Paris", "limit": "not-a-number"},
    }

    response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "limit" in body.get("error", "")


def test_get_presigned_url_requires_size_bytes():
    event = {
        "httpMethod": "POST",
        "path": "/uploads/presigned",
        "body": json.dumps({"filename": "doc.pdf", "file_type": "application/pdf"}),
    }

    response = handler(event, None)
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "size_bytes" in body.get("error", "")


def test_get_presigned_url_rejects_oversized_image():
    event = {
        "httpMethod": "POST",
        "path": "/uploads/presigned",
        "body": json.dumps(
            {
                "filename": "photo.png",
                "file_type": "image/png",
                "size_bytes": (50 * 1024 * 1024) + 1,
            }
        ),
    }

    with patch.dict("os.environ", {"ASSETS_BUCKET": "bucket"}):
        response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "50MB" in body.get("error", "")


def test_get_presigned_url_rejects_oversized_non_image():
    event = {
        "httpMethod": "POST",
        "path": "/uploads/presigned",
        "body": json.dumps(
            {
                "filename": "big.bin",
                "file_type": "application/octet-stream",
                "size_bytes": (500 * 1024 * 1024) + 1,
            }
        ),
    }

    with patch.dict("os.environ", {"ASSETS_BUCKET": "bucket"}):
        response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "500MB" in body.get("error", "")


def test_get_presigned_url_success_includes_s3_refs():
    event = {
        "httpMethod": "POST",
        "path": "/uploads/presigned",
        "body": json.dumps(
            {
                "filename": "notes.md",
                "file_type": "text/markdown",
                "size_bytes": 1024,
            }
        ),
    }

    with patch.dict("os.environ", {"ASSETS_BUCKET": "bucket"}), patch("lambda_handler.boto3.client") as mock_boto_client:
        mock_s3 = MagicMock()
        mock_s3.generate_presigned_url.return_value = "https://example.com/upload"
        mock_boto_client.return_value = mock_s3

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["upload_url"] == "https://example.com/upload"
    assert body["s3_bucket"] == "bucket"
    assert body["s3_key"].startswith("uploads/")


def test_storage_quota_reservation_accepts_exact_boundary(monkeypatch):
    monkeypatch.delenv("USERS_TABLE", raising=False)
    monkeypatch.setenv("MAX_USER_STORAGE_BYTES", "100")
    user_id = "quota-boundary-user"
    lambda_handler.user_store.delete(user_id)

    lambda_handler._ensure_user_storage_backfilled(user_id)
    ok1, _ = lambda_handler._reserve_storage_quota_atomic(user_id, requested_bytes=60)
    ok2, _ = lambda_handler._reserve_storage_quota_atomic(user_id, requested_bytes=40)
    ok3, snapshot = lambda_handler._reserve_storage_quota_atomic(user_id, requested_bytes=1)

    assert ok1 is True
    assert ok2 is True
    assert ok3 is False
    assert snapshot["used_bytes"] + snapshot["reserved_bytes"] == snapshot["limit_bytes"]


def test_get_presigned_url_returns_413_when_storage_limit_exceeded(monkeypatch):
    event = {
        "httpMethod": "POST",
        "path": "/uploads/presigned",
        "body": json.dumps(
            {
                "filename": "notes.md",
                "file_type": "text/markdown",
                "size_bytes": 1024,
            }
        ),
    }
    snapshot = {
        "used_bytes": 90,
        "reserved_bytes": 10,
        "limit_bytes": 100,
        "available_bytes": 0,
    }

    with patch.dict("os.environ", {"ASSETS_BUCKET": "bucket"}), patch(
        "lambda_handler._reserve_storage_quota_atomic"
    ) as mock_reserve:
        mock_reserve.return_value = (False, snapshot)
        response = handler(event, None)

    assert response["statusCode"] == 413
    body = json.loads(response["body"])
    assert body["error"] == "Storage limit exceeded"
    assert body["storage"] == snapshot


def test_storage_backfill_runs_once_per_user(monkeypatch):
    monkeypatch.delenv("USERS_TABLE", raising=False)
    user_id = "storage-backfill-user"
    lambda_handler.user_store.delete(user_id)

    with patch("lambda_handler._sum_user_upload_bytes") as mock_sum:
        mock_sum.return_value = 123
        first = lambda_handler._ensure_user_storage_backfilled(user_id)
        second = lambda_handler._ensure_user_storage_backfilled(user_id)

    assert first["used_bytes"] == 123
    assert second["used_bytes"] == 123
    assert mock_sum.call_count == 1


def test_cleanup_stale_upload_preps_releases_stale_reservation(monkeypatch):
    stale_row = {
        "upload_id": "resv_1",
        "kind": "storage_reservation",
        "owner_user_id": "user-1",
        "status": "reserved",
        "reserved_size_bytes": 500,
        "s3_bucket": "bucket",
        "s3_key": "uploads/user-1/u1/file.txt",
        "created_at": "2020-01-01T00:00:00",
    }
    table = MagicMock()
    table.scan.return_value = {"Items": [stale_row]}
    s3_client = MagicMock()

    monkeypatch.setattr(lambda_handler, "Key", None)
    with patch("lambda_handler.get_upload_prep_table", return_value=table), patch(
        "lambda_handler.get_aws_client", return_value=s3_client
    ), patch("lambda_handler._release_reserved_storage", return_value=True) as mock_release:
        result = lambda_handler._cleanup_stale_upload_preps({"source": "aws.events"})

    assert result["success"] is True
    assert result["deleted"] == 1
    mock_release.assert_called_once_with("user-1", reservation_id="resv_1", reserved_size_bytes=500)
    table.delete_item.assert_called_once_with(Key={"upload_id": "resv_1"})


def test_cleanup_stale_upload_preps_decrements_used_for_stale_prepared_upload(monkeypatch):
    stale_row = {
        "upload_id": "up_1",
        "kind": "prepared_upload",
        "owner_user_id": "user-1",
        "status": "ready",
        "storage_committed": True,
        "storage_committed_bytes": 321,
        "created_at": "2020-01-01T00:00:00",
    }
    table = MagicMock()
    table.scan.return_value = {"Items": [stale_row]}
    s3_client = MagicMock()

    monkeypatch.setattr(lambda_handler, "Key", None)
    with patch("lambda_handler.get_upload_prep_table", return_value=table), patch(
        "lambda_handler.get_aws_client", return_value=s3_client
    ), patch("lambda_handler._decrement_used_storage", return_value=True) as mock_decrement:
        result = lambda_handler._cleanup_stale_upload_preps({"source": "aws.events"})

    assert result["success"] is True
    mock_decrement.assert_called_once_with("user-1", used_size_bytes=321)
    table.delete_item.assert_called_once_with(Key={"upload_id": "up_1"})


def test_cleanup_stale_upload_preps_ignores_document_tombstones(monkeypatch):
    stale_row = {
        "upload_id": "docdel_1",
        "kind": "document_tombstone",
        "owner_user_id": "user-1",
        "status": "deleted",
        "created_at": "2020-01-01T00:00:00",
    }
    table = MagicMock()
    table.scan.return_value = {"Items": [stale_row]}
    s3_client = MagicMock()

    monkeypatch.setattr(lambda_handler, "Key", None)
    with patch("lambda_handler.get_upload_prep_table", return_value=table), patch(
        "lambda_handler.get_aws_client", return_value=s3_client
    ):
        result = lambda_handler._cleanup_stale_upload_preps({"source": "aws.events"})

    assert result["success"] is True
    assert result["scanned"] == 1
    assert result["deleted"] == 0
    table.delete_item.assert_not_called()


def test_status_includes_storage_usage():
    event = {
        "httpMethod": "GET",
        "path": "/status",
    }
    snapshot = {
        "used_bytes": 10,
        "reserved_bytes": 5,
        "limit_bytes": 100,
        "available_bytes": 85,
    }

    with patch("lambda_handler._ensure_user_storage_backfilled", return_value=snapshot), patch(
        "lambda_handler.user_store"
    ) as mock_user_store:
        mock_user_store.get.return_value = None
        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["storage"] == snapshot


def test_documents_endpoint_lists_non_image_attachments():
    event = {
        "httpMethod": "GET",
        "path": "/documents",
    }

    with patch("lambda_handler.session_store") as mock_store:
        mock_store.list_by_user.return_value = {
            "sessions": [{"id": "session-1"}],
            "next_cursor": None,
        }
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.title = "Roadmap notes"
        mock_session.updated_at = "2026-02-27T00:00:00"
        mock_session.messages = [
            {
                "role": "user",
                "attachments": [
                    {
                        "name": "paper.pdf",
                        "type": "application/pdf",
                        "s3_key": "uploads/u/paper.pdf",
                        "s3_bucket": "bucket",
                        "size_bytes": 1024,
                        "index_status": "indexed",
                        "preview_text": "Paper abstract preview",
                    },
                    {
                        "name": "photo.png",
                        "type": "image/png",
                        "s3_key": "uploads/u/photo.png",
                        "s3_bucket": "bucket",
                    },
                ],
            }
        ]
        mock_store.get.return_value = mock_session

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert len(body["documents"]) == 1
    assert body["documents"][0]["name"] == "paper.pdf"
    assert body["documents"][0]["preview_text"] == "Paper abstract preview"
    assert body["documents"][0]["index_status"] == "indexed"


def test_documents_endpoint_builds_preview_from_s3_text_file():
    event = {
        "httpMethod": "GET",
        "path": "/documents",
    }

    with patch("lambda_handler.session_store") as mock_store, patch("lambda_handler.boto3.client") as mock_boto_client:
        mock_store.list_by_user.return_value = {
            "sessions": [{"id": "session-1"}],
            "next_cursor": None,
        }
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.title = "Notes"
        mock_session.updated_at = "2026-02-27T00:00:00"
        mock_session.messages = [
            {
                "role": "user",
                "attachments": [
                    {
                        "name": "notes.md",
                        "type": "text/markdown",
                        "s3_key": "uploads/u/notes.md",
                        "s3_bucket": "bucket",
                        "size_bytes": 64,
                    }
                ],
            }
        ]
        mock_store.get.return_value = mock_session

        mock_s3 = MagicMock()
        mock_s3.get_object.return_value = {"Body": MagicMock(read=MagicMock(return_value=b"# Hello world\nThis is a test."))}
        mock_boto_client.return_value = mock_s3

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert len(body["documents"]) == 1
    preview = body["documents"][0].get("preview_text", "")
    assert "Hello world" in preview
    assert "This is a test." in preview


def test_extract_pdf_preview_falls_back_to_pypdf_when_regex_scan_is_empty(monkeypatch):
    class FakePage:
        def __init__(self, text):
            self._text = text

        def extract_text(self):
            return self._text

    class FakePdfReader:
        def __init__(self, _stream):
            self.pages = [
                FakePage("Hydroworks roadmap stage overview"),
                FakePage("Milestones and deliverables for Q2"),
            ]

    monkeypatch.setattr(lambda_handler.re, "findall", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(lambda_handler.re, "finditer", lambda *_args, **_kwargs: [])
    monkeypatch.setitem(sys.modules, "pypdf", types.SimpleNamespace(PdfReader=FakePdfReader))

    preview = lambda_handler._extract_pdf_preview(b"%PDF-1.7 fake")

    assert "Hydroworks roadmap stage overview" in preview
    assert "Milestones and deliverables for Q2" in preview


def test_documents_endpoint_returns_partial_data_when_a_session_fails():
    event = {
        "httpMethod": "GET",
        "path": "/documents",
    }

    with patch("lambda_handler.session_store") as mock_store:
        mock_store.list_by_user.return_value = {
            "sessions": [{"id": "broken-session"}, {"id": "good-session"}],
            "next_cursor": None,
        }

        good_session = MagicMock()
        good_session.is_hidden = False
        good_session.title = "Working session"
        good_session.updated_at = "2026-03-03T00:00:00"
        good_session.messages = [
            {
                "role": "user",
                "attachments": [
                    {
                        "name": "good.txt",
                        "type": "text/plain",
                        "s3_key": "uploads/u/good.txt",
                        "s3_bucket": "bucket",
                        "size_bytes": 22,
                        "index_status": "indexed",
                        "preview_text": "good preview",
                    }
                ],
            }
        ]

        mock_store.get.side_effect = [RuntimeError("broken record"), good_session]

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["partial_data"] is True
    assert body["partial_failures"] >= 1
    assert len(body["documents"]) == 1
    assert body["documents"][0]["name"] == "good.txt"


def test_documents_endpoint_excludes_tombstoned_documents():
    event = {
        "httpMethod": "GET",
        "path": "/documents",
    }

    with patch("lambda_handler.session_store") as mock_store, patch(
        "lambda_handler._is_document_tombstoned", return_value=True
    ):
        mock_store.list_by_user.return_value = {
            "sessions": [{"id": "session-1"}],
            "next_cursor": None,
        }
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.title = "Roadmap notes"
        mock_session.updated_at = "2026-02-27T00:00:00"
        mock_session.messages = [
            {
                "role": "user",
                "attachments": [
                    {
                        "name": "paper.pdf",
                        "type": "application/pdf",
                        "s3_key": "uploads/user-1/paper.pdf",
                        "s3_bucket": "bucket",
                        "size_bytes": 1024,
                    }
                ],
            }
        ]
        mock_store.get.return_value = mock_session

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["documents"] == []


def test_delete_document_success_path_returns_storage_snapshot():
    event = {
        "queryStringParameters": {
            "s3_key": "uploads/user-1/docs/file.pdf",
            "s3_bucket": "assets-bucket",
        }
    }
    snapshot = {
        "used_bytes": 100,
        "reserved_bytes": 0,
        "limit_bytes": 1000,
        "available_bytes": 900,
    }
    mock_table = MagicMock()
    mock_s3 = MagicMock()
    mock_s3.head_object.return_value = {"ContentLength": 321}

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user", return_value=True
    ), patch("lambda_handler._ensure_user_storage_backfilled"), patch(
        "lambda_handler._get_document_tombstone", return_value={}
    ), patch(
        "lambda_handler.get_upload_prep_table", return_value=mock_table
    ), patch(
        "lambda_handler.get_aws_client", return_value=mock_s3
    ), patch(
        "lambda_handler._decrement_used_storage", return_value=True
    ) as mock_decrement, patch(
        "lambda_handler._load_user_storage_snapshot", return_value=snapshot
    ):
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        response = lambda_handler.handle_delete_document(event)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["deleted"] is True
    assert body["storage"] == snapshot
    mock_s3.delete_object.assert_called_once_with(Bucket="assets-bucket", Key="uploads/user-1/docs/file.pdf")
    mock_decrement.assert_called_once_with("user-1", used_size_bytes=321)
    mock_table.put_item.assert_called_once()
    mock_table.update_item.assert_called_once()


def test_delete_document_idempotent_when_already_deleted():
    event = {
        "queryStringParameters": {
            "s3_key": "uploads/user-1/docs/file.pdf",
            "s3_bucket": "assets-bucket",
        }
    }
    snapshot = {
        "used_bytes": 10,
        "reserved_bytes": 0,
        "limit_bytes": 1000,
        "available_bytes": 990,
    }

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user", return_value=True
    ), patch(
        "lambda_handler._get_document_tombstone", return_value={"status": "deleted"}
    ), patch(
        "lambda_handler._load_user_storage_snapshot", return_value=snapshot
    ), patch("lambda_handler.get_upload_prep_table") as mock_get_table:
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        response = lambda_handler.handle_delete_document(event)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["deleted"] is False
    assert body["storage"] == snapshot
    mock_get_table.assert_not_called()


def test_delete_document_forbidden_on_non_owned_key():
    event = {
        "queryStringParameters": {
            "s3_key": "legacy/other-user/file.pdf",
            "s3_bucket": "assets-bucket",
        }
    }

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user", return_value=False
    ):
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        response = lambda_handler.handle_delete_document(event)

    assert response["statusCode"] == 403
    body = json.loads(response["body"])
    assert body["success"] is False


def test_images_invalid_limit_post_body():
    """Invalid POST limit should return 400."""
    event = {
        "httpMethod": "POST",
        "path": "/images",
        "body": json.dumps({"query": "Paris", "limit": "abc"}),
    }

    response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "limit" in body.get("error", "")


def test_images_method_not_allowed():
    """Only GET and POST are accepted on /images."""
    event = {
        "httpMethod": "PUT",
        "path": "/images",
    }

    response = handler(event, None)

    assert response["statusCode"] == 405
    body = json.loads(response["body"])
    assert "Method not allowed" in body.get("error", "")


def test_images_upstream_error_maps_to_502():
    """Tool execution errors should surface as 502 for /images."""
    event = {
        "httpMethod": "GET",
        "path": "/images",
        "queryStringParameters": {"query": "Paris", "limit": "1"},
    }

    with patch("lambda_handler.execute_tool") as mock_execute_tool:
        mock_execute_tool.return_value = {"success": False, "error": "Wiki API request failed: timeout"}
        response = handler(event, None)

    assert response["statusCode"] == 502
    body = json.loads(response["body"])
    assert body.get("error", "").startswith("Wiki API request failed")


def test_images_no_results_maps_to_404():
    """No-image result should map to 404 for /images."""
    event = {
        "httpMethod": "GET",
        "path": "/images",
        "queryStringParameters": {"query": "Paris", "limit": "1"},
    }

    with patch("lambda_handler.execute_tool") as mock_execute_tool:
        mock_execute_tool.return_value = {"success": False, "error": "No valid images found for 'Paris'"}
        response = handler(event, None)

    assert response["statusCode"] == 404


def test_auth_required_rejects_missing_bearer_token(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/health",
        "headers": {},
    }

    response = handler(event, None)
    assert response["statusCode"] == 401


def test_auth_required_accepts_valid_token(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/health",
        "headers": {"Authorization": "Bearer test-token"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify:
        mock_verify.return_value = {"uid": "user-1", "email": "user@example.com"}
        response = handler(event, None)

    assert response["statusCode"] == 200


def test_session_endpoint_blocks_cross_user_access(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/session",
        "headers": {"Authorization": "Bearer test-token"},
        "queryStringParameters": {"id": "session-1"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch("lambda_handler.session_store") as mock_store:
        mock_verify.return_value = {"uid": "user-a"}
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.user_id = "user-b"
        mock_store.get.return_value = mock_session

        response = handler(event, None)

    assert response["statusCode"] == 403


def test_session_endpoint_filters_internal_system_messages(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/session",
        "headers": {"Authorization": "Bearer test-token"},
        "queryStringParameters": {"id": "session-1"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch("lambda_handler.session_store") as mock_store:
        mock_verify.return_value = {"uid": "user-a"}
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.user_id = "user-a"
        mock_session.to_dict.return_value = {
            "id": "session-1",
            "messages": [
                {"role": "system", "content": "internal prompt must not be returned"},
                {"role": "user", "content": "Hello"},
                {"role": "assistant", "content": "Hi there"},
                {"role": "tool", "content": "internal tool output"},
            ],
            "blocks": [],
            "created_at": "2026-03-03T00:00:00Z",
            "updated_at": "2026-03-03T00:01:00Z",
            "user_profile": {},
            "title": "Test Session",
        }
        mock_store.get.return_value = mock_session

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    session = body["session"]
    roles = [msg.get("role") for msg in session["messages"]]
    assert roles == ["user", "assistant"]
    assert all("system" != role for role in roles)


def test_update_session_title_endpoint(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "PUT",
        "path": "/session",
        "headers": {"Authorization": "Bearer test-token"},
        "queryStringParameters": {"id": "session-1"},
        "body": json.dumps({"title": "  Updated Session Title  "}),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch("lambda_handler.session_store") as mock_store:
        mock_verify.return_value = {"uid": "user-a"}
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "session-1"
        mock_session.user_id = "user-a"
        mock_session.title = "Old title"
        mock_store.get.return_value = mock_session

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["session_id"] == "session-1"
    assert body["title"] == "Updated Session Title"
    mock_store.save.assert_called_once_with(mock_session)


def test_delete_session_endpoint(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "DELETE",
        "path": "/session",
        "headers": {"Authorization": "Bearer test-token"},
        "queryStringParameters": {"id": "session-1"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch("lambda_handler.session_store") as mock_store:
        mock_verify.return_value = {"uid": "user-a"}
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "session-1"
        mock_session.user_id = "user-a"
        mock_store.get.return_value = mock_session
        mock_store.delete.return_value = True

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["deleted"] is True
    assert body["session_id"] == "session-1"
    mock_store.delete.assert_called_once_with("session-1")


def test_create_response_cors():
    """Test response creation with CORS headers."""
    lambda_handler._current_cors_origin = "https://fpai.reunifylabs.com"
    response = create_response(200, {"test": "data"})
    lambda_handler._current_cors_origin = ""
    
    assert response["statusCode"] == 200
    assert "Access-Control-Allow-Origin" in response["headers"]
    assert response["headers"]["Access-Control-Allow-Origin"] == "https://fpai.reunifylabs.com"


def test_create_response_no_cors():
    """Test response creation without CORS headers."""
    response = create_response(200, {"test": "data"}, cors=False)
    
    assert response["statusCode"] == 200
    assert "Access-Control-Allow-Origin" not in response["headers"]


def test_resolve_cors_origin_rejects_disallowed_origin():
    event = {"headers": {"Origin": "https://malicious.example"}}
    assert lambda_handler._resolve_cors_origin(event) == ""


def test_share_read_rate_limiter_prunes_stale_entries():
    now = time.time()
    cutoff = now - lambda_handler._SHARE_READ_RATE_LIMIT_WINDOW_SECONDS
    lambda_handler._share_read_access_log.clear()
    lambda_handler._share_read_access_log["active-token"] = [now]
    for idx in range(lambda_handler._SHARE_READ_RATE_LIMIT_MAX_TRACKED_KEYS + 25):
        lambda_handler._share_read_access_log[f"stale-{idx}"] = [cutoff - 10]

    lambda_handler._prune_share_read_access_log(cutoff)

    assert "active-token" in lambda_handler._share_read_access_log
    assert len(lambda_handler._share_read_access_log) <= lambda_handler._SHARE_READ_RATE_LIMIT_MAX_TRACKED_KEYS
    lambda_handler._share_read_access_log.clear()


def test_normalize_text_attachments_filters_non_text():
    """Only text-like attachments should be accepted."""
    raw = [
        {"name": "notes.md", "type": "text/markdown", "content": "# heading"},
        {"name": "script.python", "type": "", "content": "print('hello')"},
        {"name": "image.png", "type": "image/png", "content": "binary"},
        {"name": "empty.txt", "type": "text/plain", "content": "   "},
    ]

    normalized = lambda_handler._normalize_text_attachments(raw)

    assert len(normalized) == 2
    assert normalized[0]["name"] == "notes.md"
    assert normalized[1]["name"] == "script.python"
    assert all(item["name"] != "image.png" for item in normalized)


def test_chat_attachments_added_to_async_job_message():
    """Accepted text attachments should be merged into async user_message."""
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({
            "question": "Summarize these notes.",
            "attachments": [
                {"name": "notes.md", "type": "text/markdown", "content": "Key point A"},
                {"name": "photo.png", "type": "image/png", "content": "not text"},
            ],
        }),
    }

    with patch("lambda_handler.session_store"), patch("lambda_handler.create_async_job") as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "session-1"
        lambda_handler.session_store.create.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    merged_message = mock_create_async_job.call_args.kwargs["user_message"]
    assert "Summarize these notes." in merged_message
    assert "[Attachment: notes.md]" in merged_message
    assert "Key point A" in merged_message
    assert "photo.png" not in merged_message


def test_chat_web_search_flag_forwarded_to_async_job():
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({
            "question": "What happened today?",
            "web_search": True,
        }),
    }

    with patch("lambda_handler.session_store"), patch("lambda_handler.create_async_job") as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "session-1"
        lambda_handler.session_store.create.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    assert mock_create_async_job.call_args.kwargs["web_search"] is True


def test_chat_accepts_content_types_without_question():
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({
            "question": "",
            "requested_content_types": ["images", "animation"],
        }),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "session-1"
        mock_session_store.create.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    kwargs = mock_create_async_job.call_args.kwargs
    assert kwargs["user_message"] == ""
    assert kwargs["requested_content_types"] == ["images", "animation"]


def test_is_allowed_model_accepts_gemini_models():
    assert lambda_handler._is_allowed_model("gemini-3.1-pro-preview") is True
    assert lambda_handler._is_allowed_model("gemini-3-flash-preview") is True


def test_allowed_model_hints_include_gemini_prefix():
    hints = lambda_handler._allowed_model_hints()
    assert "gemini-3.1-pro-preview" in hints
    assert "gemini-*" in hints
    assert "claude-sonnet-4-6" not in hints


def test_prepare_uploads_requires_uploads_array(monkeypatch):
    monkeypatch.setenv("UPLOAD_PREP_TABLE", "fpai-upload-prep-test")
    event = {
        "httpMethod": "POST",
        "path": "/uploads/prepare",
        "body": json.dumps({}),
    }

    with patch("lambda_handler.get_upload_prep_table") as mock_get_table:
        mock_get_table.return_value = MagicMock()
        response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "uploads" in body.get("error", "")


def test_prepare_uploads_success_for_session_document(monkeypatch):
    monkeypatch.setenv("UPLOAD_PREP_TABLE", "fpai-upload-prep-test")
    event = {
        "httpMethod": "POST",
        "path": "/uploads/prepare",
        "body": json.dumps(
            {
                "session_id": "session-1",
                "uploads": [
                    {
                        "name": "notes.pdf",
                        "type": "application/pdf",
                        "s3_key": "uploads/auth-bypass-user/u1/notes.pdf",
                        "s3_bucket": "bucket-1",
                        "size_bytes": 128,
                    }
                ],
            }
        ),
    }

    with patch("lambda_handler.get_upload_prep_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.boto3.client") as mock_boto_client, patch(
        "lambda_handler.openai_upload_file"
    ) as mock_openai_upload, patch("lambda_handler.openai_create_vector_store") as mock_create_store, patch(
        "lambda_handler.openai_wait_for_vector_store_files"
    ) as mock_wait_files:
        prep_table = MagicMock()
        prep_table.get_item.return_value = {}
        mock_get_table.return_value = prep_table

        mock_session = MagicMock()
        mock_session.id = "session-1"
        mock_session.user_id = "auth-bypass-user"
        mock_session.is_hidden = False
        mock_session.openai_vector_store_id = ""
        mock_session_store.get.return_value = mock_session

        mock_s3 = MagicMock()
        mock_s3.get_object.return_value = {"Body": MagicMock(read=MagicMock(return_value=b"pdf-bytes"))}
        mock_boto_client.return_value = mock_s3

        mock_openai_upload.return_value = "file_123"
        mock_create_store.return_value = "vs_123"
        mock_wait_files.return_value = {"file_123": {"status": "indexed"}}

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["vector_store_id"] == "vs_123"
    assert body["prepared_uploads"][0]["status"] == "ready"
    assert body["prepared_uploads"][0]["file_search_file_id"] == "file_123"


def test_chat_prepared_uploads_forwarded_to_async_job():
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps(
            {
                "question": "Use these prepared docs",
                "prepared_upload_ids": ["up_1"],
                "prepared_bundle_id": "bundle-1",
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler._load_prepared_upload_rows_for_send"
    ) as mock_load_prepared, patch("lambda_handler._consume_prepared_upload_rows") as mock_consume, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.id = "session-1"
        mock_session.user_id = "auth-bypass-user"
        mock_session.is_hidden = False
        mock_session.openai_vector_store_id = ""
        mock_session_store.create.return_value = mock_session
        mock_load_prepared.return_value = (
            [
                {
                    "upload_id": "up_1",
                    "name": "doc.pdf",
                    "type": "application/pdf",
                    "s3_key": "uploads/auth-bypass-user/u1/doc.pdf",
                    "s3_bucket": "bucket-1",
                    "size_bytes": 100,
                    "vector_store_id": "vs_123",
                    "file_search_file_id": "file_123",
                    "status": "ready",
                }
            ],
            None,
        )
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    kwargs = mock_create_async_job.call_args.kwargs
    assert kwargs["prepared_bundle_id"] == "bundle-1"
    assert kwargs["prepared_uploads"][0]["prepared"] is True
    assert kwargs["prepared_uploads"][0]["file_search_file_id"] == "file_123"
    mock_consume.assert_called_once()
    mock_session_store.save.assert_called_once_with(mock_session)


def test_continue_prepared_uploads_forwarded_to_async_job():
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps(
            {
                "session_id": "session-1",
                "question": "Continue with prepared docs",
                "prepared_upload_ids": ["up_1"],
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler._load_prepared_upload_rows_for_send"
    ) as mock_load_prepared, patch("lambda_handler._consume_prepared_upload_rows") as mock_consume, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.id = "session-1"
        mock_session.user_id = "auth-bypass-user"
        mock_session.is_hidden = False
        mock_session.user_profile = {}
        mock_session.openai_vector_store_id = "vs_123"
        mock_session_store.get.return_value = mock_session
        mock_load_prepared.return_value = (
            [
                {
                    "upload_id": "up_1",
                    "name": "doc.pdf",
                    "type": "application/pdf",
                    "s3_key": "uploads/auth-bypass-user/u1/doc.pdf",
                    "s3_bucket": "bucket-1",
                    "size_bytes": 100,
                    "vector_store_id": "vs_123",
                    "file_search_file_id": "file_123",
                    "status": "ready",
                }
            ],
            None,
        )
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    kwargs = mock_create_async_job.call_args.kwargs
    assert kwargs["prepared_uploads"][0]["prepared"] is True
    assert kwargs["prepared_uploads"][0]["file_search_file_id"] == "file_123"
    mock_consume.assert_called_once()


def test_continue_component_edit_forwarded_to_async_job():
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps(
            {
                "session_id": "session-1",
                "question": "Make this quiz harder",
                "parent_block_id": "block-1",
                "component_edit": {
                    "component_type": "quiz",
                    "instruction": "Increase to 8 questions with harder distractors",
                    "operation": "extend",
                    "target_path": "content_nodes[4]",
                    "existing_data": {"questions": [{"id": "q1", "question": "What is CPU?"}]},
                },
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.id = "session-1"
        mock_session.user_id = "auth-bypass-user"
        mock_session.is_hidden = False
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    kwargs = mock_create_async_job.call_args.kwargs
    assert kwargs["component_edit"]["component_type"] == "quiz"
    assert kwargs["component_edit"]["operation"] == "extend"
    assert "harder distractors" in kwargs["component_edit"]["instruction"]
    assert "questions" in kwargs["component_edit"]["existing_component_data"]


def test_continue_component_edit_instruction_can_backfill_question():
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps(
            {
                "session_id": "session-1",
                "parent_block_id": "block-1",
                "component_edit": {
                    "component_type": "table",
                    "instruction": "Convert this table into a pie chart with interpretation",
                },
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.id = "session-1"
        mock_session.user_id = "auth-bypass-user"
        mock_session.is_hidden = False
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    kwargs = mock_create_async_job.call_args.kwargs
    assert kwargs["user_message"] == "Convert this table into a pie chart with interpretation"


def test_continue_component_edit_selection_is_forwarded_to_async_job():
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps(
            {
                "session_id": "session-1",
                "parent_block_id": "block-1",
                "component_edit": {
                    "component_type": "quiz",
                    "instruction": "Make this one harder",
                    "source_block_id": "block-1",
                    "selection": {
                        "mode": "text_range",
                        "start": 12,
                        "end": 26,
                        "selected_text": "Old question?",
                    },
                },
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.id = "session-1"
        mock_session.user_id = "auth-bypass-user"
        mock_session.is_hidden = False
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    kwargs = mock_create_async_job.call_args.kwargs
    selection = kwargs["component_edit"]["selection"]
    assert selection["mode"] == "text_range"
    assert selection["start"] == 12
    assert selection["end"] == 26
    assert selection["selected_text"] == "Old question?"


def test_session_component_analysis_creates_and_caches_record():
    from models import Block, Session

    session = Session()
    session.id = "session-1"
    session.user_id = "auth-bypass-user"
    session.is_hidden = False
    source = Block(id="block-1", content="| Metric | Value |\n|---|---|\n| Accuracy | 94 |")
    session.blocks = [source]

    event = {
        "httpMethod": "POST",
        "path": "/session/analysis",
        "body": json.dumps(
            {
                "session_id": "session-1",
                "source_block_id": "block-1",
                "component_type": "table",
                "action": "analyze",
                "instruction": "Analyze this table.",
                "component_data": {"headers": ["Metric", "Value"], "body": [["Accuracy", "94"]]},
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch("lambda_handler.llm_chat") as mock_llm_chat:
        mock_session_store.get.return_value = session
        mock_llm_chat.return_value = {"content": "The table shows strong model performance.", "tool_calls": None}

        first = handler(event, None)
        first_body = json.loads(first["body"])
        assert first["statusCode"] == 200
        assert first_body["cached"] is False
        assert "strong model performance" in first_body["content"]
        assert len(session.analysis_records) == 1
        assert session.analysis_records[0]["source_block_id"] == "block-1"
        assert len(session.item_change_records) == 1
        assert session.item_change_records[0]["event_type"] == "component_analysis"
        assert session.item_change_records[0]["action"] == "analyze"
        assert session.item_change_records[0]["source_block_id"] == "block-1"

        second = handler(event, None)
        second_body = json.loads(second["body"])
        assert second["statusCode"] == 200
        assert second_body["cached"] is True
        assert second_body["analysis_id"] == first_body["analysis_id"]

    assert mock_llm_chat.call_count == 1
    assert mock_session_store.save.call_count == 1


def test_session_component_analysis_accepts_explicit_allowed_model_when_env_default_is_stale(monkeypatch):
    from models import Block, Session

    monkeypatch.setenv("OPENAI_MODEL", "gpt-5.2")

    session = Session()
    session.id = "session-1"
    session.user_id = "auth-bypass-user"
    session.is_hidden = False
    session.blocks = [Block(id="block-1", content="| Metric | Value |\n|---|---|\n| Accuracy | 94 |")]

    event = {
        "httpMethod": "POST",
        "path": "/session/analysis",
        "body": json.dumps(
            {
                "session_id": "session-1",
                "source_block_id": "block-1",
                "component_type": "table",
                "action": "analyze",
                "instruction": "Analyze this table.",
                "model": "gpt-5.4",
                "component_data": {"headers": ["Metric", "Value"], "body": [["Accuracy", "94"]]},
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch("lambda_handler.llm_chat") as mock_llm_chat:
        mock_session_store.get.return_value = session
        mock_llm_chat.return_value = {"content": "Explicit model works.", "tool_calls": None}

        response = handler(event, None)

    body = json.loads(response["body"])
    assert response["statusCode"] == 200
    assert body["content"] == "Explicit model works."
    assert mock_llm_chat.call_args.kwargs["model"] == "gpt-5.4"


def test_session_component_analysis_list_filters_by_source_block():
    from models import Session

    session = Session()
    session.id = "session-1"
    session.user_id = "auth-bypass-user"
    session.is_hidden = False
    session.analysis_records = [
        {
            "analysis_id": "analysis_a",
            "source_block_id": "block-1",
            "component_type": "table",
            "action": "analyze",
            "content": "A",
            "updated_at": "2026-03-05T00:00:00Z",
        },
        {
            "analysis_id": "analysis_b",
            "source_block_id": "block-2",
            "component_type": "image",
            "action": "analyze",
            "content": "B",
            "updated_at": "2026-03-05T00:00:01Z",
        },
    ]

    event = {
        "httpMethod": "GET",
        "path": "/session/analysis",
        "queryStringParameters": {
            "id": "session-1",
            "source_block_id": "block-1",
        },
    }

    with patch("lambda_handler.session_store") as mock_session_store:
        mock_session_store.get.return_value = session
        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert len(body["analysis_records"]) == 1
    assert body["analysis_records"][0]["analysis_id"] == "analysis_a"


def test_session_item_changes_list_filters_by_event_type():
    from models import Session

    session = Session()
    session.id = "session-1"
    session.user_id = "auth-bypass-user"
    session.is_hidden = False
    session.item_change_records = [
        {
            "change_id": "change_1",
            "event_type": "component_edit",
            "action": "replace",
            "source_block_id": "block-1",
            "target_block_id": "block-1",
            "component_type": "table",
            "updated_at": "2026-03-05T00:00:00Z",
        },
        {
            "change_id": "change_2",
            "event_type": "component_analysis",
            "action": "analyze",
            "source_block_id": "block-2",
            "target_block_id": "block-2",
            "component_type": "image",
            "updated_at": "2026-03-05T00:01:00Z",
        },
    ]

    event = {
        "httpMethod": "GET",
        "path": "/session/changes",
        "queryStringParameters": {
            "id": "session-1",
            "event_type": "component_edit",
        },
    }

    with patch("lambda_handler.session_store") as mock_session_store:
        mock_session_store.get.return_value = session
        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert len(body["item_change_records"]) == 1
    assert body["item_change_records"][0]["change_id"] == "change_1"
    assert body["item_change_records"][0]["event_type"] == "component_edit"


def test_chat_merges_saved_user_profile_for_new_sessions(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps({"question": "Teach me Fourier transforms"}),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.user_store"
    ) as mock_user_store, patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_verify.return_value = {"uid": "user-1", "email": "u@example.com"}
        mock_user = MagicMock()
        mock_user.profile = {
            "knowledge_level": "Advanced",
            "learning_goal": "Academic",
            "other_context": "Prefer concise explanations",
        }
        mock_user_store.get.return_value = mock_user
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "session-1"
        mock_session_store.create.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    created_profile = mock_session_store.create.call_args.kwargs["user_profile"]
    assert created_profile["knowledge_level"] == "Advanced"
    assert created_profile["learning_goal"] == "Academic"
    assert created_profile["other_context"] == "Prefer concise explanations"


def test_continue_update_profile_persists_to_user_store(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "session_id": "session-1",
                "question": "continue",
                "update_profile": {"other_context": "I prefer short answers"},
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.create_async_job") as mock_create_async_job, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist:
        mock_verify.return_value = {"uid": "user-1", "email": "u@example.com"}
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "session-1"
        mock_session.user_id = "user-1"
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    mock_persist.assert_called_once()


def test_continue_accepts_user_profile_alias_and_refreshes_system_prompt(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps(
            {
                "session_id": "session-1",
                "question": "continue",
                "user_profile": {"explanation_depth": "Short"},
            }
        ),
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.create_async_job") as mock_create_async_job, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist, patch("lambda_handler.get_system_prompt_from_profile") as mock_prompt:
        mock_verify.return_value = {"uid": "user-1", "email": "u@example.com"}
        mock_prompt.return_value = "refreshed-system-prompt"

        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "session-1"
        mock_session.user_id = "user-1"
        mock_session.user_profile = {"explanation_depth": "Medium"}
        mock_session.messages = [{"role": "system", "content": "old-system-prompt"}]
        mock_session_store.get.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    assert mock_session.user_profile["explanation_depth"] == "Short"
    assert mock_session.system_prompt == "refreshed-system-prompt"
    assert mock_session.messages[0]["content"] == "refreshed-system-prompt"
    mock_session_store.save.assert_called_once_with(mock_session)
    mock_persist.assert_called_once()


def test_chat_async_success():
    """Test successful async chat start."""
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({"question": "hello"}),
    }
    
    # Mock models and other deps to avoid real logic
    with patch('lambda_handler.session_store'), \
         patch('lambda_handler.get_lambda_client'), \
         patch('lambda_handler.get_jobs_table'):
        # Mock session creation
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "new-session-id"
        lambda_handler.session_store.create.return_value = mock_session
        
        response = handler(event, None)
    
    assert response["statusCode"] == 202
    body = json.loads(response["body"])
    assert "job_id" in body
    assert body["status"] == "pending"


def test_chat_accepts_gemini_model():
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({"question": "hello", "model": "gemini-3.1-pro-preview"}),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "new-session-id"
        mock_session_store.create.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    assert mock_create_async_job.call_args.kwargs["model"] == "gemini-3.1-pro-preview"


def test_chat_rejects_claude_model():
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({"question": "hello", "model": "claude-sonnet-4-6"}),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "not allowed" in body["error"]
    assert "claude-sonnet-4-6" not in body.get("allowed_models", [])
    mock_session_store.create.assert_not_called()
    mock_create_async_job.assert_not_called()


def test_continue_async_success():
    """Test successful async continue."""
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps({
            "session_id": "test-session",
            "question": "tell me more"
        }),
    }
    
    with patch('lambda_handler.session_store'), \
         patch('lambda_handler.get_lambda_client'), \
         patch('lambda_handler.get_jobs_table'):
        # Mock session retrieval — user_id must match the auth-bypass user so
        # _enforce_session_owner doesn't reject the request with a 403.
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "test-session-id"
        mock_session.user_id = "auth-bypass-user"
        mock_session.user_profile = {}
        lambda_handler.session_store.get.return_value = mock_session
        
        response = handler(event, None)
    
    assert response["statusCode"] == 202
    body = json.loads(response["body"])
    assert "job_id" in body


def test_continue_accepts_gemini_model():
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps(
            {
                "session_id": "test-session",
                "question": "tell me more",
                "model": "gemini-3.1-pro-preview",
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        mock_session = MagicMock()
        mock_session.is_hidden = False
        mock_session.id = "test-session-id"
        mock_session.user_id = "auth-bypass-user"
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_create_async_job.return_value = "job-1"

        response = handler(event, None)

    assert response["statusCode"] == 202
    assert mock_create_async_job.call_args.kwargs["model"] == "gemini-3.1-pro-preview"


def test_continue_rejects_claude_model():
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps(
            {
                "session_id": "test-session",
                "question": "tell me more",
                "model": "claude-sonnet-4-6",
            }
        ),
    }

    with patch("lambda_handler.session_store") as mock_session_store, patch(
        "lambda_handler.create_async_job"
    ) as mock_create_async_job:
        response = handler(event, None)

    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "not allowed" in body["error"]
    assert "claude-sonnet-4-6" not in body.get("allowed_models", [])
    mock_session_store.get.assert_not_called()
    mock_create_async_job.assert_not_called()


def test_get_access_returns_enabled_for_authenticated_user(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/access",
        "headers": {"Authorization": "Bearer test-token"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify:
        mock_verify.return_value = {"uid": "new-user"}

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["beta_access"] is True
    assert body["reason_code"] == "BETA_ACCESS_DISABLED"
    assert body["source"] == "global"


def test_get_access_auto_grandfathers_existing_user(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/access",
        "headers": {"Authorization": "Bearer test-token"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.grant_beta_access"
    ) as mock_grant:
        mock_verify.return_value = {"uid": "existing-user", "email": "existing@example.com"}

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["beta_access"] is True
    assert body["source"] == "global"
    mock_grant.assert_not_called()


def test_redeem_invite_success(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    monkeypatch.setenv("BETA_GATE_ENABLED", "true")
    event = {
        "httpMethod": "POST",
        "path": "/invites/redeem",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps({"token": "raw-token"}),
    }

    now = int(time.time())
    item = {
        "token_hash": lambda_handler.hash_invite_token("raw-token"),
        "invite_id": "invite-1",
        "status": "ACTIVE",
        "expires_at_epoch": now + 3600,
    }
    mock_table = MagicMock()
    mock_table.get_item.return_value = {"Item": item}
    mock_table.update_item.return_value = {}

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.get_invites_table"
    ) as mock_get_table, patch("lambda_handler.grant_beta_access") as mock_grant:
        mock_verify.return_value = {"uid": "user-1", "email": "u@example.com"}
        mock_get_table.return_value = mock_table
        mock_grant.return_value = True

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["beta_access"] is True
    assert body["invite_id"] == "invite-1"
    mock_grant.assert_called_once()


def test_redeem_invite_invalid_token(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    monkeypatch.setenv("BETA_GATE_ENABLED", "true")
    event = {
        "httpMethod": "POST",
        "path": "/invites/redeem",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps({"token": "missing-token"}),
    }

    mock_table = MagicMock()
    mock_table.get_item.return_value = {}

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.get_invites_table"
    ) as mock_get_table:
        mock_verify.return_value = {"uid": "user-1"}
        mock_get_table.return_value = mock_table

        response = handler(event, None)

    assert response["statusCode"] == 404
    body = json.loads(response["body"])
    assert body["success"] is False
    assert body["code"] == "INVITE_INVALID"


def test_redeem_invite_expired(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    monkeypatch.setenv("BETA_GATE_ENABLED", "true")
    event = {
        "httpMethod": "POST",
        "path": "/invites/redeem",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps({"token": "expired-token"}),
    }

    item = {
        "token_hash": lambda_handler.hash_invite_token("expired-token"),
        "invite_id": "invite-expired",
        "status": "ACTIVE",
        "expires_at_epoch": int(time.time()) - 10,
    }
    mock_table = MagicMock()
    mock_table.get_item.return_value = {"Item": item}
    mock_table.update_item.return_value = {}

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.get_invites_table"
    ) as mock_get_table:
        mock_verify.return_value = {"uid": "user-1"}
        mock_get_table.return_value = mock_table

        response = handler(event, None)

    assert response["statusCode"] == 410
    body = json.loads(response["body"])
    assert body["code"] == "INVITE_EXPIRED"


def test_redeem_invite_already_used_by_other_user(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    monkeypatch.setenv("BETA_GATE_ENABLED", "true")
    event = {
        "httpMethod": "POST",
        "path": "/invites/redeem",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps({"token": "used-token"}),
    }

    item = {
        "token_hash": lambda_handler.hash_invite_token("used-token"),
        "invite_id": "invite-used",
        "status": "REDEEMED",
        "expires_at_epoch": int(time.time()) + 600,
        "redeemed_by_uid": "someone-else",
    }
    mock_table = MagicMock()
    mock_table.get_item.return_value = {"Item": item}

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.get_invites_table"
    ) as mock_get_table:
        mock_verify.return_value = {"uid": "user-1"}
        mock_get_table.return_value = mock_table

        response = handler(event, None)

    assert response["statusCode"] == 409
    body = json.loads(response["body"])
    assert body["code"] == "INVITE_ALREADY_USED"


def test_redeem_invite_idempotent_for_same_user(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    monkeypatch.setenv("BETA_GATE_ENABLED", "true")
    event = {
        "httpMethod": "POST",
        "path": "/invites/redeem",
        "headers": {"Authorization": "Bearer test-token"},
        "body": json.dumps({"token": "used-token"}),
    }

    item = {
        "token_hash": lambda_handler.hash_invite_token("used-token"),
        "invite_id": "invite-used",
        "status": "REDEEMED",
        "expires_at_epoch": int(time.time()) + 600,
        "redeemed_by_uid": "user-1",
    }
    mock_table = MagicMock()
    mock_table.get_item.return_value = {"Item": item}

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.get_invites_table"
    ) as mock_get_table, patch("lambda_handler.grant_beta_access") as mock_grant:
        mock_verify.return_value = {"uid": "user-1", "email": "user@example.com"}
        mock_get_table.return_value = mock_table
        mock_grant.return_value = True

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["beta_access"] is True
    mock_grant.assert_called_once()


def test_beta_gate_disabled_allows_protected_route(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/tools",
        "headers": {"Authorization": "Bearer test-token"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify:
        mock_verify.return_value = {"uid": "new-user"}

        response = handler(event, None)

    assert response["statusCode"] == 200


def test_beta_gate_allows_route_with_beta_claim(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    monkeypatch.setenv("BETA_GATE_ENABLED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/tools",
        "headers": {"Authorization": "Bearer test-token"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify:
        mock_verify.return_value = {"uid": "user-1", "beta_access": True}
        response = handler(event, None)

    assert response["statusCode"] == 200


def test_beta_gate_allows_route_with_metadata_access(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    monkeypatch.setenv("BETA_GATE_ENABLED", "true")
    event = {
        "httpMethod": "GET",
        "path": "/tools",
        "headers": {"Authorization": "Bearer test-token"},
    }

    with patch("lambda_handler._verify_firebase_token") as mock_verify, patch(
        "lambda_handler.user_store"
    ) as mock_user_store:
        mock_verify.return_value = {"uid": "user-1"}
        existing_user = MagicMock()
        existing_user.metadata = {"beta_access": True}
        mock_user_store.get.return_value = existing_user

        response = handler(event, None)

    assert response["statusCode"] == 200


def test_claim_set_failure_keeps_db_beta_access():
    mock_user_store = MagicMock()
    mock_existing = MagicMock()
    mock_existing.metadata = {}
    mock_existing.email = ""
    mock_user_store.get.return_value = mock_existing

    with patch("lambda_handler.user_store", mock_user_store), patch(
        "lambda_handler._set_beta_custom_claim"
    ) as mock_set_claim:
        mock_set_claim.return_value = False
        granted = lambda_handler.grant_beta_access(
            user_id="user-1",
            email="user@example.com",
            reason="invite_redeem",
            invite_id="invite-123",
        )

    assert granted is True
    assert mock_existing.metadata["beta_access"] is True


def test_waitlist_signup_public_without_auth(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")

    event = {
        "httpMethod": "POST",
        "path": "/waitlist",
        "headers": {
            "User-Agent": "Mozilla/5.0 Test Browser",
            "X-Forwarded-For": "203.0.113.99, 70.41.3.18",
            "Origin": "https://fpai.reunifylabs.com",
            "Referer": "https://fpai.reunifylabs.com/about",
        },
        "requestContext": {
            "requestId": "req-123",
        },
        "body": json.dumps(
            {
                "name": "Test User",
                "email": "test@example.com",
                "field": "Computer Science",
                "is_student": True,
                "source": "about-page",
                "page_path": "/about",
            }
        ),
    }

    with patch("lambda_handler.get_waitlist_table") as mock_get_table:
        response = handler(event, None)

    assert response["statusCode"] == 410
    body = json.loads(response["body"])
    assert body["success"] is False
    assert body["code"] == "WAITLIST_CLOSED"
    mock_get_table.assert_not_called()


def test_waitlist_signup_rejects_invalid_email(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "true")

    event = {
        "httpMethod": "POST",
        "path": "/waitlist",
        "body": json.dumps(
            {
                "name": "Test User",
                "email": "not-an-email",
                "field": "Physics",
                "is_student": False,
            }
        ),
    }

    with patch("lambda_handler.get_waitlist_table") as mock_get_table:
        response = handler(event, None)

    assert response["statusCode"] == 410
    body = json.loads(response["body"])
    assert body["success"] is False
    assert body["code"] == "WAITLIST_CLOSED"
    mock_get_table.assert_not_called()


def test_documents_download_inline_pdf_forces_pdf_content_type():
    event = {
        "queryStringParameters": {
            "s3_key": "uploads/user-1/example.pdf",
            "s3_bucket": "assets-bucket",
            "name": "example.pdf",
            "type": "application/octet-stream",
            "disposition": "inline",
        }
    }

    mock_s3 = MagicMock()
    mock_s3.generate_presigned_url.return_value = "https://example.com/presigned.pdf"

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user"
    ) as mock_belongs, patch("lambda_handler.boto3.client") as mock_client:
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        mock_belongs.return_value = True
        mock_client.return_value = mock_s3

        response = lambda_handler.handle_get_document_download_url(event)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["download_url"] == "https://example.com/presigned.pdf"

    args, kwargs = mock_s3.generate_presigned_url.call_args
    assert args[0] == "get_object"
    assert kwargs["Params"]["ResponseContentType"] == "application/pdf"
    assert kwargs["Params"]["ResponseContentDisposition"].startswith("inline;")


def test_documents_download_uses_filename_mime_when_type_missing():
    event = {
        "queryStringParameters": {
            "s3_key": "uploads/user-1/data.csv",
            "s3_bucket": "assets-bucket",
            "name": "data.csv",
            "disposition": "attachment",
        }
    }

    mock_s3 = MagicMock()
    mock_s3.generate_presigned_url.return_value = "https://example.com/presigned.csv"

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user"
    ) as mock_belongs, patch("lambda_handler.boto3.client") as mock_client:
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        mock_belongs.return_value = True
        mock_client.return_value = mock_s3

        response = lambda_handler.handle_get_document_download_url(event)

    assert response["statusCode"] == 200
    args, kwargs = mock_s3.generate_presigned_url.call_args
    assert args[0] == "get_object"
    assert kwargs["Params"]["ResponseContentType"] == "text/csv"


def test_documents_download_allows_legacy_key_when_attached_to_owned_session():
    event = {
        "queryStringParameters": {
            "s3_key": "legacy/user-1/old-file.pdf",
            "s3_bucket": "assets-bucket",
            "session_id": "sess-1",
            "name": "old-file.pdf",
            "disposition": "inline",
        }
    }

    owned_session = types.SimpleNamespace(
        user_id="user-1",
        messages=[
            {
                "role": "user",
                "attachments": [
                    {
                        "s3_key": "legacy/user-1/old-file.pdf",
                        "s3_bucket": "assets-bucket",
                    }
                ],
            }
        ],
    )
    mock_s3 = MagicMock()
    mock_s3.generate_presigned_url.return_value = "https://example.com/legacy.pdf"

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user"
    ) as mock_belongs, patch("lambda_handler.session_store.get") as mock_session_get, patch(
        "lambda_handler.boto3.client"
    ) as mock_client:
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        mock_belongs.return_value = False
        mock_session_get.return_value = owned_session
        mock_client.return_value = mock_s3

        response = lambda_handler.handle_get_document_download_url(event)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["download_url"] == "https://example.com/legacy.pdf"


def test_documents_download_uses_assets_bucket_when_bucket_missing(monkeypatch):
    monkeypatch.setenv("ASSETS_BUCKET", "assets-bucket")
    event = {
        "queryStringParameters": {
            "s3_key": "uploads/user-1/data.csv",
            "name": "data.csv",
            "disposition": "attachment",
        }
    }

    mock_s3 = MagicMock()
    mock_s3.generate_presigned_url.return_value = "https://example.com/presigned.csv"

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user"
    ) as mock_belongs, patch("lambda_handler.boto3.client") as mock_client:
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        mock_belongs.return_value = True
        mock_client.return_value = mock_s3

        response = lambda_handler.handle_get_document_download_url(event)

    assert response["statusCode"] == 200
    args, kwargs = mock_s3.generate_presigned_url.call_args
    assert args[0] == "get_object"
    assert kwargs["Params"]["Bucket"] == "assets-bucket"


def test_documents_download_normalizes_s3_url_key(monkeypatch):
    monkeypatch.setenv("ASSETS_BUCKET", "assets-bucket")
    event = {
        "queryStringParameters": {
            "s3_key": "s3://assets-bucket/uploads/user-1/file.pdf",
            "name": "file.pdf",
            "disposition": "inline",
        }
    }

    mock_s3 = MagicMock()
    mock_s3.generate_presigned_url.return_value = "https://example.com/presigned.pdf"

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user"
    ) as mock_belongs, patch("lambda_handler.boto3.client") as mock_client:
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        mock_belongs.return_value = True
        mock_client.return_value = mock_s3

        response = lambda_handler.handle_get_document_download_url(event)

    assert response["statusCode"] == 200
    _, kwargs = mock_s3.generate_presigned_url.call_args
    assert kwargs["Params"]["Bucket"] == "assets-bucket"
    assert kwargs["Params"]["Key"] == "uploads/user-1/file.pdf"


def test_documents_download_prefers_session_attachment_bucket():
    event = {
        "queryStringParameters": {
            "s3_key": "legacy/file.pdf",
            "s3_bucket": "wrong-bucket",
            "session_id": "sess-1",
            "name": "file.pdf",
            "disposition": "inline",
        }
    }
    owned_session = types.SimpleNamespace(
        user_id="user-1",
        messages=[{"role": "user", "attachments": [{"s3_key": "legacy/file.pdf", "s3_bucket": "correct-bucket"}]}],
    )
    mock_s3 = MagicMock()
    mock_s3.generate_presigned_url.return_value = "https://example.com/presigned.pdf"

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user"
    ) as mock_belongs, patch("lambda_handler.session_store.get") as mock_session_get, patch(
        "lambda_handler.boto3.client"
    ) as mock_client:
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        mock_belongs.return_value = False
        mock_session_get.return_value = owned_session
        mock_client.return_value = mock_s3

        response = lambda_handler.handle_get_document_download_url(event)

    assert response["statusCode"] == 200
    _, kwargs = mock_s3.generate_presigned_url.call_args
    assert kwargs["Params"]["Bucket"] == "correct-bucket"


def test_documents_download_returns_410_when_document_tombstoned():
    event = {
        "queryStringParameters": {
            "s3_key": "uploads/user-1/example.pdf",
            "s3_bucket": "assets-bucket",
            "name": "example.pdf",
        }
    }

    with patch("lambda_handler._get_authenticated_user") as mock_auth, patch(
        "lambda_handler._upload_key_belongs_to_user", return_value=True
    ), patch("lambda_handler._is_document_tombstoned", return_value=True):
        mock_auth.return_value = lambda_handler.AuthenticatedUser(user_id="user-1")
        response = lambda_handler.handle_get_document_download_url(event)

    assert response["statusCode"] == 410
    body = json.loads(response["body"])
    assert body["success"] is False
    assert "deleted" in body["error"].lower()


def test_frontend_events_ingestion_accepts_valid_batch(monkeypatch):
    monkeypatch.setenv("FRONTEND_EVENTS_TABLE", "fpai-frontend-events-test")
    lambda_handler._frontend_events_table = None
    mock_table = MagicMock()

    event = {
        "httpMethod": "POST",
        "path": "/events/frontend",
        "body": json.dumps(
            {
                "events": [
                    {
                        "name": "navigation.page_view",
                        "occurred_at": "2026-03-04T10:00:00Z",
                        "page_path": "/app",
                        "surface": "app_shell",
                        "props": {"source": "sidebar"},
                    },
                    {
                        "name": "chat.send_succeeded",
                        "occurred_at": "2026-03-04T10:00:01Z",
                        "session_id": "sess-1",
                        "duration_ms": 4200,
                        "outcome": "success",
                    },
                ]
            }
        ),
    }

    with patch("lambda_handler.get_frontend_events_table", return_value=mock_table):
        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["accepted"] == 2
    assert body["rejected"] == 0
    assert mock_table.put_item.call_count == 2


def test_frontend_events_ingestion_rejects_unknown_event_name(monkeypatch):
    monkeypatch.setenv("FRONTEND_EVENTS_TABLE", "fpai-frontend-events-test")
    lambda_handler._frontend_events_table = None
    mock_table = MagicMock()

    event = {
        "httpMethod": "POST",
        "path": "/events/frontend",
        "body": json.dumps(
            {
                "events": [
                    {
                        "name": "navigation.page_view",
                        "occurred_at": "2026-03-04T10:00:00Z",
                    },
                    {
                        "name": "unknown.event",
                        "occurred_at": "2026-03-04T10:00:01Z",
                    },
                ]
            }
        ),
    }

    with patch("lambda_handler.get_frontend_events_table", return_value=mock_table):
        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is False
    assert body["accepted"] == 1
    assert body["rejected"] == 1
    assert any(err.get("code") == "unknown_event_name" for err in body.get("errors", []))
