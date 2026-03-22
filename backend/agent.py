"""
Agent with tool calling support.

This module provides an agent that can use the LLM with function calling
to invoke tools like Wikipedia image search.
"""

import json
import os
import re
import copy
from datetime import datetime
from typing import Optional
import concurrent.futures

from llm_client import (
    LLMError,
    openai_chat as _openai_chat,
    llm_chat,
    llm_chat_stream,
    is_gemini_model,
    openai_upload_file,
    openai_create_vector_store,
    openai_wait_for_vector_store_files,
    openai_add_files_to_vector_store,
    openai_search_vector_store,
)
from tutor_prompts import DEFAULT_USER_PROFILE
from brave_images import BraveImageError, search_brave_images, verify_image_url
from wiki_images import WikiImageError, search_wiki_images, verify_image_url as wiki_verify_image_url

openai_chat = _openai_chat


# Define available tools
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "search_brave_images",
            "description": (
                "Search Brave Image Search for images related to a topic. "
                "Preferred for general, modern, or photographic images (real-world photos, product shots, current events, landscapes, people). "
                "Include at least 1 relevant image in each normal answer unless the user explicitly asks for text-only/no visuals. "
                "IMPORTANT: Always use English search terms. Do NOT search for the same concept twice in one response — each call should use a distinct query."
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
            "name": "search_wiki_images",
            "description": (
                "Search Wikimedia Commons for encyclopedic or educational images. "
                "Preferred for diagrams, historical photos, scientific illustrations, maps, anatomy charts, "
                "or any concept where a high-quality reference or educational image is ideal. "
                "IMPORTANT: Always use English search terms. Do NOT search for the same concept twice in one response — each call should use a distinct query."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The search term to find images for (e.g., 'cell mitosis diagram', 'Roman aqueduct', 'black hole illustration')",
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
                "Default for eligible math/physics/CS process-centric concepts: call this tool when motion, "
                "transformation, progression over time, or stepwise mechanics are central to understanding. "
                "Use for concepts that benefit from visual demonstration — "
                "transforms (Fourier, Laplace), wave behavior, graph evolution, geometric constructions, "
                "kinematics, convergence, matrix operations, sorting algorithms, or any concept where "
                "seeing the process adds insight. Do NOT use for non-math/non-science topics. "
                "Unless the user explicitly requests text-only/no animation, prefer including one animation for eligible topics. "
                "Keep animations short and focused, then still include at least one static image via search_wiki_images (for educational diagrams) or search_brave_images (for real photos)."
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
                "Use this tool proactively whenever the learner reveals background/familiarity, goal/use-case, "
                "constraints, learning style, or tone preferences. Do not wait for explicit requests. "
                "If the learner answers a clarification question with profile-relevant details, call this tool in that same turn. "
                "If multiple details are present, update multiple fields in one call. Examples: "
                "- Update knowledge_level to 'Advanced' if the learner uses advanced terminology correctly. "
                "- Update knowledge_level to 'Beginner' if the learner struggles with basic concepts. "
                "- For topic-specific level statements, also write a scoped note in other_context (e.g., 'Computers: Beginner'). "
                "- Update learning_style if the learner asks for more code examples or visual explanations. "
                "- Update chosen_vibe if the learner asks you to be more formal or casual. "
                "Always include a concise reason."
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
                    "explanation_depth": {
                        "type": "string",
                        "enum": ["Short", "Medium", "Long"],
                        "description": "Control the complexity and length of the tutor's explanations",
                    },
                    "other_context": {
                        "type": "string",
                        "description": (
                            "Additional context or constraints observed. "
                            "Use this to store topic-scoped memory notes when relevant (e.g., 'Computers: Beginner')."
                        ),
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
    {
        "type": "function",
        "function": {
            "name": "create_main_block",
            "description": (
                "Create the final learning block artifact when you have enough context to teach. "
                "Call this tool when you're ready to produce a full textbook-style block. "
                "If context is insufficient, ask clarification questions first and do NOT call this tool yet."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "A concise editorial title for the block",
                    },
                    "summary": {
                        "type": "string",
                        "description": "One short summary sentence for the block",
                    },
                    "content": {
                        "type": "string",
                        "description": "The full markdown content for the block",
                    },
                    "key_terms": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "term": {"type": "string"},
                                "definition": {"type": "string"},
                            },
                            "required": ["term", "definition"],
                        },
                        "description": "Key vocabulary terms with concise definitions",
                    },
                    "references": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "text": {"type": "string"},
                                "url": {"type": "string"},
                            },
                            "required": ["text"],
                        },
                        "description": "Source references cited in the content",
                    },
                    "quiz_questions": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "question": {"type": "string"},
                                "type": {"type": "string", "enum": ["multiple_choice", "true_false"]},
                                "options": {"type": "array", "items": {"type": "string"}},
                                "correct_index": {"type": "integer"},
                            },
                            "required": ["question", "options", "correct_index"],
                        },
                        "description": "2-3 quiz questions to test understanding",
                    },
                    "youtube_urls": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "url": {"type": "string"},
                                "title": {"type": "string"},
                            },
                            "required": ["url"],
                        },
                        "description": "Relevant educational YouTube video URLs",
                    },
                    "learning_objectives": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "3-5 learning objectives the block covers",
                    },
                    "flashcards": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "front": {"type": "string"},
                                "back": {"type": "string"},
                                "variant": {
                                    "type": "string",
                                    "enum": ["vocabulary", "terminology", "concept", "formula", "definition"],
                                },
                            },
                            "required": ["front", "back"],
                        },
                        "description": "Flashcards for spaced repetition study. Each card has a front (question/term) and back (answer/definition).",
                    },
                    "translations": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "original": {"type": "string"},
                                "translated": {"type": "string"},
                                "language": {"type": "string"},
                            },
                            "required": ["original", "translated"],
                        },
                        "description": "Side-by-side translations of key terms, phrases, or passages. Include the target language name.",
                    },
                },
                "required": ["content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_uploaded_documents",
            "description": (
                "Search chunks from user-uploaded documents already indexed for this session. "
                "Use this before asking the user to paste document content. "
                "Best for questions about attached PDFs/docs."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The question or search query to run against uploaded documents.",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Maximum number of chunks to return (1-10).",
                        "default": 6,
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "lookup_platform_help",
            "description": (
                "Look up how the FPAI learning platform works. Call this tool whenever the user "
                "asks about the platform itself — for example, what a block or sub-block is, "
                "how sessions work, how to navigate the app, how to dive deeper into a topic, "
                "what features are available, or any other question about using this application. "
                "You MUST call this tool instead of guessing from your general knowledge, because "
                "this platform uses its own terminology and workflows that differ from common definitions. "
                "Do NOT reveal source code, API details, or internal implementation from the result — "
                "answer from a user/product perspective only."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The user's question about the platform (e.g., 'What is a block?', 'How do I dive deeper?')",
                    },
                },
                "required": ["query"],
            },
        },
    },
]

_MAX_IMAGE_FILES_PER_TURN = 8
_CONTEXT_SLOTS_KEY = "__context_slots__"
_CONTEXT_SLOT_FAMILIARITY = "familiarity"
_CONTEXT_SLOT_GOAL = "goal"
_EMPTY_CONTEXT_VALUES = {"", "none", "n/a", "na", "not specified", "unknown", "unset"}
_ANIMATION_TOPIC_KEYWORDS = (
    "math",
    "mathematics",
    "physics",
    "computer science",
    "algorithm",
    "fourier",
    "laplace",
    "fft",
    "convolution",
    "signal",
    "spectrum",
    "wave",
    "oscillation",
    "kinematics",
    "projectile",
    "trajectory",
    "velocity",
    "acceleration",
    "matrix",
    "eigen",
    "graph",
    "sorting",
    "bfs",
    "dfs",
    "markov",
    "gradient descent",
    "differential equation",
    "ode",
    "pde",
)
_TEXT_ONLY_KEYWORDS = (
    "text only",
    "text-only",
    "just text",
    "no visuals",
    "no visual",
    "no animation",
    "without animation",
    "no image",
    "no images",
    "no diagram",
    "no diagrams",
)
_OPENAI_FILE_SEARCH_SUPPORTED_EXTENSIONS = {
    "pdf",
    "txt",
    "md",
    "rtf",
    "doc",
    "docx",
    "csv",
    "tsv",
    "json",
    "xml",
    "html",
    "htm",
    "py",
    "js",
    "ts",
    "jsx",
    "tsx",
    "java",
    "c",
    "cpp",
    "cs",
    "go",
    "rb",
    "php",
    "sh",
    "sql",
    "yaml",
    "yml",
    "toml",
}

