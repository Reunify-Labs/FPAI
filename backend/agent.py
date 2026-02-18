"""
Agent with tool calling support.

This module provides an agent that can use the LLM with function calling
to invoke tools like Wikipedia image search.
"""

import json
import os
import re

from llm_client import LLMError, openai_chat
from tutor_prompts import DEFAULT_USER_PROFILE
from wiki_images import WikiImageError, search_wiki_images, verify_image_url


# Define available tools
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "search_wiki_images",
            "description": (
                "Search Wikimedia Commons for images related to a topic. "
                "Default visual tool: include at least 1 relevant image in each normal answer unless the user explicitly asks for text-only/no visuals. "
                "Use for photos, diagrams, maps, charts, objects, places, people, or any concept where a static reference image helps."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The search term to find images for (e.g., 'aurora borealis', 'Eiffel Tower', 'red panda')",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Maximum number of images to return (1-10)",
                        "default": 3,
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_math_animation",
            "description": (
                "Generate a short mathematical animation video using Manim. "
                "Use ONLY for math/physics concepts where motion or step-by-step state changes are essential "
                "(e.g., transforming equations, changing graphs over time, geometric constructions, kinematics, wave behavior). "
                "Do NOT use when a static image is sufficient, and do NOT use for general/non-math topics. "
                "Keep animations short and focused, then still include at least one static image via search_wiki_images."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "topic": {
                        "type": "string",
                        "description": "The math/physics topic to explain (e.g., 'Euler's Identity', 'Projectile Motion')",
                    },
                },
                "required": ["topic"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_learner_profile",
            "description": (
                "Update the learner's profile based on observed behavior during the conversation. "
                "Use this tool when you observe that the learner's actual level differs from their profile, "
                "or when they explicitly indicate a preference change. Examples: "
                "- Update knowledge_level to 'Advanced' if the learner uses advanced terminology correctly. "
                "- Update knowledge_level to 'Beginner' if the learner struggles with basic concepts. "
                "- Update learning_style if the learner asks for more code examples or visual explanations. "
                "- Update chosen_vibe if the learner asks you to be more formal or casual."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "knowledge_level": {
                        "type": "string",
                        "enum": ["Beginner", "Intermediate", "Advanced"],
                        "description": "Updated knowledge level based on observed understanding",
                    },
                    "learning_goal": {
                        "type": "string",
                        "enum": ["Academic", "Practical"],
                        "description": "Academic (theory-focused) or Practical (application-focused)",
                    },
                    "learning_style": {
                        "type": "string",
                        "description": "Preferred content format (e.g., 'Code-heavy', 'Visual', 'Textual', 'Mixed')",
                    },
                    "chosen_vibe": {
                        "type": "string",
                        "description": "Personality/tone preference (e.g., 'Friendly', 'Professional', 'Sarcastic but helpful')",
                    },
                    "other_context": {
                        "type": "string",
                        "description": "Additional context or constraints observed",
                    },
                    "reason": {
                        "type": "string",
                        "description": "Brief explanation of why the profile is being updated",
                    },
                },
                "required": ["reason"],
            },
        },
    },
]

