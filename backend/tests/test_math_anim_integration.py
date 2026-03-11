from types import SimpleNamespace

import math_anim


def test_render_animation_returns_failure_when_manim_exits_nonzero(tmp_path, monkeypatch):
    calls = []

    def fake_run(cmd, capture_output, text, timeout):
        calls.append(cmd)
        if len(calls) == 1:
            return SimpleNamespace(returncode=0, stdout="Manim Community v0.18.0", stderr="")
        return SimpleNamespace(returncode=1, stdout="", stderr="render failed")

    monkeypatch.setattr(math_anim.subprocess, "run", fake_run)

    result = math_anim.render_animation(
        "from manim import *\n\nclass ExplanationScene(Scene):\n    def construct(self):\n        self.wait(1)\n",
        output_dir=str(tmp_path),
    )

    assert result["success"] is False
    assert "render failed" in result["error"]


def test_create_math_animation_returns_error_when_code_generation_is_empty(monkeypatch):
    monkeypatch.setattr(math_anim, "generate_manim_code", lambda *args, **kwargs: "")

    result = math_anim.create_math_animation("Fourier transform intuition")

    assert result["success"] is False
    assert "Failed to generate Manim code" in result["error"]