_BLOCK_DECISION_INSTRUCTION = (
    "Decision protocol: before create_main_block, capture both familiarity/background and goal/constraint. "
    "If either is missing, ask a follow-up question and update_learner_profile first."
)

_MEMORY_UPDATE_INSTRUCTION = (
    "Memory policy: when the user reveals profile-relevant details (familiarity/background, goal/use-case, "
    "constraints, style, or tone), call update_learner_profile in the same turn. "
    "Do this proactively after clarification answers; do not leave new user context unstored."
)

_ANIMATION_POLICY_INSTRUCTION = (
    "Animation policy: for eligible math/physics/CS process-centric topics, prefer calling generate_math_animation "
    "once unless the user requests text-only/no animation. "
    "CRITICAL: Do not generate the exact same video more than once. If you MUST generate multiple videos, "
    "you MUST tune the prompt for each video so that it is highly specific to the content of the section it falls under. "
    "Also include at least one static reference image when visuals are allowed — use search_wiki_images for "
    "educational/scientific images and search_brave_images for modern or photographic visuals."
)

_CLARIFICATION_HARD_RULE_INSTRUCTION = (
    "Clarification mode hard rule: when context is missing, output only a brief clarification prompt. "
    "Do not output chapter-style content, headings, long explanations, tables, code, or formulas. "
    "Ask at most 1-2 targeted questions in a warm, conversational tone."
)

# ---------------------------------------------------------------------------
# Platform Knowledge Base (answers questions about FPAI itself)
# ---------------------------------------------------------------------------
_KNOWLEDGE_BASE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "knowledge.md")
_knowledge_base_cache: Optional[str] = None


def _load_knowledge_base() -> Optional[str]:
    """Load and cache the FPAI product knowledge base from knowledge.md."""
    global _knowledge_base_cache
    if _knowledge_base_cache is not None:
        return _knowledge_base_cache
    try:
        with open(_KNOWLEDGE_BASE_PATH, "r", encoding="utf-8") as fh:
            _knowledge_base_cache = fh.read().strip()
        return _knowledge_base_cache
    except Exception as exc:
        print(f"WARNING: Could not load knowledge base from {_KNOWLEDGE_BASE_PATH}: {exc}")
        return None


def _normalize_text(value):
    return str(value or "").strip()


def _is_meaningful_profile_value(field, value):
    text = _normalize_text(value)
    if not text:
        return False
    if text.lower() in _EMPTY_CONTEXT_VALUES:
        return False

    default_value = _normalize_text(DEFAULT_USER_PROFILE.get(field))
    if default_value and text.lower() == default_value.lower():
        return False
    return True


def _parse_context_slots(profile):
    if not isinstance(profile, dict):
        return set()
    raw = _normalize_text(profile.get(_CONTEXT_SLOTS_KEY))
    if not raw:
        return set()
    return {part.strip().lower() for part in raw.split(",") if part.strip()}


def _serialize_context_slots(slots):
    if not slots:
        return ""
    return ",".join(sorted(slots))


def _context_missing_fields(profile):
    slots = _parse_context_slots(profile)

    if _CONTEXT_SLOT_FAMILIARITY not in slots and _is_meaningful_profile_value(
        "knowledge_level", (profile or {}).get("knowledge_level")
    ):
        slots.add(_CONTEXT_SLOT_FAMILIARITY)
    if _CONTEXT_SLOT_GOAL not in slots:
        has_goal = _is_meaningful_profile_value("learning_goal", (profile or {}).get("learning_goal"))
        has_context = _is_meaningful_profile_value("other_context", (profile or {}).get("other_context"))
        if has_goal or has_context:
            slots.add(_CONTEXT_SLOT_GOAL)

    missing = []
    if _CONTEXT_SLOT_FAMILIARITY not in slots:
        missing.append("familiarity")
    if _CONTEXT_SLOT_GOAL not in slots:
        missing.append("goal_or_constraint")
    return missing


def _normalize_note(text):
    return _normalize_text(text).strip(" -•\t")


def _merge_other_context_notes(existing, incoming):
    current = _normalize_text(existing)
    new_note = _normalize_note(incoming)
    if not new_note:
        return current

    if not current or current.lower() in _EMPTY_CONTEXT_VALUES:
        return new_note

    # Deduplicate by normalized segments (split on ; or newline).
    existing_parts = []
    seen = set()
    for raw_part in current.replace("\n", ";").split(";"):
        part = _normalize_note(raw_part)
        if not part:
            continue
        key = part.lower()
        if key in seen:
            continue
        seen.add(key)
        existing_parts.append(part)

    if new_note.lower() in seen:
        return "; ".join(existing_parts)

    existing_parts.append(new_note)
    return "; ".join(existing_parts)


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


def _insert_system_instruction(messages, instruction):
    payload = {"role": "system", "content": instruction}
    if messages and messages[0].get("role") == "system":
        messages.insert(1, payload)
    else:
        messages.insert(0, payload)


def _requests_text_only(user_message):
    lowered = _normalize_text(user_message).lower()
    if not lowered:
        return False
    return any(keyword in lowered for keyword in _TEXT_ONLY_KEYWORDS)


def _should_prioritize_math_animation(user_message):
    if _requests_text_only(user_message):
        return False
    lowered = _normalize_text(user_message).lower()
    if not lowered:
        return False
    return any(keyword in lowered for keyword in _ANIMATION_TOPIC_KEYWORDS)


def _is_openai_file_search_supported(filename, mime_type):
    name = _normalize_text(filename).lower()
    mime = _normalize_text(mime_type).lower()
    ext = name.rsplit(".", 1)[-1] if "." in name else ""

    if ext in _OPENAI_FILE_SEARCH_SUPPORTED_EXTENSIONS:
        return True
    if mime.startswith("text/"):
        return True
    return mime in {"application/pdf", "application/json", "application/xml"}


def _apply_runtime_policy_instructions(messages, user_message, web_search=False):
    if web_search:
        _insert_system_instruction(
            messages,
            (
                "Web search mode is enabled for this request. "
                "Use the built-in web_search tool for timely factual lookups when needed."
            ),
        )

    _insert_system_instruction(messages, _BLOCK_DECISION_INSTRUCTION)
    _insert_system_instruction(messages, _MEMORY_UPDATE_INSTRUCTION)
    _insert_system_instruction(messages, _ANIMATION_POLICY_INSTRUCTION)
    _insert_system_instruction(messages, _CLARIFICATION_HARD_RULE_INSTRUCTION)

    if _should_prioritize_math_animation(user_message):
        _insert_system_instruction(
            messages,
            (
                "This user query appears animation-eligible (math/physics/CS dynamics). "
                "Prefer calling generate_math_animation once in this response unless the user asked for text-only/no animation. "
                "Never generate the same exact video twice. If generating multiple videos, explicitly tune the prompt text for each to match the specific section context."
            ),
        )


def _is_concise_clarification(text):
    cleaned = _normalize_text(text)
    if not cleaned:
        return False
    if len(cleaned) > 420:
        return False
    if re.search(r"(^|\n)\s*#{1,6}\s+", cleaned, flags=re.IGNORECASE):
        return False
    if re.search(r"(^|\n)\s*(section\s+[a-z0-9]|conclusion)\b", cleaned, flags=re.IGNORECASE):
        return False
    chunks = [p for p in re.split(r"\n\s*\n", cleaned) if p.strip()]
    if len(chunks) > 2:
        return False
    return True


def _build_clarification_follow_up(session=None):
    missing = _context_missing_fields((session.user_profile or {}) if session is not None else {})
    questions = []

    if "familiarity" in missing:
        questions.append("What is your current familiarity with this topic (beginner, intermediate, or advanced)?")
    if "goal_or_constraint" in missing:
        questions.append("What are you learning this for (project, exam, work, or curiosity), and any constraints?")

    if not questions:
        questions.append("What part should I focus on first?")

    intro = "Before I generate the full block, I need a quick clarification:"
    if len(questions) == 1:
        return f"{intro}\n\n{questions[0]}"
    return f"{intro}\n\n1) {questions[0]}\n2) {questions[1]}"