_VISUAL_OPT_OUT_RE = re.compile(
    r"\b(text only|no visuals|no visual|no images|no image|no pictures|no picture|no video|no animation|no tools)\b",
    re.IGNORECASE,
)
_IMAGE_REQUEST_RE = re.compile(r"\b(image|images|picture|pictures|photo|photos)\b", re.IGNORECASE)
_ANIMATION_REQUEST_RE = re.compile(
    r"\b(animate|animation|video|visualize|visualise|plot|graph)\b",
    re.IGNORECASE,
)
_MATH_VISUAL_RE = re.compile(
    r"\b(sine|sinusoid|sinusoidal|sin|cosine|cos|tangent|tan|trigonometry|trig|fourier|wave|oscillation|harmonic|frequency|amplitude|phase|derivative|integral|calculus|algebra|matrix|vector|geometry|kinematics|projectile|velocity|acceleration)\b",
    re.IGNORECASE,
)
_ANIMATION_STRONG_SIGNAL_RE = re.compile(
    r"\b(animate|animation|video|show me (the )?steps|step[- ]by[- ]step|over time|evolution|transform|transition)\b",
    re.IGNORECASE,
)
_AMBIGUOUS_QUERY_RE = re.compile(
    r"^(ss|help|idk|idfk|what|huh|nothing|test|asdf|hi|hello|hey|\.\.\.|\.)$",
    re.IGNORECASE,
)
_EMPTY_PROFILE_VALUE_RE = re.compile(r"^(none|n/?a|not specified|unknown|unset)$", re.IGNORECASE)
_USER_CONTEXT_SIGNAL_RE = re.compile(
    r"\b(i am|i'm|as a|my background|for work|for school|for class|for an exam|for an interview|"
    r"my goal|my objective|i need|i want to|i'm trying to|beginner|intermediate|advanced|"
    r"i already know|i struggle|deadline|project)\b",
    re.IGNORECASE,
)
_MAX_IMAGE_FILES_PER_TURN = 8


def _learning_style_wants_visuals(user_profile):
    style = ""
    if isinstance(user_profile, dict):
        style = str(user_profile.get("learning_style") or "")
    # Treat missing style as Mixed, since the block UI is visual by nature.
    if not style.strip():
        style = "Mixed"
    return bool(re.search(r"visual|mixed", style, re.IGNORECASE))


def _forced_tool_choice_for_user_message(user_message: str, user_profile=None):
    """
    Decide whether to force a specific tool call on the first turn.

    Important: forcing a tool on every turn can cause loops. This is intended for turn 0 only.
    """
    if not isinstance(user_message, str):
        return None

    text = user_message.strip()
    if not text:
        return None

    # Let the model ask clarifying questions first for vague prompts.
    if len(text) < 12 or _AMBIGUOUS_QUERY_RE.match(text):
        return "none"

    if _VISUAL_OPT_OUT_RE.search(text):
        return "none"

    # If the user explicitly asks for images, force the image search tool.
    if _IMAGE_REQUEST_RE.search(text):
        return {"type": "function", "name": "search_wiki_images"}

    wants_visuals = _learning_style_wants_visuals(user_profile)
    is_math_visual = bool(_MATH_VISUAL_RE.search(text))
    asks_for_visual = bool(_ANIMATION_REQUEST_RE.search(text))
    strong_animation_signal = bool(_ANIMATION_STRONG_SIGNAL_RE.search(text))

    # Use animation only when math/physics content and the user clearly wants motion/steps.
    if is_math_visual and (strong_animation_signal or (asks_for_visual and wants_visuals)):
        return {"type": "function", "name": "generate_math_animation"}

    # Default: include at least one static image in normal responses.
    return {"type": "function", "name": "search_wiki_images"}


def _has_meaningful_profile(user_profile) -> bool:
    if not isinstance(user_profile, dict) or not user_profile:
        return False

    for key, value in user_profile.items():
        text = str(value or "").strip()
        if not text:
            continue

        default_value = str(DEFAULT_USER_PROFILE.get(key, "") or "").strip()
        if default_value and text.lower() == default_value.lower():
            continue

        if _EMPTY_PROFILE_VALUE_RE.match(text):
            continue

        return True

    return False


def _message_already_has_context(user_message: str) -> bool:
    if not isinstance(user_message, str):
        return False
    text = user_message.strip()
    if not text:
        return False
    if _USER_CONTEXT_SIGNAL_RE.search(text):
        return True
    return len(text.split()) >= 35


def _should_force_onboarding_clarification(session, user_message: str) -> bool:
    """
    Force a context-capture clarification on a user's very first turn if they have
    no meaningful saved profile and did not include context in the message itself.
    """
    if not isinstance(user_message, str) or not user_message.strip():
        return False
    if _has_meaningful_profile(getattr(session, "user_profile", {})):
        return False
    if _message_already_has_context(user_message):
        return False

    # run_agent_with_session appends the current user message before model call.
    messages = getattr(session, "messages", []) or []
    user_turns = 0
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        if msg.get("role") != "user":
            continue
        content = msg.get("content")
        if isinstance(content, str) and content.strip():
            user_turns += 1
            continue
        if isinstance(content, list):
            has_text = any(
                isinstance(part, dict)
                and part.get("type") == "input_text"
                and str(part.get("text") or "").strip()
                for part in content
            )
            if has_text:
                user_turns += 1

    return user_turns == 1


