"""
Math Animation Tool using Manim.

This module provides functionality to generate and render mathematical animations
using the Manim library, powered by LLM code generation.

Capabilities:
1. Generate Manim Python code using LLM.
2. Render video using Manim CLI.
3. Upload video to S3 (if running in Lambda/configured).
"""

import ast
import os
import subprocess
import uuid
import re
import boto3
import threading
from typing import Dict, Any, Optional

_background_animations = []

def wait_for_background_animations():
    """Wait for all background video rendering threads to complete."""
    for t in _background_animations:
        t.join()
    _background_animations.clear()

# Try to import from local llm_client, but don't fail if running in lambda without it
try:
    from llm_client import gemini_chat, openai_chat
except ImportError:
    gemini_chat = None
    openai_chat = None


DEFAULT_ANIM_PROVIDER = "gemini"
DEFAULT_MODEL_BY_PROVIDER = {
    "openai": "gpt-5.4",
    "gemini": "gemini-3-flash-preview",
}
PROVIDER_ALIASES = {
    "openai_compat": "openai",
    "google": "gemini",
}

MANIM_SYSTEM_PROMPT = """You are an expert mathematical animator using the Manim Community library (v0.18.0+).

Your goal is to explain mathematical, physical, or computer science concepts through clear, beautiful animations.

PERFORMANCE CONSTRAINTS (IMPORTANT):
1. Keep the total animation short (target 15-45 seconds).
2. Prefer 2D scenes (axes + curves + simple labels). Avoid 3D and particle-heavy effects.
3. Avoid creating large numbers of objects or extremely long sequences.
4. Use simple shapes and smooth transforms. Keep code minimal.

CRITICAL LAYOUT RULES (To prevent ugly stacking):
1. NEVER create multiple Text/MathTex objects at the default center (0,0,0) without moving them.
2. ALWAYS Use `VGroup` to organize multiple lines of text:
   - `group = VGroup(text1, text2, text3).arrange(DOWN, center=False, aligned_edge=LEFT)`
3. ALWAYS use `.next_to(previous_object, DOWN/RIGHT)` or `.shift(UP*2)` to position elements relative to each other.
4. Clear the screen (`self.play(FadeOut(old_group))`) before introducing a new heavy concept.
5. Use a font size of 24-36 for body text (`font_size=32`) to ensure readability.

Guidelines:
1. Use `Manim Community` syntax.
2. Create a class inheriting from `Scene`.
3. Explain the concept step-by-step with `Write`, `FadeIn`, `Transform`.
4. Use highly distinct colors (BLUE, RED, GREEN, YELLOW).
5. Math should be rendered with LaTeX (`MathTex`).
6. Keep animations smooth and paced (use `wait(2)` between major steps).
7. Return ONLY the Python code block.

Example structure:
```python
from manim import *

class ExplanationScene(Scene):
    def construct(self):
        title = Text("Concept").scale(1.5).to_edge(UP)
        self.play(Write(title))
        
        # Proper layout using VGroup
        bullets = VGroup(
            Text("• Point 1", font_size=32),
            Text("• Point 2", font_size=32),
        ).arrange(DOWN, buff=0.5, aligned_edge=LEFT)
        
        self.play(Write(bullets))
        self.wait(2)
```
"""

def _resolve_anim_llm(provider: Optional[str] = None, model: Optional[str] = None) -> tuple[str, str]:
    provider_value = (
        provider
        or os.getenv("MATH_ANIM_LLM_PROVIDER")
        or DEFAULT_ANIM_PROVIDER
    )
    provider_key = PROVIDER_ALIASES.get(str(provider_value).strip().lower(), str(provider_value).strip().lower())
    if provider_key not in DEFAULT_MODEL_BY_PROVIDER:
        supported = ", ".join(sorted(DEFAULT_MODEL_BY_PROVIDER.keys()))
        raise ValueError(f"Unsupported animation LLM provider '{provider_value}'. Supported: {supported}")

    model_value = model or os.getenv("MATH_ANIM_MODEL") or DEFAULT_MODEL_BY_PROVIDER[provider_key]
    return provider_key, str(model_value).strip()


