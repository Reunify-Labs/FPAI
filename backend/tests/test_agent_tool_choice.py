import sys
from unittest.mock import patch

sys.path.insert(0, ".")

from agent import (
    assess_context_or_answer_simple,
    _context_missing_fields,
    _merge_other_context_notes,
    _requests_text_only,
    _sanitize_clarification_response,
    _should_prioritize_math_animation,
    execute_tool,
)


class DummySession:
    def __init__(self, profile=None):
        self.user_profile = profile or {}


def test_context_missing_fields_requires_both_slots():
    missing = _context_missing_fields({})
    assert missing == ["familiarity", "goal_or_constraint"]


def test_context_missing_fields_infers_familiarity_from_non_default_level():
    missing = _context_missing_fields({"knowledge_level": "Intermediate"})
    assert missing == ["goal_or_constraint"]


def test_context_missing_fields_satisfied_with_slots():
    missing = _context_missing_fields({"__context_slots__": "familiarity,goal"})
    assert missing == []


def test_merge_other_context_notes_appends_and_deduplicates():
    merged = _merge_other_context_notes("Math: Intermediate; Computers: Beginner", "Computers: Beginner")
    assert merged == "Math: Intermediate; Computers: Beginner"

    appended = _merge_other_context_notes("Math: Intermediate", "Computers: Beginner")
    assert appended == "Math: Intermediate; Computers: Beginner"


def test_create_main_block_rejected_when_context_missing():
    session = DummySession({})
    result = execute_tool(
        "create_main_block",
        {"title": "How Computers Work", "content": "# How Computers Work"},
        session=session,
    )
    assert result.get("success") is True
    assert result.get("missing_context") is None


def test_create_main_block_succeeds_when_context_complete():
    session = DummySession({"__context_slots__": "familiarity,goal"})
    result = execute_tool(
        "create_main_block",
        {"title": "How Computers Work", "content": "# How Computers Work"},
        session=session,
    )
    assert result.get("success") is True
    assert result.get("title") == "How Computers Work"


def test_should_prioritize_math_animation_detects_eligible_query():
    assert _should_prioritize_math_animation("Can you explain Fourier transform intuition?") is True


def test_should_prioritize_math_animation_respects_text_only_request():
    assert _requests_text_only("Explain Fourier transform, text only and no animation.") is True
    assert _should_prioritize_math_animation("Explain Fourier transform, text only and no animation.") is False


def test_sanitize_clarification_rewrites_long_chapter_like_content():
    session = DummySession({"__context_slots__": "familiarity"})
    long_text = (
        "# Inside a Computer\n\n"
        "## Section A: Intro\n\n"
        "This is a long instructional explanation that should not appear in clarification mode. "
        "It keeps going with details and structure that look like a chapter.\n\n"
        "## Conclusion\n\n"
        "More long-form teaching text."
    )
    sanitized = _sanitize_clarification_response(long_text, session=session)
    assert "Section A" not in sanitized
    assert "Conclusion" not in sanitized
    assert "What are you learning this for" in sanitized


def test_sanitize_clarification_keeps_short_question():
    session = DummySession({})
    short_question = "What is your background with this topic, and what is your goal?"
    assert _sanitize_clarification_response(short_question, session=session) == short_question


def test_assess_context_or_answer_simple_rewrites_empty_clarification():
    session = DummySession({"__context_slots__": "familiarity"})

    with patch("agent.llm_chat") as mock_chat:
        mock_chat.return_value = {"content": "", "tool_calls": None}
        is_ready, prompt = assess_context_or_answer_simple(
            session=session,
            user_message="Explain ASMR history",
            model="gpt-5.4",
        )

    assert is_ready is False
    assert "What are you learning this for" in prompt
