import json
import base64
import time
from unittest.mock import patch, MagicMock
from lambda_handler import handler

def test_get_job_missing_id():
    """Test get_job with missing ID."""
    event = {
        "httpMethod": "GET",
        "path": "/jobs/none", # Path must not be /
        "resource": "/jobs/{job_id}",
        "pathParameters": {}
    }
    response = handler(event, None)
    assert response["statusCode"] == 400
    assert "Missing job_id" in response["body"]

def test_get_job_not_found():
    """Test get_job when job does not exist."""
    event = {
        "httpMethod": "GET",
        "path": "/jobs/nonexistent",
        "resource": "/jobs/{job_id}",
        "pathParameters": {"job_id": "nonexistent"}
    }
    
    with patch('lambda_handler.get_jobs_table') as mock_get_table:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {} # No Item key
        mock_get_table.return_value = mock_table
        
        response = handler(event, None)
        
    assert response["statusCode"] == 404
    assert "Job not found" in response["body"]

def test_get_job_success():
    """Test getting a completed job."""
    event = {
        "httpMethod": "GET",
        "path": "/jobs/job-123",
        "resource": "/jobs/{job_id}",
        "pathParameters": {"job_id": "job-123"}
    }
    
    result_data = {"success": True, "result": "awesome"}
    
    with patch('lambda_handler.get_jobs_table') as mock_get_table:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-123",
                "status": "COMPLETED",
                "result": json.dumps(result_data),
                "created_at": "2026-02-09T12:00:00Z"
            }
        }
        mock_get_table.return_value = mock_table
        
        response = handler(event, None)
        
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["job_id"] == "job-123"
    assert body["status"] == "COMPLETED"
    assert body["result"] == result_data