def generate_manim_code(topic: str, model: Optional[str] = None, provider: Optional[str] = None) -> str:
    """
    Generate Manim Python code for a given topic using the LLM.
    """
    provider_key, model_name = _resolve_anim_llm(provider=provider, model=model)
        
    messages = [
        {"role": "system", "content": MANIM_SYSTEM_PROMPT},
        {"role": "user", "content": f"Create a Manim animation explaining: {topic}"}
    ]
    
    try:
        if provider_key == "gemini":
            if not gemini_chat:
                raise ImportError("llm_client.gemini_chat not available")
            response = gemini_chat(messages, model=model_name, max_tokens=3000, timeout=120)
        elif provider_key == "openai":
            if not openai_chat:
                raise ImportError("llm_client.openai_chat not available")
            response = openai_chat(messages, model=model_name, max_tokens=3000, timeout=120)
        else:
            raise ValueError(f"Unsupported animation LLM provider '{provider_key}'")
    except Exception as e:
        # If the LLM fails (e.g. timeout), propagate the error
        raise e
    content = response.get("content", "")
    
    # Extract code from markdown blocks
    # Try different fence variations
    patterns = [
        r"```python(.*?)```",
        r"```(.*?)```",
    ]
    
    for pattern in patterns:
        match = re.search(pattern, content, re.DOTALL | re.IGNORECASE)
        if match:
            code = match.group(1).strip()
            if "from manim import" in code:
                return code
    
    # Fallback: assume the whole content is code if no markdown
    # Strip fences if present at start/end just in case
    clean_content = content.replace("```python", "").replace("```", "").strip()
    if "from manim import" in clean_content:
        return clean_content
        
    return ""

def upload_to_s3(file_path: str, content_type: str = "video/mp4", forced_s3_key: str = None) -> Dict[str, str]:
    """
    Upload a file to the configured S3 bucket.
    
    Returns:
        Dict with:
        - s3_key: The permanent S3 object key (for regenerating URLs)
        - video_url: A presigned URL valid for 1 hour
        - bucket: The bucket name
        
        If S3 is not configured, returns {"video_url": file_path}
    """
    bucket_name = os.getenv("ASSETS_BUCKET")
    if not bucket_name:
        return {"video_url": file_path}
        
    s3 = boto3.client("s3")
    filename = os.path.basename(file_path)
    # Give it a unique name in S3 to prevent collisions
    s3_key = forced_s3_key or f"animations/{uuid.uuid4().hex}_{filename}"
    
    try:
        s3.upload_file(
            file_path, 
            bucket_name, 
            s3_key, 
            ExtraArgs={"ContentType": content_type}
        )
        
        # Generate a presigned URL for immediate use (1 hour)
        presigned_url = s3.generate_presigned_url(
            'get_object',
            Params={'Bucket': bucket_name, 'Key': s3_key},
            ExpiresIn=3600  # 1 hour
        )
        
        return {
            "s3_key": s3_key,
            "s3_bucket": bucket_name,
            "video_url": presigned_url
        }
    except Exception as e:
        print(f"Error uploading to S3: {e}")
        return {"video_url": file_path}


def regenerate_presigned_url(s3_bucket: str, s3_key: str, expires_in: int = 3600) -> str:
    """
    Generate a fresh presigned URL for an existing S3 object.
    Called when fetching session data to ensure URLs are always valid.
    
    Args:
        s3_bucket: The bucket name
        s3_key: The S3 object key
        expires_in: URL validity in seconds (default 1 hour)
    
    Returns:
        A fresh presigned URL
    """
    s3 = boto3.client("s3")
    try:
        return s3.generate_presigned_url(
            'get_object',
            Params={'Bucket': s3_bucket, 'Key': s3_key},
            ExpiresIn=expires_in
        )
    except Exception as e:
        print(f"Error generating presigned URL: {e}")
        return ""