def _looks_like_clarification(text: str) -> bool:
    """Detect short clarification prompts so the frontend can branch UI flow."""
    if not isinstance(text, str):
        return False

    cleaned = text.strip()
    if not cleaned:
        return False

    lowered = cleaned.lower()
    if lowered.startswith("# "):
        return False
    if len(cleaned) > 500:
        return False
    if "?" not in cleaned:
        return False

    clarification_signals = (
        "could you clarify",
        "can you clarify",
        "can you share",
        "what exactly",
        "which one",
        "what's your",
        "what is your",
        "before i",
        "to tailor",
        "tell me more",
        "your background",
        "your goal",
        "your objective",
        "your experience",
        "use case",
        "constraints",
        "familiar are you",
    )
    if any(signal in lowered for signal in clarification_signals):
        return True

    # Catch concise context-capture questions even if wording differs.
    context_keywords = ("background", "familiar", "experience", "goal", "use case", "constraints", "level")
    return any(keyword in lowered for keyword in context_keywords)


def _build_user_content_for_responses(user_message, files=None):
    """
    Build Responses API user content.

    Keeps text as `input_text` and appends image attachments as `input_image` data URLs.
    """
    parts = [{"type": "input_text", "text": str(user_message or "")}]

    if not isinstance(files, list):
        return parts

    images_added = 0
    for item in files:
        if images_added >= _MAX_IMAGE_FILES_PER_TURN:
            break
        if not isinstance(item, dict):
            continue

        mime_type = str(item.get("type") or "").strip().lower()
        content_b64 = str(item.get("content") or "").strip()
        if not content_b64:
            continue
        if not mime_type.startswith("image/"):
            continue

        parts.append(
            {
                "type": "input_image",
                "image_url": f"data:{mime_type};base64,{content_b64}",
            }
        )
        images_added += 1

    return parts


def _tools_for_request(web_search=False):
    """
    Build tool list for this run.

    When web search is enabled, prefer OpenAI web search and avoid forcing the
    legacy wiki image function tool.
    """
    if not web_search:
        return TOOLS

    filtered_tools = []
    for tool in TOOLS:
        fn = tool.get("function", {}) if isinstance(tool, dict) else {}
        if fn.get("name") == "search_wiki_images":
            continue
        filtered_tools.append(tool)
    return filtered_tools


def _append_reasoning_summary(block, reasoning):
    if not isinstance(reasoning, str):
        return
    cleaned = reasoning.strip()
    if not cleaned:
        return

    previous = block.metadata.get("thinking")
    if isinstance(previous, str) and previous.strip():
        if cleaned in previous:
            return
        block.metadata["thinking"] = f"{previous}\n\n{cleaned}"
        return

    block.metadata["thinking"] = cleaned