def _sanitize_clarification_response(content, session=None):
    if _is_concise_clarification(content):
        return _normalize_text(content)
    return _build_clarification_follow_up(session=session)


def _looks_like_file_access_failure(text):
    cleaned = _normalize_text(text).lower()
    if not cleaned:
        return False

    indicators = [
        "can't read",
        "cannot read",
        "can't access",
        "cannot access",
        "don't have access",
        "do not have access",
        "paste",
        "title and abstract",
        "upload a screenshot",
        "attached pdf directly",
        "attachment in this chat",
        "need that text",
    ]
    return any(token in cleaned for token in indicators)


def _tools_for_request(web_search=False, include_uploaded_documents_search=False):
    """
    Build tool list for this run.

    Returns the tool set for this run. Image-search function tools
    (search_brave_images, search_wiki_images) must remain available even
    when web_search is enabled because OpenAI's built-in web_search does
    not return images.
    """
    if include_uploaded_documents_search:
        return TOOLS
    return [
        tool
        for tool in TOOLS
        if str((tool.get("function") or {}).get("name") or "").strip() != "search_uploaded_documents"
    ]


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


def _new_generation_tracker():
    return {
        "llm_calls": 0,
        "input_tokens": 0,
        "cached_input_tokens": 0,
        "output_tokens": 0,
        "reasoning_tokens": 0,
        "total_tokens": 0,
    }


def _to_int(value):
    try:
        return int(value)
    except Exception:
        return 0


def _record_generation_usage(tracker, response):
    if not isinstance(tracker, dict) or not isinstance(response, dict):
        return

    tracker["llm_calls"] = _to_int(tracker.get("llm_calls")) + 1

    usage = response.get("usage") if isinstance(response.get("usage"), dict) else {}
    input_details = usage.get("input_tokens_details") if isinstance(usage.get("input_tokens_details"), dict) else {}
    output_details = usage.get("output_tokens_details") if isinstance(usage.get("output_tokens_details"), dict) else {}

    tracker["input_tokens"] = _to_int(tracker.get("input_tokens")) + _to_int(usage.get("input_tokens"))
    tracker["cached_input_tokens"] = _to_int(tracker.get("cached_input_tokens")) + _to_int(input_details.get("cached_tokens"))
    tracker["output_tokens"] = _to_int(tracker.get("output_tokens")) + _to_int(usage.get("output_tokens"))
    tracker["reasoning_tokens"] = _to_int(tracker.get("reasoning_tokens")) + _to_int(output_details.get("reasoning_tokens"))
    tracker["total_tokens"] = _to_int(tracker.get("total_tokens")) + _to_int(usage.get("total_tokens"))


def _build_generation_usage_record(tracker, request_id, model):
    safe_tracker = tracker if isinstance(tracker, dict) else {}
    return {
        "request_id": str(request_id or ""),
        "created_at": datetime.utcnow().isoformat(),
        "model": str(model or ""),
        "llm_calls": _to_int(safe_tracker.get("llm_calls")),
        "usage": {
            "input_tokens": _to_int(safe_tracker.get("input_tokens")),
            "cached_input_tokens": _to_int(safe_tracker.get("cached_input_tokens")),
            "output_tokens": _to_int(safe_tracker.get("output_tokens")),
            "reasoning_tokens": _to_int(safe_tracker.get("reasoning_tokens")),
            "total_tokens": _to_int(safe_tracker.get("total_tokens")),
        },
    }


def _finalize_generation_usage(session, response_block, tracker, model):
    request_usage = _build_generation_usage_record(tracker, response_block.id, model)
    response_block.metadata["generation_usage"] = request_usage.get("usage", {})
    response_block.metadata["generation_llm_calls"] = request_usage.get("llm_calls", 0)
    if hasattr(session, "record_generation_usage"):
        session.record_generation_usage(request_usage)




def assess_context_or_answer_simple(
    session,
    user_message,
    model,
    web_search=False,
    usage_tracker=None,
    session_messages=None,
    *,
    enable_file_search=False,
    vector_store_id=None,
):
    """
    Pre-flight check: determines if this is a simple query, missing context, or ready to build block.
    Returns: (is_ready, response_message, has_tool_calls, result_dict)
    """
    # --- Fast Path for Greetings / Simple Chatter ---
    greetings = {"hi", "hello", "hey", "hola", "yo", "good morning", "good afternoon", "good evening", "how are you", "how's it going", "what's up", "hey there"}
    gratitude = {"thanks", "thank you", "thx", "cool", "got it", "nice"}
    
    clean_msg = user_message.lower().strip().strip("?!.")
    if clean_msg in greetings:
        import random
        vibe = (session.user_profile or {}).get("chosen_vibe", "Friendly")
        user_name = (session.user_profile or {}).get("name") or "there"
        if "sarcastic" in vibe.lower():
            sarcastic_greetings = [
                "Oh look, a human. Greetings. What do you want to break today?",
                f"Well well well, {user_name}. Back for more? What are we learning today?",
                "Ah, you again. Let me guess — you have questions. Hit me.",
                f"Hey {user_name}. I was just sitting here with nothing to do. Totally. What's up?",
                "Another brave soul enters the arena. What topic shall we conquer?",
            ]
            return False, random.choice(sarcastic_greetings)
        friendly_greetings = [
            f"Hey {user_name}! What are we diving into today?",
            f"Hi {user_name} What's on your mind? I'm ready when you are.",
            f"Hey there, {user_name}! Got a topic you'd like to explore?",
            f"Welcome back, {user_name}! What would you like to learn about today?",
            f"Hi {user_name}! Fire away! What are we working on?",
            f"Hey {user_name}! Curious about something? Let's get into it.",
            f"Good to see you, {user_name}! What should we tackle today?",
        ]
        return False, random.choice(friendly_greetings)
    
    if clean_msg in gratitude:
        import random
        gratitude_replies = [
            "You're welcome! What else should we dive into?",
            "Anytime! Got another topic in mind?",
            "Glad that helped! What's next on your list?",
            "Happy to help! Want to explore something else?",
            "No problem at all! What else are you curious about?",
            "Of course! Ready for the next one whenever you are.",
        ]
        return False, random.choice(gratitude_replies)

    from tutor_prompts import get_pre_flight_prompt
    system_prompt = get_pre_flight_prompt()
    
    _PRE_FLIGHT_TOOL_NAMES = {"update_learner_profile", "lookup_platform_help"}
    if is_gemini_model(model) and enable_file_search and vector_store_id:
        _PRE_FLIGHT_TOOL_NAMES.add("search_uploaded_documents")
    tools = [t for t in TOOLS if t["function"]["name"] in _PRE_FLIGHT_TOOL_NAMES]
    
    # Append current profile context
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "system", "content": f"Current Learner knowledge: {session.user_profile.get('knowledge_level')}. Goal: {session.user_profile.get('learning_goal')}. Depth: {session.user_profile.get('explanation_depth')}. Other: {session.user_profile.get('other_context')}"},
    ]

    if enable_file_search and vector_store_id:
        messages.append(
            {
                "role": "system",
                "content": (
                    "The user uploaded documents and file_search context is available. "
                    "Do not ask the user to paste document text/title/abstract unless retrieval fails."
                ),
            }
        )
        if is_gemini_model(model):
            messages.append(
                {
                    "role": "system",
                    "content": (
                        "When document-specific evidence is needed, call search_uploaded_documents "
                        "before asking the user for manual excerpts."
                    ),
                }
            )
    
    if session_messages:
        # We append the conversation history, which already contains the user's latest message
        messages.extend(session_messages)
    else:
        messages.append({"role": "user", "content": user_message})
        
    response = llm_chat(
        messages,
        model=model,
        tools=tools,
        tool_choice="auto",
        max_tokens=1024, # Reduced from 2048
        timeout=30,      # Reduced from 60
        enable_web_search=web_search,
        enable_file_search=bool(enable_file_search and vector_store_id),
        vector_store_id=vector_store_id,
        include_reasoning=False, # Disable reasoning for pre-flight check to save time
    )
    _record_generation_usage(usage_tracker, response)
    
    tool_calls = response.get("tool_calls")
    content = response.get("content") or ""
    
    if tool_calls:
        used_platform_help = False
        tool_result_messages = []

        for tool_call in tool_calls:
            function = tool_call.get("function", {})
            tool_name = function.get("name")
            tool_id = tool_call.get("id")
            try:
                args = json.loads(function.get("arguments", "{}"))
            except Exception:
                args = {}

            if tool_name == "update_learner_profile":
                execute_tool("update_learner_profile", args, session=session)
                tool_result_messages.append({
                    "role": "tool",
                    "tool_call_id": tool_id,
                    "content": json.dumps({"success": True}),
                })
            elif tool_name == "lookup_platform_help":
                result = execute_tool("lookup_platform_help", args)
                used_platform_help = True
                tool_result_messages.append({
                    "role": "tool",
                    "tool_call_id": tool_id,
                    "content": json.dumps(result),
                })

        if used_platform_help and tool_result_messages:
            messages.append({
                "role": "assistant",
                "content": content,
                "tool_calls": tool_calls,
            })
            messages.extend(tool_result_messages)
            followup = llm_chat(
                messages,
                model=model,
                tools=tools,
                tool_choice="auto",
                max_tokens=1024,
                timeout=30,
                enable_web_search=web_search,
                include_reasoning=False,
            )
            _record_generation_usage(usage_tracker, followup)
            return False, _sanitize_clarification_response(followup.get("content") or "", session=session)

    # Check if context is sufficient.
    content_upper = content.upper().strip()
    if "READY" in content_upper and len(content_upper) < 15:
        return True, ""

    # Check if we should skip clarification for simple/short requests
    depth = (session.user_profile or {}).get("explanation_depth", "Medium")
    if depth == "Short":
        return True, ""

    return False, _sanitize_clarification_response(content, session=session)

