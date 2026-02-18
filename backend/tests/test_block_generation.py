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
    """If no block tool is called, treat the response as clarification flow."""
    from agent import run_agent_with_session
    from models import Session

    session = Session()

    with patch("agent.openai_chat") as mock_chat:
        mock_chat.return_value = {"content": "Could you share your background and goal?", "tool_calls": None}
        block = run_agent_with_session(
            session=session,
            user_message="Help",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert block.metadata.get("response_kind") == "clarification"


def test_run_agent_with_session_uses_create_main_block_tool_output():
    """When create_main_block is called, response content should come from tool payload."""
    from agent import run_agent_with_session
    from models import Session

    session = Session(system_prompt="You are a tutor.", user_profile={"__context_slots__": "familiarity,goal"})

    with patch("agent.openai_chat") as mock_chat:
        mock_chat.side_effect = [
            {
                "content": "",
                "tool_calls": [
                    {
                        "id": "call-1",
                        "type": "function",
                        "function": {
                            "name": "create_main_block",
                            "arguments": '{"title":"How Computers Work","summary":"A first-principles intro.","content":"# How Computers Work\\n\\nComputers process instructions."}',
                        },
                    }
                ],
            },
            {"content": "Done", "tool_calls": None},
        ]
        block = run_agent_with_session(
            session=session,
            user_message="How do computers work?",
            model="test-model",
            max_turns=2,
            verbose=False,
            persist_block=True,
        )

    assert block.content.startswith("# How Computers Work")
    assert block.metadata.get("response_kind") == "answer"
    assert block.metadata.get("generated_title") == "How Computers Work"
    assert block.metadata.get("generated_summary") == "A first-principles intro."


def test_run_agent_with_session_blocks_main_block_until_goal_context_captured():
    """create_main_block should fail until both required context slots are present."""
    from agent import run_agent_with_session
    from models import Session

    session = Session(system_prompt="You are a tutor.", user_profile={"knowledge_level": "Beginner", "__context_slots__": "familiarity"})

    with patch("agent.openai_chat") as mock_chat:
        mock_chat.side_effect = [
            {
                "content": "",
                "tool_calls": [
                    {
                        "id": "call-1",
                        "type": "function",
                        "function": {
                            "name": "create_main_block",
                            "arguments": '{"title":"How Computers Work","content":"# How Computers Work\\n\\nBody"}',
                        },
                    }
                ],
            },
            {"content": "What are you learning this for (exam, project, or curiosity)?", "tool_calls": None},
        ]
        block = run_agent_with_session(
            session=session,
            user_message="No, I am a total beginner",
            model="test-model",
            max_turns=2,
            verbose=False,
            persist_block=True,
        )

    assert block.metadata.get("response_kind") == "clarification"
    assert "What are you learning this for" in block.content
    assert "tool_results" in block.metadata
    first_tool = block.metadata["tool_results"][0]
    assert first_tool.get("tool_name") == "create_main_block"
    assert first_tool.get("success") is False
    assert first_tool.get("result", {}).get("missing_context") == ["goal_or_constraint"]


def test_update_learner_profile_marks_familiarity_slot_even_when_level_unchanged():
    """Calling update_learner_profile with knowledge_level should capture familiarity slot."""
    from agent import execute_tool
    from models import Session

    session = Session(user_profile={"knowledge_level": "Beginner"})
    result = execute_tool(
        "update_learner_profile",
        {"knowledge_level": "Beginner", "reason": "User explicitly said they are a beginner"},
        session=session,
    )

    assert result.get("success") is True
    assert "familiarity" in str(session.user_profile.get("__context_slots__", ""))


def test_update_learner_profile_appends_topic_scoped_other_context_notes():
    """other_context should accumulate topic-scoped notes instead of overwriting memory."""
    from agent import execute_tool
    from models import Session

    session = Session(user_profile={"other_context": "Math: Intermediate"})
    result = execute_tool(
        "update_learner_profile",
        {
            "other_context": "Computers: Beginner",
            "reason": "User said they are a beginner in computers",
        },
        session=session,
    )

    assert result.get("success") is True
    note = str(session.user_profile.get("other_context") or "")
    assert "Math: Intermediate" in note
    assert "Computers: Beginner" in note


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