# Modules whose import would let LLM-generated code reach the network,
# read host paths, or escape the Manim sandbox. The Lambda IAM role is
# the real isolation boundary; this guard catches the obvious patterns
# before manim is invoked on a script derived from user-controlled input.
_DENIED_IMPORTS = frozenset({
    "os", "subprocess", "sys", "socket", "shutil", "tempfile",
    "threading", "multiprocessing", "asyncio", "importlib", "builtins",
    "urllib", "http", "requests", "httpx", "ftplib", "smtplib",
    "poplib", "imaplib", "telnetlib", "pickle", "marshal", "shelve",
    "ctypes", "pty", "resource",
})

_DENIED_CALLS = frozenset({
    "exec", "eval", "compile", "__import__", "open", "input",
    "breakpoint", "globals", "locals", "vars",
    "getattr", "setattr", "delattr",
})


def audit_manim_code(code: str) -> None:
    """Reject LLM-generated Manim code that imports unsafe modules or
    calls unsafe builtins. Raises ValueError on rejection.
    """
    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        raise ValueError(f"Generated Manim code is not valid Python: {e}")

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".", 1)[0]
                if root in _DENIED_IMPORTS:
                    raise ValueError(
                        f"Generated Manim code imports disallowed module '{alias.name}'"
                    )
        elif isinstance(node, ast.ImportFrom):
            if node.module:
                root = node.module.split(".", 1)[0]
                if root in _DENIED_IMPORTS:
                    raise ValueError(
                        f"Generated Manim code imports from disallowed module '{node.module}'"
                    )
        elif isinstance(node, ast.Call):
            func = node.func
            if isinstance(func, ast.Name) and func.id in _DENIED_CALLS:
                raise ValueError(
                    f"Generated Manim code calls disallowed function '{func.id}()'"
                )
        elif isinstance(node, ast.Attribute):
            if isinstance(node.value, ast.Name) and node.value.id == "__builtins__":
                raise ValueError("Generated Manim code accesses '__builtins__'")


def render_animation(code: str, output_dir: str = "/tmp", forced_s3_key: str = None) -> Dict[str, Any]:
    """
    Render the Manim code to a video file.

    Args:
        code: Python code string.
        output_dir: Directory to save output.
        forced_s3_key: If provided, uploads the output to this specific S3 key.

    Returns:
        Dict with success status and file path.
    """
    try:
        audit_manim_code(code)
    except ValueError as e:
        return {"success": False, "error": str(e)}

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
        # Try to locate manim executable
        manim_cmd = "manim"
        # Standard locations check
        for path in ["/var/lang/bin/manim", "/usr/local/bin/manim", "venv/bin/manim"]:
            if os.path.exists(path):
                manim_cmd = path
                break
        
        # Log discovered path and version for debugging
        try:
            version_check = subprocess.run([manim_cmd, "--version"], capture_output=True, text=True, timeout=10)
            print(f"Found Manim at: {manim_cmd}, Version: {version_check.stdout.strip()}")
        except Exception as e:
            print(f"Failed to check Manim version at {manim_cmd}: {e}")

        # Parse class name (scene name)
        class_match = re.search(r"class\s+(\w+)\s*\(.*Scene\)", code)
        scene_name = class_match.group(1) if class_match else "ExplanationScene"
        
        # Output filename
        output_filename = f"{scene_name}.mp4"
        
        cmd = [manim_cmd, "-ql", filepath, scene_name, "--media_dir", output_dir, "-o", output_filename]
        
        # Increase timeout for complex animations (Lambda has 900s timeout)
        result = subprocess.run(
            cmd, 
            capture_output=True, 
            text=True, 
            timeout=850  # 14m 10s max render time
        )
        
        if result.returncode != 0:
            return {
                "success": False,
                "error": f"Manim failed: {result.stderr}",
                "stdout": result.stdout
            }
            
        # Manim output structure is a bit distinct. 
        # With -o output_filename, it puts it in media_dir/videos/script_name/quality/output_filename
        # But we need to be robust. 
        # Let's search for the mp4 file in the output directory recursively if needed.
        
        # Explicit path attempt based on standard manim behavior:
        # {media_dir}/videos/{script_name_without_py}/{quality}/{scene_name}.mp4
        
        script_name_no_ext = filename[:-3]
        quality_folder = "480p15" # -ql default
        
        expected_path = os.path.join(output_dir, "videos", script_name_no_ext, quality_folder, f"{scene_name}.mp4")
        
        final_video_path = None
        if os.path.exists(expected_path):
            final_video_path = expected_path
        else:
             # Fallback search
             for root, dirs, files in os.walk(output_dir):
                 if f"{scene_name}.mp4" in files:
                     final_video_path = os.path.join(root, f"{scene_name}.mp4")
                     break
        
        if final_video_path:
             # Upload to S3 if configured - returns dict with s3_key, s3_bucket, video_url
             upload_result = upload_to_s3(final_video_path, forced_s3_key=forced_s3_key)
             
             return {
                "success": True,
                "video_path": final_video_path,
                "video_url": upload_result.get("video_url"),
                "s3_key": upload_result.get("s3_key"),      # For regenerating URLs
                "s3_bucket": upload_result.get("s3_bucket"), # For regenerating URLs
                "scene_name": scene_name
            }
            
        return {
            "success": False,
            "error": "Render finished but video file not found at expected path.",
            "expected_path": expected_path,
            "stdout": result.stdout
        }
        
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }

def _background_render_task(topic: str, model: Optional[str], provider: Optional[str], output_dir: str, forced_s3_key: str):
    """The background task that generates code, renders, and uploads to S3."""
    try:
        code = generate_manim_code(topic, model=model, provider=provider)
        if code:
            render_animation(code, output_dir=output_dir, forced_s3_key=forced_s3_key)
    except Exception as e:
        print(f"Background render task failed: {e}")

def create_math_animation(topic: str, model: Optional[str] = None, provider: Optional[str] = None) -> Dict[str, Any]:
    """
    Main entry point for the tool.
    generates code -> renders -> uploads -> returns result
    """
    try:
        is_lambda = os.environ.get("AWS_LAMBDA_FUNCTION_NAME")
        bucket_name = os.getenv("ASSETS_BUCKET")
        output_dir = "/tmp" if is_lambda else "media"
        if not os.path.exists(output_dir):
            os.makedirs(output_dir, exist_ok=True)
            
        # If in Lambda environment and S3 is configured, we can do this asynchronously in the background.
        if is_lambda and bucket_name:
            # Pre-allocate S3 Key and presigned URL
            s3_key = f"animations/{uuid.uuid4().hex}_async.mp4"
            s3 = boto3.client("s3")
            presigned_url = s3.generate_presigned_url(
                'get_object',
                Params={'Bucket': bucket_name, 'Key': s3_key},
                ExpiresIn=3600
            )
            
            # Start background thread
            t = threading.Thread(
                target=_background_render_task, 
                args=(topic, model, provider, output_dir, s3_key)
            )
            t.start()
            _background_animations.append(t)
            
            # Return immediately so LLM is unblocked and text generation can continue
            return {
                "success": True,
                "status": "Generating in background",
                "video_url": presigned_url,
                "s3_key": s3_key,
                "s3_bucket": bucket_name,
                "scene_name": "ExplanationScene",  # Placeholder
                "code": "# Code is generating asynchronously"
            }
        else:
            # Synchronous fallback for local dev or missing bucket
            code = generate_manim_code(topic, model=model, provider=provider)
            if not code:
                return {"success": False, "error": "Failed to generate Manim code from LLM."}
                
            result = render_animation(code, output_dir=output_dir)
            result["code"] = code
            return result
    except Exception as e:
        return {"success": False, "error": str(e)}