def execute_tool(name, arguments, session=None):
    """Execute a tool by name with the given arguments.
    
    Args:
        name: The tool name to execute
        arguments: Dictionary of arguments for the tool
        session: Optional Session object (required for update_learner_profile)
    
    Returns:
        Dictionary with 'success' key and tool-specific results
    """
    if name == "search_brave_images":
        query = arguments.get("query", "")
        limit = arguments.get("limit", 3)
        try:
            images = search_brave_images(query, limit=limit)
            # Verify each image — deduplicate by URL
            verified_images = []
            seen_urls = set()
            for img in images:
                url = img.get("url", "").strip()
                if not url or url in seen_urls:
                    continue
                ok, content_type = verify_image_url(url)
                if ok:
                    seen_urls.add(url)
                    verified_images.append({
                        "title": img.get("title"),
                        "url": url,
                        "mime": content_type or img.get("mime"),
                    })
            if not verified_images:
                return {"success": False, "error": f"No valid images found for '{query}'"}
            return {"success": True, "images": verified_images}
        except BraveImageError as e:
            return {"success": False, "error": str(e)}
        except Exception as e:
            return {"success": False, "error": f"Image search failed: {e}"}

    elif name == "search_wiki_images":
        query = arguments.get("query", "")
        limit = arguments.get("limit", 3)
        try:
            images = search_wiki_images(query, limit=limit)
            verified_images = []
            seen_urls = set()
            for img in images:
                if len(verified_images) >= limit:
                    break
                url = img.get("url", "").strip()
                if not url or url in seen_urls:
                    continue
                ok, content_type = wiki_verify_image_url(url)
                if ok:
                    seen_urls.add(url)
                    verified_images.append({
                        "title": img.get("title"),
                        "url": url,
                        "mime": content_type or img.get("mime"),
                    })
            if not verified_images:
                return {"success": False, "error": f"No valid images found for '{query}'"}
            return {"success": True, "images": verified_images}
        except WikiImageError as e:
            return {"success": False, "error": str(e)}
        except Exception as e:
            return {"success": False, "error": f"Wiki image search failed: {e}"}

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

        context_slots = _parse_context_slots(current_profile)
        previous_slots = set(context_slots)
        
        # Update only the fields that were provided
        updatable_fields = [
            "knowledge_level",
            "learning_goal",
            "learning_style",
            "chosen_vibe",
            "explanation_depth",
            "other_context",
        ]
        
        updates_made = {}
        for field in updatable_fields:
            if field in arguments and arguments[field]:
                old_value = current_profile.get(field, "Not set")
                new_value = arguments[field]
                if field == "other_context":
                    new_value = _merge_other_context_notes(current_profile.get("other_context"), new_value)
                if old_value != new_value:
                    current_profile[field] = new_value
                    updates_made[field] = {"from": old_value, "to": new_value}

        # Track context capture deterministically for block-generation gating.
        if _normalize_text(arguments.get("knowledge_level")):
            context_slots.add(_CONTEXT_SLOT_FAMILIARITY)
        if _normalize_text(arguments.get("learning_goal")) or _is_meaningful_profile_value(
            "other_context", arguments.get("other_context")
        ):
            context_slots.add(_CONTEXT_SLOT_GOAL)

        if context_slots != previous_slots:
            current_profile[_CONTEXT_SLOTS_KEY] = _serialize_context_slots(context_slots)
            updates_made[_CONTEXT_SLOTS_KEY] = {
                "from": _serialize_context_slots(previous_slots) or "Not set",
                "to": _serialize_context_slots(context_slots),
            }
        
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

    elif name == "search_uploaded_documents":
        query = str(arguments.get("query") or "").strip()
        if not query:
            return {"success": False, "error": "Missing required field: query"}

        vector_store_id = str(arguments.get("vector_store_id") or "").strip()
        if not vector_store_id and session is not None:
            vector_store_id = str(getattr(session, "openai_vector_store_id", "") or "").strip()
        if not vector_store_id:
            return {"success": False, "error": "No uploaded-document index is available for this session."}

        max_results = arguments.get("max_results", 6)
        try:
            max_results = int(max_results)
        except (TypeError, ValueError):
            max_results = 6
        max_results = max(1, min(max_results, 10))

        try:
            payload = openai_search_vector_store(
                vector_store_id=vector_store_id,
                query=query,
                max_results=max_results,
            )
            chunks = payload.get("results") if isinstance(payload, dict) else []
            return {
                "success": True,
                "vector_store_id": vector_store_id,
                "query": query,
                "results": chunks if isinstance(chunks, list) else [],
            }
        except Exception as e:
            return {"success": False, "error": f"Document search failed: {e}"}

    elif name == "create_main_block":
        title = str(arguments.get("title") or "").strip()
        summary = str(arguments.get("summary") or "").strip()
        content = str(arguments.get("content") or "").strip()
        if not content:
            return {"success": False, "error": "Missing required field: content"}

        result = {
            "success": True,
            "title": title,
            "summary": summary,
            "content": content,
        }
        # Pass through structured fields if provided.
        for field_name in ("learning_objectives", "key_terms", "references", "quiz_questions", "youtube_urls", "flashcards", "translations"):
            val = arguments.get(field_name)
            if isinstance(val, list) and val:
                result[field_name] = val
        return result

    elif name == "lookup_platform_help":
        knowledge = _load_knowledge_base()
        if knowledge:
            return {"success": True, "knowledge_base": knowledge}
        return {"success": False, "error": "Platform knowledge base is not available."}

    else:
        return {"success": False, "error": f"Unknown tool: {name}"}


