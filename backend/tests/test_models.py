"""
Unit tests for data models.
"""


import json
from unittest.mock import MagicMock

from botocore.exceptions import ClientError
from models import Block, Session, SessionStore


def test_block_creation():
    """Test creating a block."""
    block = Block(content="Hello", block_type="text")
    assert block.content == "Hello"
    assert block.block_type == "text"
    assert block.id is not None
    assert block.created_at is not None
    assert isinstance(block.subblocks, list)
    assert len(block.subblocks) == 0


def test_block_subblocks():
    """Test adding subblocks."""
    parent = Block(content="Parent")
    child = Block(content="Child")
    
    parent.add_subblock(child)
    
    assert len(parent.subblocks) == 1
    assert parent.subblocks[0] == child
    assert parent.subblocks[0].content == "Child"


def test_block_serialization():
    """Test block to/from dict."""
    block = Block(content="Test", metadata={"key": "value"})
    sub = Block(content="Sub")
    block.add_subblock(sub)
    
    data = block.to_dict()
    assert data["content"] == "Test"
    assert data["metadata"]["key"] == "value"
    assert len(data["subblocks"]) == 1
    assert data["subblocks"][0]["content"] == "Sub"
    
    restored = Block.from_dict(data)
    assert restored.id == block.id
    assert restored.content == block.content
    assert restored.subblocks[0].content == sub.content


def test_session_creation():
    """Test creating a session."""
    session = Session()
    assert session.id is not None
    assert len(session.messages) == 0
    assert len(session.blocks) == 0


def test_session_messages():
    """Test adding messages to session."""
    session = Session()
    
    session.add_user_message("Hi")
    assert len(session.messages) == 1
    assert session.messages[0]["role"] == "user"
    assert session.messages[0]["content"] == "Hi"
    
    session.add_assistant_message("Hello")
    assert len(session.messages) == 2
    assert session.messages[1]["role"] == "assistant"
    assert session.messages[1]["content"] == "Hello"
    
    session.add_tool_result("call_123", "result")
    assert len(session.messages) == 3
    assert session.messages[2]["role"] == "tool"
    assert session.messages[2]["tool_call_id"] == "call_123"


def test_session_blocks():
    """Test adding blocks to session."""
    session = Session()
    block = Block(content="Response")
    
    session.add_block(block)
    assert len(session.blocks) == 1
    assert session.blocks[0] == block


def test_session_serialization():
    """Test session to/from dict."""
    session = Session()
    session.add_user_message("Query")
    block = Block(content="Answer")
    session.add_block(block)
    
    data = session.to_dict()
    assert len(data["messages"]) == 1
    assert len(data["blocks"]) == 1
    
    restored = Session.from_dict(data)
    assert restored.id == session.id
    assert len(restored.messages) == 1
    assert len(restored.blocks) == 1
    assert restored.blocks[0].content == "Answer"


def test_session_analysis_records_roundtrip():
    session = Session()
    session.analysis_records = [
        {
            "analysis_id": "analysis_1",
            "source_block_id": "block_1",
            "component_type": "table",
            "action": "analyze",
            "content": "Interpretation",
            "updated_at": "2026-03-05T00:00:00Z",
        }
    ]

    restored = Session.from_dict(session.to_dict())
    assert len(restored.analysis_records) == 1
    assert restored.analysis_records[0]["analysis_id"] == "analysis_1"
    assert restored.analysis_records[0]["component_type"] == "table"


def test_session_item_change_records_roundtrip():
    session = Session()
    session.item_change_records = [
        {
            "change_id": "change_1",
            "event_type": "component_edit",
            "action": "replace",
            "source_block_id": "block_1",
            "target_block_id": "block_1",
            "component_type": "table",
            "update_mode": "replace",
            "instruction": "Convert to bar chart",
            "updated_at": "2026-03-05T00:00:00Z",
        }
    ]

    restored = Session.from_dict(session.to_dict())
    assert len(restored.item_change_records) == 1
    assert restored.item_change_records[0]["change_id"] == "change_1"
    assert restored.item_change_records[0]["event_type"] == "component_edit"
    assert restored.item_change_records[0]["action"] == "replace"


def test_session_store(monkeypatch):
    """Test session store operations."""
    monkeypatch.delenv("SESSIONS_TABLE", raising=False)
    store = SessionStore()
    
    # Create
    session = store.create(system_message="Sys", owner_user_id="user-1")
    assert session.user_id == "user-1"
    assert session.id in store.list_all()
    assert len(session.messages) == 1
    assert session.messages[0]["role"] == "system"
    
    # Get
    retrieved = store.get(session.id)
    assert retrieved == session
    
    # Save (update)
    session.add_user_message("New")
    store.save(session)
    assert len(store.get(session.id).messages) == 2
    
    # Delete (soft)
    assert store.delete(session.id) is True
    assert store.get(session.id).is_hidden is True
    assert session.id not in [s["id"] for s in store.list_by_user(session.user_id)["sessions"]]
    assert store.delete("nonexistent") is False


