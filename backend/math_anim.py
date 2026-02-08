"""
Math Animation Tool using Manim.

This module provides functionality to generate and render mathematical animations
using the Manim library, powered by LLM code generation.
"""

import os
import subprocess
import uuid
import json
import re
from typing import Dict, Any, Optional

# Try to import from local llm_client, but don't fail if running in lambda without it
try:
    from llm_client import openai_chat
except ImportError:
    openai_chat = None

MANIM_SYSTEM_PROMPT = """You are an expert mathematical animator using the Manim Community library (v0.18.0+).

Your goal is to explain mathematical, physical, or computer science concepts through clear, beautiful animations.

Guidelines:
1. Use `Manim Community` syntax (not the old version).
2. Create a class inheriting from `Scene` (or `ThreeDScene` if needed).
3. Use `construct(self)` method.
4. Explain the concept step-by-step with `Write`, `FadeIn`, `Transform`, `Create`.
5. Use highly distinct colors (BLUE, RED, GREEN, YELLOW).
6. Math should be rendered with LaTeX (`MathTex`).
7. Keep animations smooth and paced (use `wait(2)` between major steps).
8. The script must be self-contained and runnable.
9. Return ONLY the Python code block. No explanations outside the code.

Example structure:
```python
from manim import *

class ExplanationScene(Scene):
    def construct(self):
        title = Text("Concept").scale(1.5)
        self.play(Write(title))
        self.wait(1)
        # ... more animation ...
```
"""

def generate_manim_code(topic: str, model: str = "meta/llama-3.1-8b-instruct") -> str:
    """
    Generate Manim Python code for a given topic using the LLM.
    """
    if not openai_chat:
        raise ImportError("llm_client not available")
        
    messages = [
        {"role": "system", "content": MANIM_SYSTEM_PROMPT},
        {"role": "user", "content": f"Create a Manim animation explaining: {topic}"}
    ]
    
    response = openai_chat(messages, model=model, max_tokens=2000)
    content = response.get("content", "")
    
    # Extract code from markdown blocks
    match = re.search(r"```python(.*?)```", content, re.DOTALL)
    if match:
        return match.group(1).strip()
    
    # Fallback: assume the whole content is code if no markdown
    if "from manim import" in content:
        return content.strip()
        
    return ""

def render_animation(code: str, output_dir: str = "/tmp") -> Dict[str, Any]:
    """
    Render the Manim code to a video file.
    
    Args:
        code: Python code string.
        output_dir: Directory to save output.
    
    Returns:
        Dict with success status and file path.
    """
    # Create a unique filename
    filename = f"manim_{uuid.uuid4().hex}.py"
    filepath = os.path.join(output_dir, filename)
    
    with open(filepath, "w") as f:
        f.write(code)
        
    # Check if we have manim installed
    # We assume 'manim' command is available in the environment or venv
    # In Lambda, this requires a layer. Locally, it requires installation.
    
    # Try running with 'manim -ql' (quality low)
    try:
        # Determine manim executable
        # If running in venv, use relative path if possible, or assume 'manim' in path
        manim_cmd = "manim"
        if os.path.exists("venv/bin/manim"):
            manim_cmd = "venv/bin/manim"
            
        cmd = [manim_cmd, "-ql", filepath, "ExplanationScene", "--media_dir", output_dir]
        
        # If the class name is unknown, manim might fail or render the first scene.
        # We can try to parse the class name from code.
        class_match = re.search(r"class\s+(\w+)\s*\(.*Scene\)", code)
        scene_name = class_match.group(1) if class_match else "ExplanationScene"
        
        cmd = [manim_cmd, "-ql", filepath, scene_name, "--media_dir", output_dir, "-o", f"{scene_name}.mp4"]
        
        result = subprocess.run(
            cmd, 
            capture_output=True, 
            text=True, 
            timeout=300  # 5 minutes max render
        )
        
        if result.returncode != 0:
            return {
                "success": False,
                "error": f"Manim failed: {result.stderr}",
                "stdout": result.stdout
            }
            
        # Find the output file
        # Manim output structure: media_dir/videos/filename/quality/SceneName.mp4
        # But with -o, it might be simpler?
        # Actually manim structure is complex. Let's look for the file.
        video_path = f"{output_dir}/videos/{filename[:-3]}/480p15/{scene_name}.mp4"
        
        if os.path.exists(video_path):
             return {
                "success": True,
                "video_path": video_path,
                "scene_name": scene_name
            }
            
        return {
            "success": False,
            "error": "Render finished but video file not found at expected path.",
            "expected_path": video_path
        }
        
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }

def create_math_animation(topic: str) -> Dict[str, Any]:
    """
    Main entry point for the tool.
    generates code -> renders -> returns path
    """
    try:
        code = generate_manim_code(topic)
        if not code:
            return {"success": False, "error": "Failed to generate Manim code from LLM."}
            
        # Determine output directory
        # In Lambda, only /tmp is writable. Locally, we usually prefer 'media'.
        is_lambda = os.environ.get("AWS_LAMBDA_FUNCTION_NAME")
        output_dir = "/tmp" if is_lambda else "media"
        
        result = render_animation(code, output_dir=output_dir)
        
        # Return the code too for debugging/display
        result["code"] = code
        return result
    except Exception as e:
        return {"success": False, "error": str(e)}