def execute_tool(name, arguments, session=None):
    """Execute a tool by name with the given arguments.
    
    Args:
        name: The tool name to execute
        arguments: Dictionary of arguments for the tool
        session: Optional Session object (required for update_learner_profile)
    
    Returns:
        Dictionary with 'success' key and tool-specific results
    """
    if name == "search_wiki_images":
        query = arguments.get("query", "")
        limit = arguments.get("limit", 3)
        try:
            images = search_wiki_images(query, limit=limit)
            # Verify each image
            verified_images = []
            for img in images:
                ok, content_type = verify_image_url(img.get("url"))
                if ok:
                    verified_images.append({
                        "title": img.get("title"),
                        "url": img.get("url"),
                        "mime": content_type or img.get("mime"),
                    })
            if not verified_images:
                return {"success": False, "error": f"No valid images found for '{query}'"}
            return {"success": True, "images": verified_images}
        except WikiImageError as e:
            return {"success": False, "error": str(e)}
        except Exception as e:
            return {"success": False, "error": f"Image search failed: {e}"}
    
    elif name == "generate_math_animation":
        from math_anim import create_math_animation
        topic = arguments.get("topic", "")
        return create_math_animation(topic)
    
    elif name == "update_learner_profile":
        # This tool updates the learner's profile in the session
        if session is None:
            return {
                "success": False,
                "error": "Session context required for profile updates",
            }
        
        reason = arguments.get("reason", "No reason provided")
        
        # Get current profile or initialize empty
        current_profile = session.user_profile or {}
        previous_profile = current_profile.copy()
        
        # Update only the fields that were provided
        updatable_fields = [
            "knowledge_level",
            "learning_goal",
            "learning_style",
            "chosen_vibe",
            "other_context",
        ]
        
        updates_made = {}
        for field in updatable_fields:
            if field in arguments and arguments[field]:
                old_value = current_profile.get(field, "Not set")
                new_value = arguments[field]
                if old_value != new_value:
                    current_profile[field] = new_value
                    updates_made[field] = {"from": old_value, "to": new_value}
        
        if not updates_made:
            return {
                "success": True,
                "message": "No changes needed - profile already matches",
                "current_profile": current_profile,
            }
        
        # Update the session's user_profile
        session.user_profile = current_profile
        
        return {
            "success": True,
            "message": f"Profile updated: {reason}",
            "updates": updates_made,
            "current_profile": current_profile,
        }
        
    else:
        return {"success": False, "error": f"Unknown tool: {name}"}


def run_agent(
    user_message,
    system_message=None,
    model=None,
    max_turns=5,
    verbose=True,
    files=None,
    web_search=False,
):
    """
    Run the agent with tool calling support.
    
    Args:
        user_message: The user's query
        system_message: Optional system prompt
        model: Model to use (defaults to OPENAI_MODEL env var)
        max_turns: Maximum conversation turns (to prevent infinite loops)
        verbose: Print intermediate steps
    
    Returns:
        The final response from the agent
    """
    model = model or os.getenv("OPENAI_MODEL", "gpt-5.2")
    
    system_message = system_message or (
        "You are a helpful assistant with access to visual tools. "
        "For each normal response, include at least one relevant static image by calling search_wiki_images "
        "(unless the user explicitly asks for text-only/no visuals). "
        "Use generate_math_animation only for math/physics explanations where motion or step-by-step state changes are essential; "
        "do not use it when a static image is enough. "
        "If you use generate_math_animation, also include at least one static image via search_wiki_images. "
        "After tool use, integrate the outputs clearly into your response."
    )

    messages = [
        {"role": "system", "content": system_message},
        {"role": "user", "content": _build_user_content_for_responses(user_message, files)},
    ]
    if web_search:
        messages.insert(
            1,
            {
                "role": "system",
                "content": (
                    "Web search mode is enabled for this request. "
                    "Use the built-in web_search tool for timely factual lookups when needed."
                ),
            },
        )

    forced_tool_choice = None if web_search else _forced_tool_choice_for_user_message(user_message)
    active_tools = _tools_for_request(web_search)
    
    for turn in range(max_turns):
        if verbose:
            print(f"\n--- Turn {turn + 1} ---")
        
        try:
            response = openai_chat(
                messages,
                model=model,
                tools=active_tools,
                tool_choice=forced_tool_choice if turn == 0 and forced_tool_choice else "auto",
                max_tokens=16192,
                timeout=120,
                enable_web_search=web_search,
                include_reasoning=True,
            )
        except LLMError as e:
            if verbose:
                print(f"Error: {e}")
            return f"Error: {e}"
        
        content = response.get("content")
        tool_calls = response.get("tool_calls")
        
        if verbose:
            if content:
                print(f"Assistant: {content[:200]}..." if len(content or "") > 200 else f"Assistant: {content}")
            if tool_calls:
                print(f"Tool calls: {len(tool_calls)}")
        
        # If no tool calls, we're done
        if not tool_calls:
            return content
        
        # Add assistant message with tool calls
        messages.append({
            "role": "assistant",
            "content": content,
            "tool_calls": tool_calls,
        })
        
        # Execute each tool call
        for tool_call in tool_calls:
            tool_id = tool_call.get("id")
            function = tool_call.get("function", {})
            name = function.get("name")
            
            try:
                arguments = json.loads(function.get("arguments", "{}"))
            except json.JSONDecodeError:
                arguments = {}
            
            if verbose:
                print(f"  Calling {name}({arguments})")
            
            result = execute_tool(name, arguments)
            
            if verbose:
                print(f"  Result: {json.dumps(result, indent=2)[:300]}...")
            
            # Add tool result message
            messages.append({
                "role": "tool",
                "tool_call_id": tool_id,
                "content": json.dumps(result),
            })
    
    return "Max turns reached without final response"


