import pytest
from math_anim import is_safe_manim_code

def test_safe_manim_code():
    code = \"\"\"
from manim import *

class TestScene(Scene):
    def construct(self):
        circle = Circle()
        self.play(Create(circle))
        self.wait(1)
\"\"\"
    is_safe, msg = is_safe_manim_code(code)
    assert is_safe, f"Valid code should be safe. Failed with: {msg}"

def test_unsafe_import():
    code = \"\"\"
import os
import subprocess
from manim import *

class TestScene(Scene):
    def construct(self):
        os.system('ls')
\"\"\"
    is_safe, msg = is_safe_manim_code(code)
    assert not is_safe
    assert "not allowed" in msg

def test_unsafe_builtin():
    code = \"\"\"
from manim import *
open('/etc/passwd', 'r').read()

class TestScene(Scene):
    def construct(self):
        circle = Circle()
\"\"\"
    is_safe, msg = is_safe_manim_code(code)
    assert not is_safe
    assert "dangerous builtin" in msg
    assert "open" in msg

def test_unsafe_eval():
    code = \"\"\"
from manim import *
eval('print("hello")')
\"\"\"
    is_safe, msg = is_safe_manim_code(code)
    assert not is_safe
    assert "dangerous builtin" in msg
    assert "eval" in msg

def test_unsafe_dunder_attribute():
    code = \"\"\"
from manim import *

class TestScene(Scene):
    def construct(self):
        cls = "".__class__.__mro__[1].__subclasses__()
\"\"\"
    is_safe, msg = is_safe_manim_code(code)
    assert not is_safe
    assert "dangerous attribute" in msg
    assert "__class__" in msg or "__mro__" in msg or "__subclasses__" in msg