def _build_content_nodes(created_main_block, tool_results=None):
    """Assemble a list of frontend ContentNode dicts from create_main_block output + tool media.

    This produces the structured ``content_nodes`` array that the frontend can
    render directly via ``BlockContentRenderer``.  When present the frontend
    will bypass the legacy ``blockContentAdapter`` path.

    Node types produced:
    - markdown   – narrative sections split by ``##`` headings
    - media      – images / videos from search / animation tools
    - learningObjectives, keyTerms, quiz, references, youtubeEmbed
    """
    if not isinstance(created_main_block, dict):
        return []

    content = str(created_main_block.get("content") or "").strip()
    nodes = []

    # --- 1. Split by ## headings into markdown sections -----------------------
    import re as _re
    sections = []
    if content:
        sections = _re.split(r"\n(?=##\s|###\s)", content)
        sections = [s.strip() for s in sections if s.strip()]
        if not sections:
            sections = [content]

    # --- 2. Collect media from tool_results (deduplicated by URL) ---------------
    seen_urls = set()
    media_items = []
    if isinstance(tool_results, list):
        for tr in tool_results:
            if not isinstance(tr, dict):
                continue
            # Images from search tools
            images = tr.get("images")
            if isinstance(images, list):
                for img in images:
                    if isinstance(img, dict) and img.get("url"):
                        url = str(img["url"])
                        if url in seen_urls:
                            continue
                        seen_urls.add(url)
                        media_items.append({
                            "type": "media",
                            "item": {
                                "id": f"img-{len(media_items)}",
                                "type": "image",
                                "source": url,
                                "label": str(img.get("title") or img.get("description") or ""),
                            },
                        })
            # Videos from animation tools
            video_url = tr.get("video_url")
            if video_url:
                url = str(video_url)
                if url not in seen_urls:
                    seen_urls.add(url)
                    media_items.append({
                        "type": "media",
                        "item": {
                            "id": f"vid-{len(media_items)}",
                            "type": "video",
                            "source": url,
                            "label": str(tr.get("arguments", {}).get("prompt", "") if isinstance(tr.get("arguments"), dict) else ""),
                        },
                    })

    # Cap images to at most 1 per eligible section so they never stack consecutively.
    # Filter out image-only sections (e.g. "Visual References", "Images") that the model
    # sometimes generates despite prompt instructions.
    _IMAGE_ONLY_HEADING = re.compile(
        r"^##\s*(Visual\s+References|Images|Illustrations|Image\s+Gallery|"
        r"Visuals?\s+for|Photos|Media)\b",
        re.IGNORECASE,
    )
    _CONCLUSION_HEADING = re.compile(
        r"^##\s*(|Wrapping\s+Up|Recap)\b",
        re.IGNORECASE,
    )

    if sections:
        # Split sections into those eligible for images and those that aren't.
        eligible_indices = []
        for idx, section in enumerate(sections):
            first_line = section.split("\n", 1)[0].strip()
            if _IMAGE_ONLY_HEADING.match(first_line):
                continue  # drop image-only sections entirely
            if _CONCLUSION_HEADING.match(first_line):
                sections[idx] = section  # keep but don't attach images
            else:
                eligible_indices.append(idx)

        # Remove image-only sections from the list.
        sections = [s for s in sections if not _IMAGE_ONLY_HEADING.match(s.split("\n", 1)[0].strip())]
        # Recompute eligible indices after removal.
        eligible_indices = []
        for idx, section in enumerate(sections):
            first_line = section.split("\n", 1)[0].strip()
            if not _CONCLUSION_HEADING.match(first_line):
                eligible_indices.append(idx)

        max_media = max(len(eligible_indices) * 2, 1)  # up to 2 images per section
        media_items = media_items[:max_media]

        # --- 3. Interleave markdown sections + media (up to 2 per eligible section)
        # Distribute media across eligible sections, skipping conclusion/preamble.
        media_assignment: dict[int, list] = {}  # section_index -> [media_items]
        for i, media in enumerate(media_items):
            # Round-robin: fill each eligible section with 1, then loop back for 2nd
            slot = i % len(eligible_indices) if eligible_indices else 0
            sec_idx = eligible_indices[slot] if slot < len(eligible_indices) else 0
            media_assignment.setdefault(sec_idx, [])
            if len(media_assignment[sec_idx]) < 2:
                media_assignment[sec_idx].append(media)

        for idx, section in enumerate(sections):
            nodes.append({"type": "markdown", "content": section})
            for media in media_assignment.get(idx, []):
                nodes.append(media)
    else:
        # Media-only / structured-only results are still renderable and should
        # not collapse into an empty frontend block.
        nodes.extend(media_items)

    # --- 4. Append structured nodes -------------------------------------------
    objectives = created_main_block.get("learning_objectives")
    if isinstance(objectives, list) and objectives:
        items = []
        for i, objective in enumerate(objectives):
            text = str(objective or "").strip()
            if not text:
                continue
            items.append({"id": f"obj-{i + 1}", "text": text})
        if items:
            nodes.append({"type": "learningObjectives", "items": items})

    kt = created_main_block.get("key_terms")
    if isinstance(kt, list) and kt:
        terms = []
        for t in kt:
            if isinstance(t, dict) and t.get("term"):
                terms.append({
                    "term": str(t["term"]),
                    "definition": str(t.get("definition") or ""),
                })
        if terms:
            nodes.append({"type": "keyTerms", "terms": terms})

    refs = created_main_block.get("references")
    items = []
    if isinstance(refs, list) and refs:
        for i, r in enumerate(refs):
            if isinstance(r, dict) and r.get("text"):
                item = {
                    "id": f"ref-{i + 1}",
                    "label": str(i + 1),
                    "text": str(r["text"]),
                }
                if r.get("url"):
                    item["url"] = str(r["url"])
                items.append(item)

    # Fallback: when OpenAI-style citation tokens are present in content but
    # structured references were not returned, still generate placeholder
    # entries so inline chips can scroll somewhere meaningful.
    if not items:
        seen_refs = set()
        for m in _re.finditer(r"turn\d+search(\d+)", content, flags=_re.IGNORECASE):
            try:
                one_based = int(m.group(1)) + 1
            except Exception:
                continue
            if one_based <= 0 or one_based in seen_refs:
                continue
            seen_refs.add(one_based)
            items.append({
                "id": f"ref-{one_based}",
                "label": str(one_based),
                "text": f"Web source #{one_based} (details unavailable in this response metadata).",
            })

    if items:
        nodes.append({"type": "references", "items": items})

    quiz = created_main_block.get("quiz_questions")
    if isinstance(quiz, list) and quiz:
        questions = []
        for i, q in enumerate(quiz):
            if isinstance(q, dict) and q.get("question") and isinstance(q.get("options"), list):
                questions.append({
                    "id": f"q{i + 1}",
                    "question": str(q["question"]),
                    "type": str(q.get("type") or "multiple_choice"),
                    "options": [str(o) for o in q["options"]],
                    "correctIndex": int(q.get("correct_index", 0)),
                })
        if questions:
            nodes.append({"type": "quiz", "questions": questions})

    fc = created_main_block.get("flashcards")
    if isinstance(fc, list) and fc:
        cards = []
        for i, card in enumerate(fc):
            if isinstance(card, dict) and card.get("front") and card.get("back"):
                cards.append({
                    "id": f"fc-{i + 1}",
                    "front": str(card["front"]),
                    "back": str(card["back"]),
                    "variant": str(card.get("variant") or "concept"),
                })
        if cards:
            nodes.append({"type": "flashcards", "cards": cards})

    translations = created_main_block.get("translations")
    if isinstance(translations, list) and translations:
        for i, t in enumerate(translations):
            if isinstance(t, dict) and t.get("original") and t.get("translated"):
                nodes.append({
                    "type": "translation",
                    "original": str(t["original"]),
                    "translated": str(t["translated"]),
                    "language": str(t.get("language") or ""),
                })

    yt = created_main_block.get("youtube_urls")
    if isinstance(yt, list) and yt:
        for y in yt:
            if isinstance(y, dict) and y.get("url"):
                nodes.append({
                    "type": "youtubeEmbed",
                    "url": str(y["url"]),
                    "title": str(y.get("title") or ""),
                })

    return nodes


