from unittest.mock import MagicMock

import math_anim


def _mock_manim_response():
    return {
        "content": "```python\nfrom manim import *\n\nclass ExplanationScene(Scene):\n    def construct(self):\n        self.wait(1)\n```"
    }


def test_generate_manim_code_uses_gemini_provider(monkeypatch):
    gemini_mock = MagicMock(return_value=_mock_manim_response())
    openai_mock = MagicMock(return_value={"content": ""})

    monkeypatch.setattr(math_anim, "gemini_chat", gemini_mock)
    monkeypatch.setattr(math_anim, "openai_chat", openai_mock)
    monkeypatch.setenv("MATH_ANIM_LLM_PROVIDER", "gemini")
    monkeypatch.setenv("MATH_ANIM_MODEL", "gemini-3-flash-preview")

    code = math_anim.generate_manim_code("Fourier series")

    assert "from manim import" in code
    gemini_mock.assert_called_once()
    assert gemini_mock.call_args.kwargs["model"] == "gemini-3-flash-preview"
    openai_mock.assert_not_called()


def test_generate_manim_code_switches_to_openai(monkeypatch):
    gemini_mock = MagicMock(return_value={"content": ""})
    openai_mock = MagicMock(return_value=_mock_manim_response())

    monkeypatch.setattr(math_anim, "gemini_chat", gemini_mock)
    monkeypatch.setattr(math_anim, "openai_chat", openai_mock)
    monkeypatch.setenv("MATH_ANIM_LLM_PROVIDER", "openai")
    monkeypatch.delenv("MATH_ANIM_MODEL", raising=False)

    code = math_anim.generate_manim_code("Taylor expansion")

    assert "from manim import" in code
    openai_mock.assert_called_once()
    assert openai_mock.call_args.kwargs["model"] == "gpt-5.4"
    gemini_mock.assert_not_called()
