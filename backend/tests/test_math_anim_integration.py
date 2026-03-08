import pytest
import os
import tempfile
from math_anim import render_animation, is_safe_manim_code, generate_manim_code

def mock_generate_manim(*args, **kwargs):
    return \"\"\"
from manim import *
class SafeScene(Scene):
    def construct(self):
        text = Text("Hello AST!")
        self.play(Write(text))
        self.wait(1)
\"\"\"

def mock_generate_manim_unsafe(*args, **kwargs):
    return \"\"\"
import os
from manim import *
class UnsafeScene(Scene):
    def construct(self):
        os.system("echo 'pwned'")
\"\"\"

def test_safe_integration(monkeypatch):
    monkeypatch.setattr("math_anim.generate_manim_code", mock_generate_manim)
    code = generate_manim_code("test topic")
    is_safe, msg = is_safe_manim_code(code)
    assert is_safe
    
def test_unsafe_integration(monkeypatch):
    monkeypatch.setattr("math_anim.generate_manim_code", mock_generate_manim_unsafe)
    code = generate_manim_code("test topic")
    is_safe, msg = is_safe_manim_code(code)
    assert not is_safe
    assert "not allowed" in msg
