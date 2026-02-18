from unittest.mock import MagicMock, patch


def test_run_agent_with_session_does_not_persist_root_block_when_disabled():
    """Subblocks should not be duplicated as root blocks."""
    from agent import run_agent_with_session
    from models import Session

    session = Session()

    with patch("agent.openai_chat") as mock_chat:
        mock_chat.return_value = {"content": "hello", "tool_calls": None}
        block = run_agent_with_session(
            session=session,
            user_message="hi",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=False,
        )

    assert block.content == "hello"
    assert len(session.blocks) == 0
    # Session messages still record the interaction.
    assert [m.get("role") for m in session.messages] == ["user", "assistant"]


def test_run_agent_with_session_persists_reasoning_summary_in_block_metadata():
    """Reasoning summary should be stored for frontend thinking display."""
    from agent import run_agent_with_session
    from models import Session

    session = Session()

    with patch("agent.openai_chat") as mock_chat:
        mock_chat.return_value = {
            "content": "hello",
            "tool_calls": None,
            "reasoning": "I checked two approaches and picked the simpler one.",
        }
        block = run_agent_with_session(
            session=session,
            user_message="hi",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert block.content == "hello"
    assert block.metadata.get("thinking") == "I checked two approaches and picked the simpler one."


def test_run_agent_with_session_marks_clarification_responses():
    """Clarification-style responses should be labeled for frontend flow control."""
    from agent import run_agent_with_session
    from models import Session

    session = Session()

    with patch("agent.openai_chat") as mock_chat:
        mock_chat.return_value = {
            "content": "Could you clarify your current background with this topic?",
            "tool_calls": None,
        }
        block = run_agent_with_session(
            session=session,
            user_message="Help",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert block.metadata.get("response_kind") == "clarification"


def test_run_agent_with_session_forces_onboarding_clarification_without_memory():
    """First turn with empty profile should capture context before teaching."""
    from agent import run_agent_with_session
    from models import Session

    session = Session(system_prompt="You are a tutor.", user_profile={})

    with patch("agent.openai_chat") as mock_chat:
        mock_chat.return_value = {
            "content": "What is your background with this topic, and what are you using it for?",
            "tool_calls": None,
        }
        block = run_agent_with_session(
            session=session,
            user_message="How do computers work?",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    first_call = mock_chat.call_args
    messages = first_call.args[0]
    assert first_call.kwargs.get("tool_choice") == "none"
    assert any(
        isinstance(msg, dict)
        and msg.get("role") == "system"
        and "ONBOARDING CONTEXT CAPTURE" in str(msg.get("content", ""))
        for msg in messages
    )
    assert block.metadata.get("response_kind") == "clarification"


def test_run_agent_with_session_skips_onboarding_when_profile_exists():
    """Meaningful stored profile should skip first-turn onboarding clarification forcing."""
    from agent import run_agent_with_session
    from models import Session

    session = Session(system_prompt="You are a tutor.", user_profile={"knowledge_level": "Advanced"})

    with patch("agent.openai_chat") as mock_chat:
        mock_chat.return_value = {"content": "Direct answer", "tool_calls": None}
        run_agent_with_session(
            session=session,
            user_message="How do computers work?",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    first_call = mock_chat.call_args
    messages = first_call.args[0]
    tool_choice = first_call.kwargs.get("tool_choice")
    assert isinstance(tool_choice, dict)
    assert tool_choice.get("name") == "search_wiki_images"
    assert not any(
        isinstance(msg, dict)
        and msg.get("role") == "system"
        and "ONBOARDING CONTEXT CAPTURE" in str(msg.get("content", ""))
        for msg in messages
    )


def test_process_async_job_drilldown_persists_event_with_parent_block_id():
    """Drill-down via parent_block_id should be recorded as an event with parent_block_id."""
    from lambda_handler import process_async_job
    from models import Block, Session

    session = Session()
    parent = Block(content="Parent")
    session.add_block(parent)

    event = {
        "job_id": "job-123",
        "session_id": session.id,
        "user_message": "child question",
        "model": "test-model",
        "parent_block_id": parent.id,
    }

    def fake_run_agent_with_session(**kwargs):
        assert kwargs.get("persist_block") is False
        assert kwargs.get("block_id") == "job-123"
        return Block(content="Child response")

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-123",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table
        mock_store.get.return_value = session
        mock_store.save.return_value = None
        mock_store.items_table = None
        mock_store.table = None
        mock_run.side_effect = fake_run_agent_with_session

        process_async_job(event)

    mock_store.append_event.assert_called_once()
    _, kwargs = mock_store.append_event.call_args
    assert kwargs.get("parent_block_id") == parent.id
    assert kwargs.get("job_id") == "job-123"
    assert isinstance(kwargs.get("block"), Block)
    assert kwargs["block"].metadata.get("parent_block_id") == parent.id