def test_get_job_events_success():
    """Test streaming events endpoint with done event."""
    event = {
        "httpMethod": "GET",
        "path": "/jobs/job-123/events",
        "resource": "/jobs/{job_id}/events",
        "pathParameters": {"job_id": "job-123"},
        "queryStringParameters": {"after": "", "limit": "100", "wait_ms": "1"},
    }

    with patch.dict("os.environ", {"ENABLE_JOB_EVENT_STREAMING": "true"}), patch(
        "lambda_handler.get_jobs_table"
    ) as mock_get_jobs_table, patch("lambda_handler.get_job_events_table") as mock_get_events_table:
        jobs_table = MagicMock()
        jobs_table.get_item.return_value = {
            "Item": {
                "id": "job-123",
                "owner_user_id": "auth-bypass-user",
                "status": "PROCESSING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_jobs_table.return_value = jobs_table

        events_table = MagicMock()
        events_table.query.return_value = {
            "Items": [
                {
                    "job_id": "job-123",
                    "event_id": "EVT#1730000000123#000001",
                    "type": "answer_delta",
                    "delta": "Hello ",
                    "created_at": "2026-02-22T12:00:00.000Z",
                },
                {
                    "job_id": "job-123",
                    "event_id": "EVT#1730000000456#000002",
                    "type": "done",
                    "created_at": "2026-02-22T12:00:01.000Z",
                },
            ]
        }
        mock_get_events_table.return_value = events_table

        response = handler(event, None)

    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["success"] is True
    assert body["job_id"] == "job-123"
    assert body["done"] is True
    assert body["events"][0]["type"] == "answer_delta"
    assert body["events"][-1]["type"] == "done"


def test_get_job_events_disabled():
    event = {
        "httpMethod": "GET",
        "path": "/jobs/job-123/events",
        "resource": "/jobs/{job_id}/events",
        "pathParameters": {"job_id": "job-123"},
    }

    with patch.dict("os.environ", {"ENABLE_JOB_EVENT_STREAMING": "false"}):
        response = handler(event, None)

    assert response["statusCode"] == 503

def test_process_async_job_logic():
    """Test the process_async_job worker function."""
    from lambda_handler import process_async_job
    
    event = {
        "job_id": "job-123",
        "session_id": "sess-456",
        "user_message": "test",
        "model": "test-model"
    }
    
    with patch('lambda_handler.get_jobs_table') as mock_get_table, \
         patch('lambda_handler.session_store') as mock_session_store, \
         patch('lambda_handler.run_agent_with_session') as mock_run_agent:
        
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-123",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table
        
        mock_session = MagicMock()
        mock_session.id = "sess-456"
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        # Avoid tripping the idempotency fast-path via MagicMock truthiness.
        mock_session_store.items_table = None
        mock_session_store.table = None
        
        mock_block = MagicMock()
        mock_block.to_dict.return_value = {"content": "response"}
        mock_run_agent.return_value = mock_block
        
        # Execute
        process_async_job(event)
        
        # Verify status updates
        assert mock_table.update_item.call_count >= 2
        # Check first call was PROCESSING
        # Instead of call_args_list which might be complex with MagicMock defaults,
        # we just check if it was called.
        mock_table.update_item.assert_any_call(
            Key={"id": "job-123"},
            UpdateExpression="SET #s = :s",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":s": "PROCESSING"}
        )


def test_process_async_job_emits_done_event_when_streaming_enabled():
    from lambda_handler import process_async_job

    event = {
        "job_id": "job-stream-1",
        "session_id": "sess-456",
        "user_message": "test",
        "model": "test-model",
    }

    with patch.dict("os.environ", {"ENABLE_JOB_EVENT_STREAMING": "true"}), patch(
        "lambda_handler.get_jobs_table"
    ) as mock_get_table, patch("lambda_handler.get_job_events_table") as mock_get_events_table, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.run_agent_with_session") as mock_run_agent:
        mock_jobs_table = MagicMock()
        mock_jobs_table.get_item.return_value = {
            "Item": {
                "id": "job-stream-1",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
                "expiration_time": int(time.time()) + 3600,
            }
        }
        mock_get_table.return_value = mock_jobs_table

        mock_events_table = MagicMock()
        mock_get_events_table.return_value = mock_events_table

        mock_session = MagicMock()
        mock_session.id = "sess-456"
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_session_store.items_table = None
        mock_session_store.table = None

        mock_block = MagicMock()
        mock_block.to_dict.return_value = {"content": "response"}
        mock_run_agent.return_value = mock_block

        process_async_job(event)

    emitted_types = [call.kwargs["Item"]["type"] for call in mock_events_table.put_item.call_args_list]
    assert "done" in emitted_types


def test_process_async_job_forwards_image_files_to_agent():
    """Image files should be forwarded for multimodal input while text files are inlined."""
    from lambda_handler import process_async_job

    event = {
        "job_id": "job-456",
        "session_id": "sess-456",
        "user_message": "Describe this screenshot",
        "model": "test-model",
        "files": [
            {
                "name": "notes.txt",
                "type": "text/plain",
                "content": base64.b64encode(b"important note").decode("ascii"),
            },
            {
                "name": "chart.png",
                "type": "image/png",
                "content": base64.b64encode(b"fake-png").decode("ascii"),
            },
            {
                "name": "archive.zip",
                "type": "application/zip",
                "content": base64.b64encode(b"zip-bytes").decode("ascii"),
            },
        ],
    }

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.run_agent_with_session") as mock_run_agent:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-456",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table

        mock_session = MagicMock()
        mock_session.id = "sess-456"
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_session_store.items_table = None
        mock_session_store.table = None

        mock_block = MagicMock()
        mock_block.to_dict.return_value = {"content": "response"}
        mock_run_agent.return_value = mock_block

        process_async_job(event)

    call_kwargs = mock_run_agent.call_args.kwargs
    assert "[Attached file: notes.txt]" in call_kwargs["user_message"]
    assert "important note" in call_kwargs["user_message"]
    assert "[Attached image: chart.png]" in call_kwargs["user_message"]
    assert call_kwargs["files"] == [
        {
            "name": "chart.png",
            "type": "image/png",
            "content": base64.b64encode(b"fake-png").decode("ascii"),
        }
    ]


def test_process_async_job_reuses_prepared_uploads_without_reindexing():
    from lambda_handler import process_async_job

    event = {
        "job_id": "job-prepared-1",
        "session_id": "sess-456",
        "user_message": "summarize the prepared document",
        "model": "test-model",
        "prepared_uploads": [
            {
                "name": "prepared.pdf",
                "type": "application/pdf",
                "s3_key": "uploads/auth-bypass-user/u1/prepared.pdf",
                "s3_bucket": "bucket-1",
                "size_bytes": 1024,
                "file_search_file_id": "file_prepared_1",
                "prepared": True,
            }
        ],
    }

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.run_agent_with_session") as mock_run_agent:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-prepared-1",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table

        mock_session = MagicMock()
        mock_session.id = "sess-456"
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_session_store.items_table = None
        mock_session_store.table = None

        mock_block = MagicMock()
        mock_block.to_dict.return_value = {"content": "response"}
        mock_run_agent.return_value = mock_block

        process_async_job(event)

    call_kwargs = mock_run_agent.call_args.kwargs
    assert call_kwargs["searchable_files"] == []
    assert "[Attached file: prepared.pdf]" in call_kwargs["user_message"]
    attachment_metadata = call_kwargs["attachment_metadata"]
    assert attachment_metadata[0]["index_status"] == "indexed"
    assert attachment_metadata[0]["file_search_file_id"] == "file_prepared_1"


def test_process_async_job_forwards_web_search_flag_to_agent():
    """When web_search is enabled in the async payload, agent call should receive it."""
    from lambda_handler import process_async_job

    event = {
        "job_id": "job-789",
        "session_id": "sess-456",
        "user_message": "latest AI news",
        "model": "test-model",
        "web_search": True,
    }

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.run_agent_with_session") as mock_run_agent, patch(
        "lambda_handler._persist_user_profile"
    ) as mock_persist:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-789",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table

        mock_session = MagicMock()
        mock_session.id = "sess-456"
        mock_session.user_profile = {"other_context": "Prefers concise answers"}
        mock_session_store.get.return_value = mock_session
        mock_session_store.items_table = None
        mock_session_store.table = None

        mock_block = MagicMock()
        mock_block.to_dict.return_value = {"content": "response"}
        mock_run_agent.return_value = mock_block

        process_async_job(event)

    assert mock_run_agent.call_args.kwargs["web_search"] is True
    mock_persist.assert_called_once()