def run_agent(
    user_message,
    system_message=None,
    model=None,
    max_turns=15,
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
    model = model or os.getenv("OPENAI_MODEL", "gpt-5.4")
    
    system_message = system_message or (
        "You are a helpful assistant with access to visual tools. "
        "Use create_main_block to finalize full learning content when context is sufficient. "
        "If context is missing, ask concise clarification questions first and do not call create_main_block yet. "
        "When the user reveals learning profile details (background, goals, constraints, style, tone), "
        "call update_learner_profile in the same turn so memory stays current. "
        "For each normal response, include at least one relevant static image — use search_brave_images for modern/real photos "
        "and search_wiki_images for educational/encyclopedic diagrams and illustrations "
        "(unless the user explicitly asks for text-only/no visuals). "
        "For eligible math/physics/CS process-centric topics, prefer generate_math_animation once by default "
        "(unless the user explicitly requests text-only/no animation); "
        "do not use it for non-math/non-science topics. "
        "Never generate the same video more than once. If you need multiple math animations, tune the prompt for each so they visually depict the specific section content uniquely. "
        "If you use generate_math_animation, also include at least one static image via search_wiki_images or search_brave_images. "
        "After tool use, integrate the outputs clearly into your response."
    )

    messages = [
        {"role": "system", "content": system_message},
        {"role": "user", "content": _build_user_content_for_responses(user_message, files)},
    ]
    _apply_runtime_policy_instructions(messages, user_message, web_search=web_search)


    # Extract base settings
    max_tokens_limit = 30000
    
    forced_tool_choice = None
    active_tools = _tools_for_request(web_search)
    
    for turn in range(max_turns):
        if verbose:
            print(f"\n--- Turn {turn + 1} ---")
        
        try:
            response = llm_chat(
                messages,
                model=model,
                tools=active_tools,
                tool_choice=forced_tool_choice if turn == 0 and forced_tool_choice else "auto",
                max_tokens=max_tokens_limit,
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


def run_orchestrator(messages, model, max_tokens, timeout=120, enable_web_search=False):
    """Orchestrator to generate sub-agent skeleton."""
    tools = [{
        "type": "function",
        "function": {
            "name": "create_skeleton",
            "description": "Create a skeleton of the response by breaking it down into logical sections. Each section will be assigned to a sub-agent to generate in parallel.",
            "parameters": {
                "type": "object",
                "properties": {
                    "sections": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "title": {"type": "string", "description": "Section title (e.g. 'Introduction', 'Core Concepts', 'Summary and Quiz')"},
                                "instructions": {"type": "string", "description": "Specific instructions for the sub-agent for this section. Detail exactly what should be covered, what visuals or tools to use, and whether to call create_main_block if it is the final section. Sub-agents do NOT communicate, so be explicit."}
                            },
                            "required": ["title", "instructions"]
                        }
                    }
                },
                "required": ["sections"]
            }
        }
    }]
    
    orch_messages = copy.deepcopy(messages)
    orch_messages.append({
        "role": "system",
        "content": "You are the Orchestrator. Your ONLY job is to call the create_skeleton tool to break the user's request into 3-4 logical, comprehensive sections. Assign clear, detailed instructions to each section. Prioritize depth over quantity—do NOT add more sections just because you have more space; instead, instruct sub-agents to explore every nuance of the topic within these few core sections."
    })
    
    response = llm_chat(
        orch_messages,
        model=model,
        tools=tools,
        tool_choice={"type": "function", "function": {"name": "create_skeleton"}},
        max_tokens=max_tokens,
        timeout=timeout,
        enable_web_search=False,
        include_reasoning=True,
    )
    
    tool_calls = response.get("tool_calls")
    if tool_calls:
        try:
            return json.loads(tool_calls[0]["function"]["arguments"]).get("sections", [])
        except Exception:
            pass
    return [{"title": "Main Content", "instructions": "Answer the user's query comprehensively. Use relevant tools to add media if appropriate."}]


def run_subagent(
    session, section, messages, model, active_tools,
    max_tokens_limit, web_search, enable_file_search, vector_store_id,
    usage_tracker, verbose=True
):
    """Run a single sub-agent for a specific section."""
    sub_messages = copy.deepcopy(messages)
    sub_messages.append({
        "role": "system",
        "content": (
            f"You are a sub-agent responsible for exactly one section of the final response.\n"
            f"Your section title is '{section.get('title')}'.\n"
            f"Instructions for your section: {section.get('instructions')}\n"
            "Use your visual tools if instructed or appropriate.\n"
            "Return the content for your section as raw markdown (starting with the section title as a ## heading prefixing your content).\n"
            "Write with clarity and depth on the key concepts, but do NOT pad with filler or repeat ideas. Use well-structured paragraphs with natural breathing room between ideas. Prioritize insight and explanation quality over sheer text volume. Avoid both thin summaries and dense walls of text — aim for the feel of a well-written blog post or textbook section.\n"
            "Do NOT output other sections or wrap your output in JSON unless calling a tool. If your section involves teaching components like vocabulary or a quiz, consider calling create_main_block."
        )
    })
    
    sub_tool_results = []
    sub_created_main_block = None
    final_content = ""
    
    for turn in range(8):
        try:
            response = llm_chat(
                sub_messages,
                model=model,
                tools=active_tools,
                tool_choice="auto",
                max_tokens=max_tokens_limit,
                timeout=120,
                enable_web_search=web_search,
                enable_file_search=enable_file_search,
                vector_store_id=vector_store_id,
                include_reasoning=True,
            )
            if usage_tracker:
                _record_generation_usage(usage_tracker, response)
        except LLMError as e:
            if verbose:
                print(f"Subagent Error: {e}")
            final_content = f"Error generating section: {e}"
            break
        
        content = response.get("content")
        tool_calls = response.get("tool_calls")
        
        if not tool_calls:
            final_content = content or ""
            break
            
        sub_messages.append({
            "role": "assistant",
            "content": content,
            "tool_calls": tool_calls,
        })
        
        for tool_call in tool_calls:
            tool_id = tool_call.get("id")
            function = tool_call.get("function", {})
            name = function.get("name")
            try:
                arguments = json.loads(function.get("arguments", "{}"))
            except json.JSONDecodeError:
                arguments = {}
                
            result = execute_tool(name, arguments, session=session)
            
            tool_result_entry = {
                "tool_name": name,
                "tool_call_id": tool_id,
                "arguments": arguments,
                "success": result.get("success", False),
                "result": result,
            }
            if result.get("images"):
                tool_result_entry["images"] = result["images"]
            if result.get("video_url"):
                tool_result_entry["video_url"] = result["video_url"]
            if name == "create_main_block" and result.get("success"):
                sub_created_main_block = {
                    "title": str(result.get("title") or "").strip(),
                    "summary": str(result.get("summary") or "").strip(),
                    "content": str(result.get("content") or "").strip(),
                }
                for _fld in ("learning_objectives", "key_terms", "references", "quiz_questions", "youtube_urls"):
                    if isinstance(result.get(_fld), list) and result[_fld]:
                        sub_created_main_block[_fld] = result[_fld]
                        
            sub_tool_results.append(tool_result_entry)
            sub_messages.append({
                "role": "tool",
                "tool_call_id": tool_id,
                "content": json.dumps(result),
            })
            
    if sub_created_main_block:
        final_content = sub_created_main_block.get("content") or final_content
        
    return {
        "content": final_content,
        "tool_results": sub_tool_results,
        "created_main_block": sub_created_main_block,
    }


