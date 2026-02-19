import sys

sys.path.insert(0, ".")

from agent import (
    _context_missing_fields,
    _merge_other_context_notes,
    _requests_text_only,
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
    assert result.get("success") is False
    assert result.get("missing_context") == ["familiarity", "goal_or_constraint"]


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
