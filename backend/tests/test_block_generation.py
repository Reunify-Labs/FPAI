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


def test_process_async_job_drilldown_attaches_only_as_subblock():
    """Drill-down via parent_block_id should attach the new block under the parent only."""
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
        return Block(content="Child response")

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run:
        mock_table = MagicMock()
        mock_get_table.return_value = mock_table
        mock_store.get.return_value = session
        mock_store.save.return_value = None
        mock_run.side_effect = fake_run_agent_with_session

        process_async_job(event)

    assert len(session.blocks) == 1
    assert session.blocks[0].id == parent.id
    assert len(parent.subblocks) == 1
    assert parent.subblocks[0].content == "Child response"
    assert parent.subblocks[0].metadata.get("parent_block_id") == parent.id