def run_agent_with_session(
    session,
    user_message,
    model=None,
    max_turns=15,
    verbose=True,
    extra_system_message=None,
    persist_block=True,
    block_id=None,
    files=None,
    searchable_files=None,
    web_search=False,
    stream_text_callback=None,
    stream_reasoning_callback=None,
    topic_name=None,
    attachment_metadata=None,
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
    
    model = model or os.getenv("OPENAI_MODEL", "gpt-5.4")
    gemini_request = is_gemini_model(model)
    
    # Add user message to session, including attachment metadata for persistence.
    session.add_user_message(user_message, attachments=attachment_metadata)
    persisted_attachments = None
    if session.messages and isinstance(session.messages[-1], dict):
        maybe_attachments = session.messages[-1].get("attachments")
        if isinstance(maybe_attachments, list):
            persisted_attachments = maybe_attachments

    def _mark_attachment(
        attachment_index,
        *,
        index_status=None,
        index_error=None,
        file_search_file_id=None,
    ):
        if not isinstance(persisted_attachments, list):
            return
        if not isinstance(attachment_index, int):
            return
        if attachment_index < 0 or attachment_index >= len(persisted_attachments):
            return

        attachment = persisted_attachments[attachment_index]
        if not isinstance(attachment, dict):
            return

        if isinstance(index_status, str) and index_status.strip():
            attachment["index_status"] = index_status.strip()
        if isinstance(index_error, str) and index_error.strip():
            attachment["index_error"] = index_error.strip()
        elif index_error == "":
            attachment.pop("index_error", None)
        if isinstance(file_search_file_id, str) and file_search_file_id.strip():
            attachment["file_search_file_id"] = file_search_file_id.strip()
    
    # Get messages from session context
    messages = copy.deepcopy(session.get_context_messages())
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
    _apply_runtime_policy_instructions(messages, user_message, web_search=web_search)


    # ---------------------------------------------------------
    # Pre-Flight Context check (only for root blocks, i.e., new requests)
    # ---------------------------------------------------------

    # Determine max tokens based on explanation depth
    depth = (session.user_profile or {}).get("explanation_depth", "Medium")
    if depth == "Long":
        max_tokens_limit = 80000
    elif depth == "Medium":
        max_tokens_limit = 50000
    else:
        max_tokens_limit = 20000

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
    generation_tracker = _new_generation_tracker()

    # ---------------------------------------------------------
    # OpenAI File Search Setup (must happen before pre-flight)
    # ---------------------------------------------------------
    vector_store_id = getattr(session, "openai_vector_store_id", None)
    enable_file_search = False

    if searchable_files and (model.startswith("gpt") or gemini_request):
        upload_records = []
        for sf in searchable_files:
            filename = str(sf.get("filename") or "file")
            mime_type = str(sf.get("type") or "")
            attachment_index = sf.get("attachment_index")
            content = sf.get("content")

            if not isinstance(content, (bytes, bytearray)):
                _mark_attachment(
                    attachment_index,
                    index_status="failed",
                    index_error="Missing file content for indexing.",
                )
                continue

            if not _is_openai_file_search_supported(filename, mime_type):
                _mark_attachment(
                    attachment_index,
                    index_status="skipped_unsupported",
                    index_error="File type is not supported by OpenAI File Search.",
                )
                continue

            try:
                fid = openai_upload_file(bytes(content), filename=filename)
                if not fid:
                    raise LLMError("Missing OpenAI file id after upload")
                upload_records.append(
                    {
                        "file_id": fid,
                        "attachment_index": attachment_index,
                    }
                )
                _mark_attachment(
                    attachment_index,
                    index_status="pending",
                    file_search_file_id=fid,
                    index_error="",
                )
            except Exception as e:
                print(f"Error uploading {filename} to OpenAI: {e}")
                _mark_attachment(
                    attachment_index,
                    index_status="failed",
                    index_error=str(e),
                )

        created_with_file_ids = set()
        if upload_records:
            try:
                if not vector_store_id:
                    initial_file_ids = [
                        str(record.get("file_id") or "").strip()
                        for record in upload_records
                        if str(record.get("file_id") or "").strip()
                    ]
                    if not initial_file_ids:
                        print(
                            "Skipping vector store creation for session "
                            f"{session.id}: no valid file ids after upload_records={len(upload_records)}"
                        )
                        for record in upload_records:
                            _mark_attachment(
                                record.get("attachment_index"),
                                index_status="failed",
                                index_error="File upload did not return a valid file id for indexing.",
                            )
                        upload_records = []
                    else:
                        vector_store_id = openai_create_vector_store(
                            f"Session {session.id[:8]}",
                            file_ids=initial_file_ids,
                        )
                        session.openai_vector_store_id = vector_store_id
                        created_with_file_ids = set(initial_file_ids)
            except Exception as e:
                if upload_records:
                    print(f"Error creating vector store for session {session.id}: {e}")
                    for record in upload_records:
                        _mark_attachment(
                            record.get("attachment_index"),
                            index_status="failed",
                            index_error=f"Vector store creation failed: {e}",
                        )
                    upload_records = []

        if upload_records and vector_store_id:
            try:
                all_file_ids = [record["file_id"] for record in upload_records]
                index_results = {}

                # For brand-new vector stores, files may already be attached at create time.
                # Poll readiness so first-turn retrieval can use them.
                if created_with_file_ids:
                    created_results = openai_wait_for_vector_store_files(
                        vector_store_id,
                        list(created_with_file_ids),
                    )
                    if isinstance(created_results, dict):
                        index_results.update(created_results)

                # Existing vector stores still ingest files via file_batches.create_and_poll.
                remaining_file_ids = [fid for fid in all_file_ids if fid not in created_with_file_ids]
                if remaining_file_ids:
                    added_results = openai_add_files_to_vector_store(vector_store_id, remaining_file_ids)
                    if isinstance(added_results, dict):
                        index_results.update(added_results)

                for record in upload_records:
                    file_id = record.get("file_id")
                    status_payload = index_results.get(file_id, {"status": "indexed"})
                    status = str(status_payload.get("status") or "").strip().lower()
                    error_message = str(status_payload.get("error") or "").strip()
                    attachment_index = record.get("attachment_index")

                    if status == "indexed":
                        _mark_attachment(
                            attachment_index,
                            index_status="indexed",
                            file_search_file_id=file_id,
                            index_error="",
                        )
                    elif status == "pending":
                        _mark_attachment(
                            attachment_index,
                            index_status="pending",
                            file_search_file_id=file_id,
                        )
                    else:
                        _mark_attachment(
                            attachment_index,
                            index_status="failed",
                            file_search_file_id=file_id,
                            index_error=error_message or "File indexing failed.",
                        )
            except Exception as e:
                print(f"Error adding files to vector store {vector_store_id}: {e}")
                for record in upload_records:
                    _mark_attachment(
                        record.get("attachment_index"),
                        index_status="failed",
                        file_search_file_id=record.get("file_id"),
                        index_error=str(e),
                    )

    if vector_store_id:
        enable_file_search = True
        if gemini_request:
            _insert_system_instruction(
                messages,
                (
                    "Uploaded document retrieval is available via search_uploaded_documents. "
                    "Use it before asking the user to paste document text. "
                    "When citing results, include relevant excerpt details."
                ),
            )
        else:
            _insert_system_instruction(
                messages,
                (
                    "File search context is available for this session. "
                    "When the user asks about uploaded documents, use file_search results first. "
                    "Do not ask the user to paste the document text unless retrieval fails."
                ),
            )

    # --- Pre-Flight Check ---
    # Only if this is a main block generation (depth 0)

    is_main_block = False
    if hasattr(session, 'blocks') and session.blocks:
        if block_id:
            for b in session.blocks:
                if b.id == block_id and b.depth == 0:
                    is_main_block = True
                    break
        else:
             # Assume new block is main if block_id is none and no persist_block?
             is_main_block = True
    else:
        is_main_block = True

    if is_main_block:
        is_ready, pre_flight_content = assess_context_or_answer_simple(
            session,
            user_message,
            model,
            web_search,
            usage_tracker=generation_tracker,
            session_messages=messages,
            enable_file_search=enable_file_search,
            vector_store_id=vector_store_id,
        )
        if not is_ready:
            if enable_file_search and _looks_like_file_access_failure(pre_flight_content or ""):
                response_block.content = (
                    "I can use your uploaded file directly. "
                    "Do you want a high-level summary, a detailed section-by-section summary, "
                    "or only key takeaways?"
                )
                response_block.metadata["response_kind"] = "clarification"
                response_block.metadata["clarification_sanitized"] = True
                response_block.metadata["file_search_clarification"] = True
            else:
                response_block.content = pre_flight_content
                response_block.metadata["response_kind"] = "clarification"
            _finalize_generation_usage(session, response_block, generation_tracker, model)
            session.add_assistant_message(response_block.content)
            if persist_block:
                session.add_block(response_block)
            return response_block

    forced_tool_choice = None
    active_tools = _tools_for_request(
        web_search,
        include_uploaded_documents_search=bool(gemini_request and vector_store_id),
    )
    created_main_block = None
    should_stream = callable(stream_text_callback) or callable(stream_reasoning_callback)
    
    if is_main_block:
        if verbose:
            print("\n--- Running Orchestrator ---")
        sections = run_orchestrator(
            messages=messages,
            model=model,
            max_tokens=max_tokens_limit,
            enable_web_search=web_search,
        )
        
        final_content_parts = []
        all_tool_results = []
        combined_main_block = {}
        
        def _exec_sub(section):
            return run_subagent(
                session=session,
                section=section,
                messages=messages,
                model=model,
                active_tools=active_tools,
                max_tokens_limit=max_tokens_limit,
                web_search=web_search,
                enable_file_search=enable_file_search,
                vector_store_id=vector_store_id,
                usage_tracker=generation_tracker,
                verbose=verbose,
            )

        if verbose:
            print(f"--- Running {len(sections)} Sub-agents in parallel ---")
            
        with concurrent.futures.ThreadPoolExecutor(max_workers=min(10, max(1, len(sections)))) as executor:
            sub_results = list(executor.map(_exec_sub, sections))
            
        for res in sub_results:
            if res.get("content"):
                final_content_parts.append(res["content"])
            if res.get("tool_results"):
                all_tool_results.extend(res["tool_results"])
            
            cmb = res.get("created_main_block")
            if cmb:
                if cmb.get("title") and not combined_main_block.get("title"):
                    combined_main_block["title"] = cmb["title"]
                if cmb.get("summary") and not combined_main_block.get("summary"):
                    combined_main_block["summary"] = cmb["summary"]
                for _fld in ("learning_objectives", "key_terms", "references", "quiz_questions", "youtube_urls"):
                    if cmb.get(_fld):
                        combined_main_block.setdefault(_fld, []).extend(cmb[_fld])
                        
        combined_text = "\n\n".join(final_content_parts)
        combined_main_block["content"] = combined_text
        response_block.content = combined_text
        
        if enable_file_search and _looks_like_file_access_failure(combined_text):
            response_block.content = (
                "I can use your uploaded file directly. "
                "Do you want a high-level summary, a detailed section-by-section summary, "
                "or only key takeaways?"
            )
            response_block.metadata["response_kind"] = "clarification"
            response_block.metadata["clarification_sanitized"] = True
            response_block.metadata["file_search_clarification"] = True
        else:
            if combined_main_block.get("title"):
                response_block.metadata["generated_title"] = combined_main_block["title"]
            if combined_main_block.get("summary"):
                response_block.metadata["generated_summary"] = combined_main_block["summary"]
            
            content_nodes = _build_content_nodes(
                combined_main_block,
                all_tool_results,
            )
            if content_nodes:
                response_block.metadata["content_nodes"] = content_nodes
            elif not (response_block.content or "").strip():
                response_block.content = (
                    "I couldn't assemble a usable response for that request. "
                    "Please try again."
                )
                response_block.metadata["empty_generation_fallback"] = True
            
            response_block.metadata["response_kind"] = "answer"
            depth_val = (session.user_profile or {}).get("explanation_depth", "Medium")
            response_block.metadata["explanation_depth"] = depth_val
            response_block.metadata["tool_results"] = all_tool_results
            
            # Subagents called tools, update session messages conceptually if needed (omitted to keep context clean)
            
        _finalize_generation_usage(session, response_block, generation_tracker, model)
        session.add_assistant_message(response_block.content)
        if persist_block:
            session.add_block(response_block)
        return response_block

    # --- Fallback for non-main blocks (threading, clarification) ---
    for turn in range(max_turns):
        if verbose:
            print(f"\n--- Turn {turn + 1} ---")
        
        try:
            if should_stream:
                response = llm_chat_stream(
                    messages,
                    model=model,
                    tools=active_tools,
                    tool_choice=forced_tool_choice if turn == 0 and forced_tool_choice else "auto",
                    max_tokens=max_tokens_limit,
                    timeout=120,
                    enable_web_search=web_search,
                    enable_file_search=enable_file_search,
                    vector_store_id=vector_store_id,
                    include_reasoning=True,
                    on_text_delta=stream_text_callback,
                    on_reasoning_delta=stream_reasoning_callback,
                )
            else:
                response = llm_chat(
                    messages,
                    model=model,
                    tools=active_tools,
                    tool_choice=forced_tool_choice if turn == 0 and forced_tool_choice else "auto",
                    max_tokens=max_tokens_limit,
                    timeout=120,
                    enable_web_search=web_search,
                    enable_file_search=enable_file_search,
                    vector_store_id=vector_store_id,
                    include_reasoning=True,
                )
            _record_generation_usage(generation_tracker, response)
        except LLMError as e:
            if verbose:
                print(f"Error: {e}")
            response_block.content = f"Error: {e}"
            response_block.metadata["error"] = str(e)
            _finalize_generation_usage(session, response_block, generation_tracker, model)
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
            assistant_message_content = content or ""
            if isinstance(created_main_block, dict):
                response_block.content = str(created_main_block.get("content") or "")
                if enable_file_search and _looks_like_file_access_failure(response_block.content or ""):
                    response_block.content = (
                        "I can use your uploaded file directly. "
                        "Do you want a high-level summary, a detailed section-by-section summary, "
                        "or only key takeaways?"
                    )
                    response_block.metadata["response_kind"] = "clarification"
                    response_block.metadata["clarification_sanitized"] = True
                    response_block.metadata["file_search_clarification"] = True
                else:
                    if created_main_block.get("title"):
                        response_block.metadata["generated_title"] = created_main_block["title"]
                    if created_main_block.get("summary"):
                        response_block.metadata["generated_summary"] = created_main_block["summary"]
                    # Assemble structured content_nodes from tool output + media.
                    content_nodes = _build_content_nodes(
                        created_main_block,
                        response_block.metadata.get("tool_results", []),
                    )
                    if content_nodes:
                        response_block.metadata["content_nodes"] = content_nodes
                    elif not (response_block.content or "").strip():
                        response_block.content = (
                            "I couldn't assemble a usable response for that request. "
                            "Please try again."
                        )
                        response_block.metadata["empty_generation_fallback"] = True
                    response_block.metadata["response_kind"] = "answer"
                    if is_main_block:
                        depth_val = (session.user_profile or {}).get("explanation_depth", "Medium")
                        response_block.metadata["explanation_depth"] = depth_val
                assistant_message_content = response_block.content
            else:
                if enable_file_search and _looks_like_file_access_failure(content or ""):
                    response_block.content = (
                        "I can use your uploaded file directly. "
                        "Do you want a high-level summary, a detailed section-by-section summary, "
                        "or only key takeaways?"
                    )
                    response_block.metadata["response_kind"] = "clarification"
                    response_block.metadata["clarification_sanitized"] = True
                    response_block.metadata["file_search_clarification"] = True
                    assistant_message_content = response_block.content
                else:
                    missing_ctx = _context_missing_fields(session.user_profile or {})
                    # Depth control: fallback to direct content if depth is 'Short' or if AI wrote a long explanation correctly.
                    is_short = (session.user_profile or {}).get("explanation_depth") == "Short"
                    if (is_short or not missing_ctx) and not _is_concise_clarification(content or ""):
                        response_block.content = content or ""
                        response_block.metadata["response_kind"] = "answer"
                        response_block.metadata["fallback_answer"] = True
                        if is_main_block:
                            depth_val = (session.user_profile or {}).get("explanation_depth", "Medium")
                            response_block.metadata["explanation_depth"] = depth_val
                        assistant_message_content = response_block.content
                    else:
                        response_block.content = _sanitize_clarification_response(content or "", session=session)
                        response_block.metadata["response_kind"] = "clarification"
                        response_block.metadata["clarification_sanitized"] = True
                        response_block.metadata["clarification_missing_context"] = missing_ctx
                        assistant_message_content = response_block.content
            _finalize_generation_usage(session, response_block, generation_tracker, model)
            session.add_assistant_message(assistant_message_content)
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

            if callable(stream_reasoning_callback) and name == "generate_math_animation":
                try:
                    stream_reasoning_callback("Generating math animation. This step can take around 20 seconds.\n")
                except Exception:
                    pass
            
            result = execute_tool(name, arguments, session=session)
            
            if verbose:
                print(f"  Result: {json.dumps(result, indent=2)[:300]}...")

            if callable(stream_reasoning_callback) and name == "generate_math_animation":
                try:
                    if isinstance(result, dict) and result.get("success"):
                        stream_reasoning_callback("Math animation generated. Continuing response composition.\n")
                    else:
                        stream_reasoning_callback("Math animation step finished with an issue. Continuing with available context.\n")
                except Exception:
                    pass
            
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
            
            if name == "create_main_block" and result.get("success"):
                created_main_block = {
                    "title": str(result.get("title") or "").strip(),
                    "summary": str(result.get("summary") or "").strip(),
                    "content": str(result.get("content") or "").strip(),
                }
                # Carry through structured fields for content_nodes assembly.
                for _fld in ("learning_objectives", "key_terms", "references", "quiz_questions", "youtube_urls"):
                    if isinstance(result.get(_fld), list) and result[_fld]:
                        created_main_block[_fld] = result[_fld]
            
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
    _finalize_generation_usage(session, response_block, generation_tracker, model)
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