def run_agent_with_session(
    session,
    user_message,
    model=None,
    max_turns=5,
    verbose=True,
    extra_system_message=None,
    persist_block=True,
    block_id=None,
    files=None,
    web_search=False,
):
    """
    Run the agent with session context, maintaining conversation history.
    
    Args:
        session: Session object containing conversation context
        user_message: The user's query
        model: Model to use (defaults to OPENAI_MODEL env var)
        max_turns: Maximum conversation turns (to prevent infinite loops)
        verbose: Print intermediate steps
        extra_system_message: Optional non-persistent system instruction for this run only
        persist_block: When True, append the generated Block to session.blocks. When False, the
            caller is responsible for attaching/persisting the returned Block (e.g. as a subblock).
        block_id: Optional explicit Block.id (used for idempotent async job processing).
    
    Returns:
        Block object containing the response
    """
    from models import Block
    
    model = model or os.getenv("OPENAI_MODEL", "gpt-5.2")
    
    # Add user message to session
    session.add_user_message(user_message)
    
    # Get messages from session context
    messages = session.get_context_messages()
    if messages:
        latest_message = messages[-1]
        if latest_message.get("role") == "user":
            latest_message["content"] = _build_user_content_for_responses(user_message, files)

    if extra_system_message and isinstance(extra_system_message, str) and extra_system_message.strip():
        # Keep the extra instruction system-level, but do not persist it in the session history.
        if messages and messages[0].get("role") == "system":
            messages.insert(1, {"role": "system", "content": extra_system_message})
        else:
            messages.insert(0, {"role": "system", "content": extra_system_message})
    if web_search:
        web_search_instruction = (
            "Web search mode is enabled for this request. "
            "Use the built-in web_search tool for timely factual lookups when needed."
        )
        if messages and messages[0].get("role") == "system":
            messages.insert(1, {"role": "system", "content": web_search_instruction})
        else:
            messages.insert(0, {"role": "system", "content": web_search_instruction})

    # Create a block for this response
    block_kwargs = {
        "block_type": "text",
        "metadata": {
            "user_message": user_message,
            "model": model,
        },
    }
    if isinstance(block_id, str) and block_id.strip():
        block_kwargs["id"] = block_id.strip()

    response_block = Block(**block_kwargs)

    force_onboarding_clarification = _should_force_onboarding_clarification(session, user_message)
    if force_onboarding_clarification:
        onboarding_context_instruction = (
            "ONBOARDING CONTEXT CAPTURE:\n"
            "The learner has no saved profile yet.\n"
            "Before teaching content, ask exactly two concise clarifying questions tailored to their request:\n"
            "1) their familiarity/background with this topic\n"
            "2) their goal/use-case or constraints (exam, project, work, etc.)\n"
            "Do not provide the explanation yet. Keep it under 90 words."
        )
        if messages and messages[0].get("role") == "system":
            messages.insert(1, {"role": "system", "content": onboarding_context_instruction})
        else:
            messages.insert(0, {"role": "system", "content": onboarding_context_instruction})

    if force_onboarding_clarification:
        forced_tool_choice = "none"
    else:
        forced_tool_choice = None if web_search else _forced_tool_choice_for_user_message(
            user_message, user_profile=session.user_profile
        )
    active_tools = _tools_for_request(web_search)
    
    for turn in range(max_turns):
        if verbose:
            print(f"\n--- Turn {turn + 1} ---")
        
        try:
            response = openai_chat(
                messages,
                model=model,
                tools=active_tools,
                tool_choice=forced_tool_choice if turn == 0 and forced_tool_choice else "auto",
                max_tokens=16192,
                timeout=120,
                enable_web_search=web_search,
                include_reasoning=True,
            )
        except LLMError as e:
            if verbose:
                print(f"Error: {e}")
            response_block.content = f"Error: {e}"
            response_block.metadata["error"] = str(e)
            if persist_block:
                session.add_block(response_block)
            return response_block
        
        content = response.get("content")
        tool_calls = response.get("tool_calls")
        reasoning = response.get("reasoning")
        _append_reasoning_summary(response_block, reasoning)
        
        if verbose:
            if content:
                print(f"Assistant: {content[:200]}..." if len(content or "") > 200 else f"Assistant: {content}")
            if tool_calls:
                print(f"Tool calls: {len(tool_calls)}")
        
        # If no tool calls, we're done
        if not tool_calls:
            response_block.content = content or ""
            response_block.metadata["response_kind"] = (
                "clarification" if _looks_like_clarification(content or "") else "answer"
            )
            session.add_assistant_message(content)
            if persist_block:
                session.add_block(response_block)
            return response_block
        
        # Add assistant message with tool calls
        messages.append({
            "role": "assistant",
            "content": content,
            "tool_calls": tool_calls,
        })
        session.add_assistant_message(content, tool_calls)
        
        # Execute each tool call and store results in metadata (not subblocks)
        # Subblocks are only created when user drills down via /continue
        if "tool_results" not in response_block.metadata:
            response_block.metadata["tool_results"] = []
        
        for tool_call in tool_calls:
            tool_id = tool_call.get("id")
            function = tool_call.get("function", {})
            name = function.get("name")
            
            try:
                arguments = json.loads(function.get("arguments", "{}"))
            except json.JSONDecodeError:
                arguments = {}
            
            if verbose:
                print(f"  Calling {name}({arguments})")
            
            result = execute_tool(name, arguments, session=session)
            
            if verbose:
                print(f"  Result: {json.dumps(result, indent=2)[:300]}...")
            
            # Store tool result in metadata instead of subblock
            tool_result_entry = {
                "tool_name": name,
                "tool_call_id": tool_id,
                "arguments": arguments,
                "success": result.get("success", False),
                "result": result,
            }
            
            # Add images directly if present
            if result.get("images"):
                tool_result_entry["images"] = result["images"]
            
            # Add video info if present (for animations)
            if result.get("video_url"):
                tool_result_entry["video_url"] = result["video_url"]
            if result.get("s3_key"):
                tool_result_entry["s3_key"] = result["s3_key"]
            if result.get("s3_bucket"):
                tool_result_entry["s3_bucket"] = result["s3_bucket"]
            
            response_block.metadata["tool_results"].append(tool_result_entry)
            
            # Add tool result message
            result_str = json.dumps(result)
            messages.append({
                "role": "tool",
                "tool_call_id": tool_id,
                "content": result_str,
            })
            session.add_tool_result(tool_id, result_str)
    
    response_block.content = "Max turns reached without final response"
    response_block.metadata["max_turns_reached"] = True
    if persist_block:
        session.add_block(response_block)
    return response_block


def demo_agent():
    """Demo the agent with some example queries."""
    queries = [
        "Find me some images of the Northern Lights",
        "Show me pictures of the Great Wall of China",
        "What is the capital of France?",  # Should NOT trigger tool call
    ]
    
    for query in queries:
        print("\n" + "=" * 60)
        print(f"User: {query}")
        print("=" * 60)
        
        result = run_agent(query)
        
        print("\n--- Final Response ---")
        print(result)


if __name__ == "__main__":
    demo_agent()
