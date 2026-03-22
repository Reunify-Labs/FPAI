import json
from unittest.mock import MagicMock, patch

def test_run_agent_with_session_does_not_persist_root_block_when_disabled():
    """Subblocks should not be duplicated as root blocks."""
    from agent import run_agent_with_session
    from models import Session

    session = Session()

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.run_orchestrator") as mock_orch, \
         patch("agent.llm_chat") as mock_chat:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "test"}]
        mock_chat.side_effect = [{"content": "hello", "tool_calls": None}]
        block = run_agent_with_session(
            session=session,
            user_message="Explain physics",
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
    from models import Block
    # Since agent.py checks if block is depth 0. Wait, models.Block does not have depth natively?
    # agent.py: if b.id == block_id and b.depth == 0:
    # We will just fake a parent with id='parent' and depth=0. 
    # But python dataclass will throw error on unknown attr. 
    # Actually wait! In models.py Block doesn't have depth. agent.py does `getattr(b, "depth", 0)` or what?
    # Let me just patch is_main_block to False or pass block_id="child" after setting session.blocks
    session.blocks = [Block(id="parent")]

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.llm_chat") as mock_chat:
        mock_preflight.return_value = (True, "")
        mock_chat.side_effect = [{
            "content": "hello",
            "tool_calls": None,
            "reasoning": "I checked two approaches and picked the simpler one.",
        }]
        block = run_agent_with_session(
            session=session,
            user_message="Explain physics",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
            block_id="child_block", # Makes it a non-main block
        )

    assert block.content == "hello"
    assert block.metadata.get("thinking") == "I checked two approaches and picked the simpler one."


def test_run_agent_with_session_marks_clarification_responses():
    """If no block tool is called, treat the response as clarification flow."""
    from agent import run_agent_with_session
    from models import Session

    session = Session()

    with patch("agent.llm_chat") as mock_chat:
        mock_chat.side_effect = [{"content": "Could you share your background and goal?", "tool_calls": None}]
        block = run_agent_with_session(
            session=session,
            user_message="Help",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert block.metadata.get("response_kind") == "clarification"


def test_run_agent_with_session_records_usage_in_session_and_block():
    from agent import run_agent_with_session
    from models import Session

    session = Session()

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.run_orchestrator") as mock_orch, \
         patch("agent.llm_chat") as mock_chat:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "test"}]
        mock_chat.side_effect = [
            {
                "content": "hello",
                "tool_calls": None,
                "usage": {
                    "input_tokens": 80,
                    "output_tokens": 10,
                    "total_tokens": 90,
                    "input_tokens_details": {"cached_tokens": 5},
                    "output_tokens_details": {"reasoning_tokens": 2},
                },
            },
        ]
        block = run_agent_with_session(
            session=session,
            user_message="Explain entropy in simple terms",
            model="gpt-5.4",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert block.metadata["generation_usage"]["input_tokens"] == 80
    assert block.metadata["generation_usage"]["total_tokens"] == 90
    usage = session.to_dict()["usage"]
    assert usage["totals"]["generation_requests"] == 1
    assert usage["totals"]["input_tokens"] == 80
    assert usage["totals"]["total_tokens"] == 90


def test_run_agent_with_session_stream_callbacks_receive_deltas():
    from agent import run_agent_with_session
    from models import Session

    session = Session()
    seen_text = []
    seen_reasoning = []

    def fake_stream_call(*args, **kwargs):
        on_text_delta = kwargs.get("on_text_delta")
        on_reasoning_delta = kwargs.get("on_reasoning_delta")
        if callable(on_text_delta):
            on_text_delta("Hello ")
            on_text_delta("world")
        if callable(on_reasoning_delta):
            on_reasoning_delta("Compare options. ")
            on_reasoning_delta("Pick simplest.")
        return {
            "content": "Hello world",
            "tool_calls": None,
            "reasoning": "Compare options.\n\nPick simplest.",
            "usage": {
                "input_tokens": 40,
                "output_tokens": 12,
                "total_tokens": 52,
                "input_tokens_details": {"cached_tokens": 0},
                "output_tokens_details": {"reasoning_tokens": 3},
            },
        }

    from models import Block
    session.blocks = [Block(id="parent")]

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, patch("agent.llm_chat_stream") as mock_stream:
        mock_preflight.return_value = (True, "")
        mock_stream.side_effect = fake_stream_call
        block = run_agent_with_session(
            session=session,
            user_message="Explain entropy",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
            block_id="child_block",
            stream_text_callback=seen_text.append,
            stream_reasoning_callback=seen_reasoning.append,
        )

    assert block.content == "Hello world"
    assert "".join(seen_text) == "Hello world"
    assert "".join(seen_reasoning) == "Compare options. Pick simplest."
    assert block.metadata.get("thinking")


def test_run_agent_with_session_uses_create_main_block_tool_output():
    """When create_main_block is called, response content should come from tool payload."""
    from agent import run_agent_with_session
    from models import Session

    session = Session(system_prompt="You are a tutor.", user_profile={"__context_slots__": "familiarity,goal"})

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.run_orchestrator") as mock_orch, \
         patch("agent.llm_chat") as mock_chat:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "Use create_main_block"}]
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
    """Missing context should result in a clarification response from the pre-flight check."""
    from agent import run_agent_with_session
    from models import Session

    session = Session(system_prompt="You are a tutor.", user_profile={"knowledge_level": "Beginner", "__context_slots__": "familiarity"})

    with patch("agent.llm_chat") as mock_chat:
        mock_chat.side_effect = [
            {"content": "What are you learning this for (exam, project, or curiosity)?", "tool_calls": None},
        ]
        block = run_agent_with_session(
            session=session,
            user_message="Explain cars",
            model="test-model",
            max_turns=2,
            verbose=False,
            persist_block=True,
        )

    assert block.metadata.get("response_kind") == "clarification"
    assert "What are you learning this for" in block.content


def test_run_agent_with_session_keeps_persisted_user_message_text_shape():
    from agent import run_agent_with_session
    from models import Session

    session = Session()

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, patch("agent.llm_chat") as mock_chat, \
         patch("agent.run_orchestrator") as mock_orch:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "test"}]
        mock_chat.return_value = {"content": "OK", "tool_calls": None}
        run_agent_with_session(
            session=session,
            user_message="Explain CPU",
            topic_name="computers",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert session.messages[0]["role"] == "user"
    assert session.messages[0]["content"] == "Explain CPU"


def test_run_agent_with_session_keeps_preflight_when_vector_store_exists():
    from agent import run_agent_with_session
    from models import Session

    session = Session(openai_vector_store_id="vs_existing")

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, patch("agent.openai_chat") as mock_chat:
        mock_preflight.return_value = (False, "What should I focus on from the uploaded document?")
        block = run_agent_with_session(
            session=session,
            user_message="summarize the uploaded pdf",
            model="gpt-5.4",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert mock_preflight.call_count == 1
    assert block.metadata.get("response_kind") == "clarification"
    assert "focus on" in block.content
    assert mock_chat.call_count == 0
    assert mock_preflight.call_args.kwargs.get("enable_file_search") is True
    assert mock_preflight.call_args.kwargs.get("vector_store_id") == "vs_existing"


def test_run_agent_with_session_sanitizes_file_access_failure_from_preflight():
    from agent import run_agent_with_session
    from models import Session

    session = Session(openai_vector_store_id="vs_existing")

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, patch("agent.openai_chat") as mock_chat:
        mock_preflight.return_value = (
            False,
            (
                "Please paste the paper title and abstract. "
                "I can't read the attached PDF directly from your message."
            ),
        )
        block = run_agent_with_session(
            session=session,
            user_message="summary",
            model="gpt-5.4",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert mock_chat.call_count == 0
    assert block.metadata.get("response_kind") == "clarification"
    assert block.metadata.get("file_search_clarification") is True
    assert "uploaded file directly" in block.content.lower()
    assert session.messages[-1]["content"] == block.content


def test_run_agent_with_session_indexes_files_before_preflight():
    from agent import run_agent_with_session
    from models import Session

    session = Session()
    attachment_metadata = [{"name": "paper.pdf", "type": "application/pdf"}]
    searchable_files = [
        {
            "filename": "paper.pdf",
            "type": "application/pdf",
            "content": b"%PDF-1.4 test bytes",
            "attachment_index": 0,
        }
    ]

    with patch("agent.openai_upload_file") as mock_upload, patch(
        "agent.openai_create_vector_store"
    ) as mock_create_store, patch(
        "agent.openai_wait_for_vector_store_files"
    ) as mock_wait_files, patch(
        "agent.openai_add_files_to_vector_store"
    ) as mock_add_files, patch(
        "agent.assess_context_or_answer_simple"
    ) as mock_preflight, patch("agent.openai_chat") as mock_chat:
        mock_upload.return_value = "file_1"
        mock_create_store.return_value = "vs_new"
        mock_wait_files.return_value = {"file_1": {"status": "indexed"}}
        mock_add_files.return_value = {}
        mock_preflight.return_value = (False, "Do you want a high-level summary or key takeaways?")

        block = run_agent_with_session(
            session=session,
            user_message="what's in this paper?",
            model="gpt-5.4",
            max_turns=1,
            verbose=False,
            persist_block=True,
            searchable_files=searchable_files,
            attachment_metadata=attachment_metadata,
        )

    assert mock_preflight.call_count == 1
    assert session.openai_vector_store_id == "vs_new"
    assert mock_create_store.call_args.kwargs.get("file_ids") == ["file_1"]
    mock_wait_files.assert_called_once_with("vs_new", ["file_1"])
    assert block.metadata.get("response_kind") == "clarification"
    assert "summary" in block.content
    assert mock_chat.call_count == 0
    assert mock_preflight.call_args.kwargs.get("enable_file_search") is True
    assert mock_preflight.call_args.kwargs.get("vector_store_id") == "vs_new"

    saved_attachments = session.messages[0].get("attachments") or []
    assert saved_attachments[0].get("index_status") == "indexed"
    assert saved_attachments[0].get("file_search_file_id") == "file_1"


def test_run_agent_with_session_sanitizes_file_access_failure_when_search_enabled():
    from agent import run_agent_with_session
    from models import Session

    session = Session(openai_vector_store_id="vs_existing")

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.run_orchestrator") as mock_orch, \
         patch("agent.llm_chat") as mock_chat:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "test"}]
        mock_chat.return_value = {
            "content": (
                "Please paste the paper title and abstract. "
                "I can't read the attached PDF directly from your message."
            ),
            "tool_calls": None,
        }
        block = run_agent_with_session(
            session=session,
            user_message="summary",
            model="gpt-5.4",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert block.metadata.get("response_kind") == "clarification"
    assert block.metadata.get("file_search_clarification") is True
    assert "uploaded file directly" in block.content.lower()


def test_run_agent_with_session_enables_uploaded_doc_tool_for_gemini_with_vector_store():
    import agent
    from agent import run_agent_with_session
    from models import Session

    session = Session(openai_vector_store_id="vs_existing")

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.run_orchestrator") as mock_orch, \
         patch("agent.llm_chat") as mock_chat, \
         patch("agent._tools_for_request", wraps=agent._tools_for_request) as mock_tools:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "test"}]
        mock_chat.return_value = {"content": "OK", "tool_calls": None}

        run_agent_with_session(
            session=session,
            user_message="Summarize my uploaded paper",
            model="gemini-3.1-pro-preview",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert mock_tools.call_count >= 1
    assert mock_tools.call_args.kwargs.get("include_uploaded_documents_search") is True


def test_run_agent_with_session_sanitizes_file_access_failure_from_create_main_block():
    import json
    from agent import run_agent_with_session
    from models import Session

    session = Session(openai_vector_store_id="vs_existing")

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.run_orchestrator") as mock_orch, \
         patch("agent.llm_chat") as mock_chat:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "Use create_main_block"}]
        mock_chat.side_effect = [
            {
                "content": "",
                "tool_calls": [
                    {
                        "id": "call_1",
                        "function": {
                            "name": "create_main_block",
                            "arguments": json.dumps(
                                {
                                    "title": "summary",
                                    "content": (
                                        "I don't currently have access to the PDF's contents from the attachment in this chat. "
                                        "Please paste the text."
                                    ),
                                }
                            ),
                        },
                    }
                ],
            },
            {"content": "done", "tool_calls": None},
        ]
        block = run_agent_with_session(
            session=session,
            user_message="summary",
            model="gpt-5.4",
            max_turns=2,
            verbose=False,
            persist_block=True,
        )

    assert block.metadata.get("response_kind") == "clarification"
    assert block.metadata.get("file_search_clarification") is True
    assert "uploaded file directly" in block.content.lower()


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
        "highlight_context": "Parent",  # Drill-down requires highlight (threaded = no highlight)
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

    run_kwargs = mock_run.call_args.kwargs
    assert run_kwargs.get("model") == "test-model"
    mock_store.append_event.assert_called_once()
    _, kwargs = mock_store.append_event.call_args
    assert kwargs.get("parent_block_id") == parent.id
    assert kwargs.get("model") == "test-model"
    assert kwargs.get("job_id") == "job-123"
    assert isinstance(kwargs.get("block"), Block)
    assert kwargs["block"].metadata.get("parent_block_id") == parent.id


def test_process_async_job_drilldown_uses_parent_summary_for_context():
    """Drill-down should provide summarized parent context to the generation call."""
    from lambda_handler import process_async_job
    from models import Block, Session

    session = Session()
    parent = Block(
        content="This parent block explains CPU pipelines, branch prediction, and cache locality.",
        metadata={"topic_name": "Computer Architecture"},
    )
    session.add_block(parent)

    event = {
        "job_id": "job-456",
        "session_id": session.id,
        "user_message": "Why does branch prediction matter?",
        "model": "test-model",
        "parent_block_id": parent.id,
        "highlight_context": "branch prediction",  # Drill-down requires highlight
    }

    def fake_run_agent_with_session(**kwargs):
        return Block(content="Child response")

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run, patch(
        "lambda_handler.openai_chat"
    ) as mock_openai_chat:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-456",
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
        mock_openai_chat.return_value = {
            "content": "- Core idea: pipelines improve throughput.\n- Key constraint: branch misses flush the pipeline.",
            "tool_calls": None,
        }

        process_async_job(event)

    run_kwargs = mock_run.call_args.kwargs
    extra_system_message = run_kwargs.get("extra_system_message", "")
    assert "Parent block topic: Computer Architecture" in extra_system_message
    assert "Parent block summary (for context):" in extra_system_message
    assert "pipelines improve throughput" in extra_system_message
    assert mock_openai_chat.call_count == 1
    assert mock_openai_chat.call_args.kwargs.get("model") == "gpt-5-mini"
    assert mock_openai_chat.call_args.kwargs.get("temperature") is None
    assert run_kwargs.get("model") == "test-model"
    _, append_kwargs = mock_store.append_event.call_args
    saved_block = append_kwargs.get("block")
    assert isinstance(saved_block, Block)
    assert "pipelines improve throughput" in str(saved_block.metadata.get("parent_context_summary") or "")


def test_process_async_job_drilldown_parent_summary_falls_back_to_excerpt():
    """If summarization fails, drill-down should still include a bounded fallback excerpt."""
    from lambda_handler import process_async_job
    from models import Block, Session

    session = Session()
    parent = Block(content=("cache coherency " * 140).strip(), metadata={"topic_name": "Systems"})
    session.add_block(parent)

    event = {
        "job_id": "job-789",
        "session_id": session.id,
        "user_message": "Explain coherency bottlenecks",
        "model": "test-model",
        "parent_block_id": parent.id,
        "highlight_context": "cache coherency",  # Drill-down requires highlight
    }

    def fake_run_agent_with_session(**kwargs):
        return Block(content="Child response")

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run, patch(
        "lambda_handler.openai_chat"
    ) as mock_openai_chat:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-789",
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
        mock_openai_chat.side_effect = RuntimeError("summary failed")

        process_async_job(event)

    extra_system_message = mock_run.call_args.kwargs.get("extra_system_message", "")
    assert mock_run.call_args.kwargs.get("model") == "test-model"
    assert "Parent block summary (for context):" in extra_system_message
    assert "cache coherency" in extra_system_message
    assert "..." in extra_system_message
    _, append_kwargs = mock_store.append_event.call_args
    saved_block = append_kwargs.get("block")
    assert isinstance(saved_block, Block)
    assert "cache coherency" in str(saved_block.metadata.get("parent_context_summary") or "")


def test_process_async_job_content_type_guidance_defers_until_context_is_sufficient():
    from lambda_handler import process_async_job
    from models import Block, Session

    session = Session()

    event = {
        "job_id": "job-content-types-1",
        "session_id": session.id,
        "user_message": "Generate images and animation",
        "model": "test-model",
        "requested_content_types": ["images", "animation"],
    }

    def fake_run_agent_with_session(**kwargs):
        return Block(content="Please clarify which process you want visualized.")

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-content-types-1",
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

    extra_system_message = mock_run.call_args.kwargs.get("extra_system_message", "")
    assert "Treat these as preferences, not as reasons to skip clarification." in extra_system_message
    assert "DO NOT force tool calls, images, animation, or structured content yet." in extra_system_message
    assert "Once you have enough context to answer well" in extra_system_message


def test_process_async_job_component_edit_appends_edit_prompt_and_metadata():
    from lambda_handler import process_async_job
    from models import Block, Session

    session = Session()
    parent = Block(
        content="## Quiz\n\n1) What is branch prediction?",
        metadata={"topic_name": "Computer Architecture"},
    )
    session.add_block(parent)

    event = {
        "job_id": "job-edit-1",
        "session_id": session.id,
        "user_message": "Increase to 8 questions",
        "model": "test-model",
        "parent_block_id": parent.id,
        "highlight_context": "the quiz section",
        "component_edit": {
            "component_type": "quiz",
            "instruction": "Increase this quiz to 8 questions with mixed difficulty",
            "operation": "extend",
            "target_path": "content_nodes[4]",
            "existing_component_data": '{"questions":[{"id":"q1","question":"What is branch prediction?"}]}',
        },
    }

    def fake_run_agent_with_session(**kwargs):
        return Block(content="Updated quiz block")

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run, patch(
        "lambda_handler.openai_chat"
    ) as mock_openai_chat:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-edit-1",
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
        mock_openai_chat.return_value = {
            "content": "summary content",
            "tool_calls": None,
        }

        process_async_job(event)

    run_kwargs = mock_run.call_args.kwargs
    extra_system_message = run_kwargs.get("extra_system_message", "")
    assert "COMPONENT EDIT MODE" in extra_system_message
    assert "Component type: quiz" in extra_system_message
    assert "Increase this quiz to 8 questions" in extra_system_message
    assert run_kwargs.get("persist_block") is False
    assert run_kwargs.get("block_id") == parent.id

    _, append_kwargs = mock_store.append_event.call_args
    saved_block = append_kwargs.get("block")
    assert isinstance(saved_block, Block)
    assert saved_block.id == parent.id
    assert saved_block.metadata.get("component_edit", {}).get("component_type") == "quiz"
    assert saved_block.metadata.get("replaced_block_id") == parent.id
    assert append_kwargs.get("parent_block_id") is None


def test_process_async_job_component_edit_replaces_nested_block_under_same_parent():
    from lambda_handler import process_async_job
    from models import Block, Session

    session = Session()
    root = Block(content="Root lesson")
    quiz_block = Block(
        id="quiz-block-1",
        content="## Quiz\n\n1) Old question",
        metadata={"topic_name": "Computer Architecture"},
    )
    root.add_subblock(quiz_block)
    session.add_block(root)

    event = {
        "job_id": "job-edit-2",
        "session_id": session.id,
        "user_message": "Add two more quiz questions",
        "model": "test-model",
        "parent_block_id": quiz_block.id,
        "highlight_context": "quiz",
        "component_edit": {
            "component_type": "quiz",
            "instruction": "Expand this quiz to 3 questions",
            "operation": "extend",
            "source_block_id": quiz_block.id,
        },
    }

    def fake_run_agent_with_session(**kwargs):
        return Block(id="new-generated-id", content="Updated nested quiz")

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run, patch(
        "lambda_handler.openai_chat"
    ) as mock_openai_chat:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-edit-2",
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
        mock_openai_chat.return_value = {
            "content": "summary content",
            "tool_calls": None,
        }

        process_async_job(event)

    run_kwargs = mock_run.call_args.kwargs
    assert run_kwargs.get("persist_block") is False
    assert run_kwargs.get("block_id") == quiz_block.id

    _, append_kwargs = mock_store.append_event.call_args
    saved_block = append_kwargs.get("block")
    assert isinstance(saved_block, Block)
    assert saved_block.id == quiz_block.id
    assert saved_block.created_at == quiz_block.created_at
    assert saved_block.metadata.get("replaced_block_id") == quiz_block.id
    assert saved_block.metadata.get("parent_block_id") == root.id
    assert append_kwargs.get("parent_block_id") == root.id


def test_process_async_job_component_edit_selection_patches_only_selected_text():
    from lambda_handler import process_async_job
    from models import Block, Session

    session = Session()
    target = Block(
        id="quiz-block-2",
        content="Q1: Easy question?\nQ2: Old question?\nQ3: Keep this one.",
        metadata={"topic_name": "Databases"},
    )
    session.add_block(target)

    event = {
        "job_id": "job-edit-3",
        "session_id": session.id,
        "user_message": "Make Q2 more challenging",
        "model": "test-model",
        "parent_block_id": target.id,
        "component_edit": {
            "component_type": "quiz",
            "instruction": "Make the selected question harder",
            "source_block_id": target.id,
            "selection": {
                "mode": "text_match",
                "selected_text": "Q2: Old question?",
                "occurrence": 0,
            },
        },
    }

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run, patch(
        "lambda_handler.llm_chat"
    ) as mock_openai_chat:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-edit-3",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table
        mock_store.get.return_value = session
        mock_store.save.return_value = None
        mock_store.items_table = None
        mock_store.table = None
        mock_openai_chat.return_value = {
            "content": "Q2: Explain B+ tree rebalancing during deletes.",
            "tool_calls": None,
            "usage": {"total_tokens": 123, "input_tokens": 80, "output_tokens": 43},
        }

        process_async_job(event)

    mock_run.assert_not_called()
    prompt_messages = mock_openai_chat.call_args.kwargs.get("messages", [])
    prompt_text = "\n".join(
        str(m.get("content") or "")
        for m in prompt_messages
        if isinstance(m, dict)
    )
    assert "Full block content context:" in prompt_text
    assert "Q1: Easy question?" in prompt_text
    assert "Q3: Keep this one." in prompt_text

    _, append_kwargs = mock_store.append_event.call_args
    saved_block = append_kwargs.get("block")
    assert isinstance(saved_block, Block)
    assert saved_block.id == target.id
    assert "Q1: Easy question?" in saved_block.content
    assert "Q3: Keep this one." in saved_block.content
    assert "Q2: Explain B+ tree rebalancing during deletes." in saved_block.content
    assert "Q2: Old question?" not in saved_block.content
    assert saved_block.metadata.get("component_edit_patch", {}).get("mode") == "text_match"
    assert saved_block.metadata.get("generation_usage", {}).get("total_tokens") == 123
    complete_update = mock_table.update_item.call_args_list[-1].kwargs
    result_data = json.loads(complete_update["ExpressionAttributeValues"][":r"])
    assert result_data.get("update_mode") == "replace"
    assert result_data.get("target_block_id") == target.id
    assert result_data.get("strict_selection_applied") is True


def test_process_async_job_chart_convert_uses_deterministic_replacement():
    from lambda_handler import process_async_job
    from models import Block, Session

    session = Session()
    chart_snippet = '\n'.join([
        'pie',
        'title "Global Smartphone Market Share 2024 (%)"',
        '"Apple" : 18',
        '"Samsung" : 18',
        '"Xiaomi" : 14',
        '"Others" : 50',
    ])
    target = Block(
        id="chart-block-1",
        content=f"{chart_snippet}\n\nInterpretation: Others remains the largest segment.",
        metadata={"topic_name": "Smartphone market share"},
    )
    session.add_block(target)

    event = {
        "job_id": "job-chart-edit-1",
        "session_id": session.id,
        "user_message": "Convert this to a bar chart",
        "model": "test-model",
        "parent_block_id": target.id,
        "component_edit": {
            "component_type": "chart",
            "instruction": "Convert this graph into a bar chart while preserving the underlying data.",
            "target_graph_type": "bar",
            "source_block_id": target.id,
            "existing_data": {
                "chart": {
                    "type": "pie",
                    "labels": ["Apple", "Samsung", "Xiaomi", "Others"],
                    "series": [{"name": "Share", "values": [18, 18, 14, 50]}],
                },
                "markdownSnippet": chart_snippet,
            },
            "selection": {
                "mode": "text_match",
                "selected_text": chart_snippet,
                "occurrence": 0,
            },
        },
    }

    with patch("lambda_handler.get_jobs_table") as mock_get_table, patch(
        "lambda_handler.session_store"
    ) as mock_store, patch("lambda_handler.run_agent_with_session") as mock_run, patch(
        "lambda_handler.llm_chat"
    ) as mock_openai_chat:
        mock_table = MagicMock()
        mock_table.get_item.return_value = {
            "Item": {
                "id": "job-chart-edit-1",
                "status": "PENDING",
                "created_at": "2026-02-09T12:00:00Z",
            }
        }
        mock_get_table.return_value = mock_table
        mock_store.get.return_value = session
        mock_store.save.return_value = None
        mock_store.items_table = None
        mock_store.table = None

        process_async_job(event)

    mock_run.assert_not_called()
    mock_openai_chat.assert_not_called()

    _, append_kwargs = mock_store.append_event.call_args
    saved_block = append_kwargs.get("block")
    assert isinstance(saved_block, Block)
    assert saved_block.id == target.id
    assert saved_block.content.startswith("bar\n")
    assert '"Apple" : 18' in saved_block.content
    assert "Interpretation: Others remains the largest segment." in saved_block.content
    assert saved_block.metadata.get("component_edit_patch", {}).get("strategy") == "deterministic_chart_conversion"


def test_build_content_nodes_assembles_all_node_types():
    """_build_content_nodes should produce markdown + structured nodes from tool output."""
    from agent import _build_content_nodes

    created_main_block = {
        "title": "Test Block",
        "summary": "A test",
        "content": "# Intro\n\nSome text.\n\n## Section Two\n\nMore text.",
        "learning_objectives": ["Understand A", "Understand B"],
        "key_terms": [{"term": "Widget", "definition": "A thing"}],
        "references": [{"text": "Source 1", "url": "https://example.com"}],
        "quiz_questions": [
            {"question": "What is X?", "type": "multiple_choice", "options": ["A", "B", "C"], "correct_index": 0}
        ],
        "youtube_urls": [{"url": "https://youtube.com/watch?v=abc", "title": "Video"}],
    }

    tool_results = [
        {"images": [{"url": "https://img.example.com/1.jpg", "title": "Photo"}]},
    ]

    nodes = _build_content_nodes(created_main_block, tool_results)

    types = [n["type"] for n in nodes]
    # Should have: 2 markdown sections, 1 media, then structured: learningObjectives, keyTerms, references, quiz, youtubeEmbed
    assert types.count("markdown") == 2
    assert "media" in types
    assert "learningObjectives" in types
    assert "keyTerms" in types
    assert "references" in types
    assert "quiz" in types
    assert "youtubeEmbed" in types

    # Verify quiz correctIndex mapping (snake_case → camelCase)
    quiz_node = next(n for n in nodes if n["type"] == "quiz")
    assert quiz_node["questions"][0]["correctIndex"] == 0
    assert quiz_node["questions"][0]["id"] == "q1"


def test_build_content_nodes_preserves_media_without_markdown_content():
    """Media-only responses should still produce renderable content nodes."""
    from agent import _build_content_nodes

    created_main_block = {
        "title": "Visuals Only",
        "summary": "Only media is available",
        "content": "",
    }
    tool_results = [
        {"images": [{"url": "https://img.example.com/asmr.jpg", "title": "ASMR setup"}]},
    ]

    nodes = _build_content_nodes(created_main_block, tool_results)

    assert nodes == [
        {
            "type": "media",
            "item": {
                "id": "img-0",
                "type": "image",
                "source": "https://img.example.com/asmr.jpg",
                "label": "ASMR setup",
            },
        }
    ]


def test_create_main_block_with_structured_fields_stores_content_nodes():
    """create_main_block with structured fields stores content_nodes in block metadata."""
    from agent import run_agent_with_session
    from models import Session

    session = Session(system_prompt="You are a tutor.", user_profile={"__context_slots__": "familiarity,goal"})

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.run_orchestrator") as mock_orch, \
         patch("agent.llm_chat") as mock_chat:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "Use create_main_block"}]
        mock_chat.side_effect = [
            {
                "content": "",
                "tool_calls": [
                    {
                        "id": "call-struct",
                        "type": "function",
                        "function": {
                            "name": "create_main_block",
                            "arguments": json.dumps({
                                "title": "ML Basics",
                                "summary": "Intro to ML",
                                "content": "# Machine Learning\n\nML is great.\n\n## Types\n\nSupervised and unsupervised.",
                                "learning_objectives": ["Understand ML types"],
                                "key_terms": [{"term": "Supervised Learning", "definition": "Labeled data training"}],
                                "quiz_questions": [
                                    {"question": "What is ML?", "type": "multiple_choice", "options": ["AI subset", "Database", "OS"], "correct_index": 0}
                                ],
                            }),
                        },
                    }
                ],
            },
            {"content": "Done", "tool_calls": None},
        ]
        block = run_agent_with_session(
            session=session,
            user_message="What is machine learning?",
            model="test-model",
            max_turns=2,
            verbose=False,
            persist_block=True,
        )

    assert block.content.startswith("# Machine Learning")
    assert "content_nodes" in block.metadata
    nodes = block.metadata["content_nodes"]
    types = [n["type"] for n in nodes]
    assert "learningObjectives" in types
    assert "keyTerms" in types
    assert "quiz" in types


def test_run_agent_with_session_uses_nonempty_fallback_when_orchestrator_returns_nothing():
    """Main-block orchestration should never persist an entirely empty assistant block."""
    from agent import run_agent_with_session
    from models import Session

    session = Session(system_prompt="You are a tutor.", user_profile={"__context_slots__": "familiarity,goal"})

    with patch("agent.assess_context_or_answer_simple") as mock_preflight, \
         patch("agent.run_orchestrator") as mock_orch, \
         patch("agent.llm_chat") as mock_chat:
        mock_preflight.return_value = (True, "")
        mock_orch.return_value = [{"title": "Main", "instructions": "Answer directly"}]
        mock_chat.side_effect = [
            {"content": "", "tool_calls": None},
        ]
        block = run_agent_with_session(
            session=session,
            user_message="Explain the history of ASMR.",
            model="test-model",
            max_turns=1,
            verbose=False,
            persist_block=True,
        )

    assert block.content == "I couldn't assemble a usable response for that request. Please try again."
    assert block.metadata.get("empty_generation_fallback") is True