def test_process_async_job_forwards_gemini_model_to_agent():
    """Gemini model value should pass through unchanged to the agent worker."""
    from lambda_handler import process_async_job

    event = {
        "job_id": "job-gemini-1",
        "session_id": "sess-456",
        "user_message": "summarize my docs",
        "model": "gemini-3.1-pro-preview",
    }

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.run_agent_with_session") as mock_run_agent:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-gemini-1",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table

        mock_session = MagicMock()
        mock_session.id = "sess-456"
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_session_store.items_table = None
        mock_session_store.table = None

        mock_block = MagicMock()
        mock_block.to_dict.return_value = {"content": "response"}
        mock_run_agent.return_value = mock_block

        process_async_job(event)

    assert mock_run_agent.call_args.kwargs["model"] == "gemini-3.1-pro-preview"


def test_process_async_job_marks_oversized_attachment_as_skipped(monkeypatch):
    """Oversized files should be marked skipped_oversize before agent call."""
    from lambda_handler import process_async_job
    import lambda_handler

    monkeypatch.setattr(lambda_handler, "_MAX_FILE_BYTES", 4)
    payload = base64.b64encode(b"oversized-bytes").decode("ascii")
    event = {
        "job_id": "job-oversize",
        "session_id": "sess-456",
        "user_message": "analyze attachment",
        "model": "test-model",
        "files": [
            {
                "name": "archive.zip",
                "type": "application/zip",
                "content": payload,
            }
        ],
    }

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_session_store, patch("lambda_handler.run_agent_with_session") as mock_run_agent:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-oversize",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table

        mock_session = MagicMock()
        mock_session.id = "sess-456"
        mock_session.user_profile = {}
        mock_session_store.get.return_value = mock_session
        mock_session_store.items_table = None
        mock_session_store.table = None

        mock_block = MagicMock()
        mock_block.to_dict.return_value = {"content": "response"}
        mock_run_agent.return_value = mock_block

        process_async_job(event)

    attachment_metadata = mock_run_agent.call_args.kwargs.get("attachment_metadata")
    assert isinstance(attachment_metadata, list)
    assert attachment_metadata[0]["index_status"] == "skipped_oversize"