def test_session_store_get_hydrates_openai_vector_store_id():
    store = SessionStore()
    store.table = MagicMock()
    store.items_table = None
    store.table.get_item.return_value = {
        "Item": {
            "id": "session-1",
            "created_at": "2026-02-26T00:00:00",
            "updated_at": "2026-02-26T00:00:01",
            "openai_vector_store_id": "vs_123",
        }
    }

    session = store.get("session-1")
    assert session is not None
    assert session.openai_vector_store_id == "vs_123"


def test_session_store_list_by_user_falls_back_when_v2_index_missing():
    store = SessionStore()
    store.table = MagicMock()
    store.items_table = None

    missing_v2_index = ClientError(
        {
            "Error": {
                "Code": "ValidationException",
                "Message": "The table does not have the specified index: owner_user_id-updated_at-index-v2",
            }
        },
        "Query",
    )
    store.table.query.side_effect = [
        missing_v2_index,
        {
            "Items": [
                {
                    "id": "session-1",
                    "title": "Session 1",
                    "created_at": "2026-03-03T00:00:00",
                    "updated_at": "2026-03-03T00:00:01",
                    "owner_user_id": "user-1",
                }
            ]
        },
    ]
    store.table.get_item.return_value = {
        "Item": {
            "id": "session-1",
            "title": "Session 1",
            "created_at": "2026-03-03T00:00:00",
            "updated_at": "2026-03-03T00:00:01",
            "owner_user_id": "user-1",
            "is_hidden": False,
        }
    }

    result = store.list_by_user("user-1", limit=1)

    assert [session["id"] for session in result["sessions"]] == ["session-1"]
    assert result["next_cursor"] is None
    assert store.table.query.call_args_list[0].kwargs["IndexName"] == "owner_user_id-updated_at-index-v2"
    assert store.table.query.call_args_list[1].kwargs["IndexName"] == "owner_user_id-updated_at-index"


def test_session_usage_tracking_aggregates_and_upserts_by_request_id():
    session = Session()

    session.record_generation_usage(
        {
            "request_id": "req-1",
            "llm_calls": 2,
            "usage": {
                "input_tokens": 100,
                "cached_input_tokens": 10,
                "output_tokens": 20,
                "reasoning_tokens": 5,
                "total_tokens": 120,
            },
        }
    )

    session.record_generation_usage(
        {
            "request_id": "req-2",
            "llm_calls": 1,
            "usage": {
                "input_tokens": 50,
                "cached_input_tokens": 0,
                "output_tokens": 10,
                "reasoning_tokens": 2,
                "total_tokens": 60,
            },
        }
    )

    # Upsert req-1 with a corrected value.
    session.record_generation_usage(
        {
            "request_id": "req-1",
            "llm_calls": 3,
            "usage": {
                "input_tokens": 120,
                "cached_input_tokens": 12,
                "output_tokens": 25,
                "reasoning_tokens": 6,
                "total_tokens": 145,
            },
        }
    )

    usage = session.to_dict()["usage"]
    assert len(usage["requests"]) == 2
    assert usage["totals"]["generation_requests"] == 2
    assert usage["totals"]["llm_calls"] == 4
    assert usage["totals"]["input_tokens"] == 170
    assert usage["totals"]["total_tokens"] == 205


def test_session_store_get_upserts_repeated_block_ids_without_duplicates():
    store = SessionStore()
    store.table = MagicMock()
    store.items_table = MagicMock()

    store.table.get_item.return_value = {
        "Item": {
            "id": "session-1",
            "created_at": "2026-03-04T00:00:00",
            "updated_at": "2026-03-04T00:00:01",
            "system_prompt": "SYS",
            "user_profile": "{}",
        }
    }
    store.items_table.query.return_value = {
        "Items": [
            {
                "session_id": "session-1",
                "sk": "EVT#001#job-1",
                "messages_json": "[]",
                "block_json": json.dumps(
                    {
                        "id": "b1",
                        "content": "Original root",
                        "block_type": "text",
                        "subblocks": [],
                        "metadata": {},
                        "created_at": "2026-03-04T00:00:00",
                    }
                ),
                "parent_block_id": "",
            },
            {
                "session_id": "session-1",
                "sk": "EVT#002#job-2",
                "messages_json": "[]",
                "block_json": json.dumps(
                    {
                        "id": "child-1",
                        "content": "Child node",
                        "block_type": "text",
                        "subblocks": [],
                        "metadata": {},
                        "created_at": "2026-03-04T00:00:02",
                    }
                ),
                "parent_block_id": "b1",
            },
            {
                "session_id": "session-1",
                "sk": "EVT#003#job-3",
                "messages_json": "[]",
                "block_json": json.dumps(
                    {
                        "id": "b1",
                        "content": "Updated root",
                        "block_type": "text",
                        "subblocks": [],
                        "metadata": {"replaced_block_id": "b1"},
                        "created_at": "2026-03-04T00:00:03",
                    }
                ),
                "parent_block_id": "",
            },
        ]
    }

    session = store.get("session-1")
    assert session is not None
    assert len(session.blocks) == 1
    assert session.blocks[0].id == "b1"
    assert session.blocks[0].content == "Updated root"
    assert len(session.blocks[0].subblocks) == 1
    assert session.blocks[0].subblocks[0].id == "child-1"
