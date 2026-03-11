import pytest

import math_anim


def test_resolve_anim_llm_rejects_unsupported_provider():
    with pytest.raises(ValueError, match="Unsupported animation LLM provider"):
        math_anim._resolve_anim_llm(provider="anthropic")


def test_generate_manim_code_returns_empty_when_llm_response_has_no_manim_import(monkeypatch):
    monkeypatch.setattr(math_anim, "gemini_chat", lambda *args, **kwargs: {"content": "```python\nprint('hello')\n```"})
    monkeypatch.setattr(math_anim, "openai_chat", lambda *args, **kwargs: {"content": ""})
    monkeypatch.setenv("MATH_ANIM_LLM_PROVIDER", "gemini")

    code = math_anim.generate_manim_code("Sorting algorithms")

    assert code == ""
