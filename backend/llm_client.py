import json
import os
import time
import urllib.error
import urllib.request
from typing import Any, Callable, Dict, List, Optional


class LLMError(Exception):
    pass


DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"


def _get_hf_token(explicit_token=None):
    if explicit_token:
        return explicit_token
    env_token = os.getenv("HF_TOKEN")
    if env_token:
        return env_token
    try:
        from huggingface_hub import HfFolder

        return HfFolder.get_token()
    except Exception:
        return None


def _http_post_json(url, payload, headers=None, timeout=30):
    data = json.dumps(payload).encode("utf-8")
    print(f"DEBUG: calling {url} with timeout={timeout}")
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json")
    if headers:
        for key, value in headers.items():
            req.add_header(key, value)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.getcode(), resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8") if exc.fp else ""
        return exc.code, body


def hf_generate_text(
    prompt,
    model="gpt2",
    max_new_tokens=128,
    temperature=0.7,
    top_p=0.9,
    timeout=30,
    token=None,
    api_url=None,
):
    api_url = api_url or f"https://router.huggingface.co/hf-inference/models/{model}"
    headers = {}
    token = _get_hf_token(token)
    if token:
        headers["Authorization"] = f"Bearer {token}"
    payload = {
        "inputs": prompt,
        "parameters": {
            "max_new_tokens": max_new_tokens,
            "temperature": temperature,
            "top_p": top_p,
        },
    }
    status, text = _http_post_json(api_url, payload, headers=headers, timeout=timeout)
    try:
        data = json.loads(text) if text else None
    except json.JSONDecodeError:
        data = None
    if status >= 400:
        if isinstance(data, dict) and data.get("error"):
            raise LLMError(f"Hugging Face error ({status}): {data['error']}")
        raise LLMError(f"Hugging Face error ({status}): {text}")
    if isinstance(data, list) and data and "generated_text" in data[0]:
        return data[0]["generated_text"]
    if isinstance(data, dict) and data.get("generated_text"):
        return data["generated_text"]
    raise LLMError("Unexpected Hugging Face response format")


def _normalize_content(content: Any) -> str:
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        # Best effort for structured content parts.
        parts = []
        for part in content:
            if isinstance(part, dict):
                text = part.get("text")
                if isinstance(text, str):
                    parts.append(text)
            elif isinstance(part, str):
                parts.append(part)
        return "\n".join(parts)
    return str(content)


def _normalize_user_content_for_responses(content: Any) -> List[Dict[str, Any]]:
    """
    Normalize user message content for Responses API multimodal input.
    """
    if isinstance(content, str):
        return [{"type": "input_text", "text": content}]

    if isinstance(content, list):
        normalized_parts: List[Dict[str, Any]] = []
        for part in content:
            if isinstance(part, str):
                normalized_parts.append({"type": "input_text", "text": part})
                continue
            if not isinstance(part, dict):
                continue

            part_type = str(part.get("type") or "").strip()

            if part_type == "input_text":
                text = part.get("text")
                if isinstance(text, str):
                    normalized_parts.append({"type": "input_text", "text": text})
                continue

            if part_type == "input_image":
                image_url = part.get("image_url")
                if isinstance(image_url, str) and image_url:
                    normalized = {"type": "input_image", "image_url": image_url}
                    if isinstance(part.get("detail"), str) and part.get("detail"):
                        normalized["detail"] = part["detail"]
                    normalized_parts.append(normalized)
                continue

            # Backward compatibility with chat-completions style image_url content parts.
            if part_type == "image_url":
                image_url_value = part.get("image_url")
                if isinstance(image_url_value, dict):
                    image_url_value = image_url_value.get("url")
                if isinstance(image_url_value, str) and image_url_value:
                    normalized_parts.append({"type": "input_image", "image_url": image_url_value})
                continue

            text = part.get("text")
            if isinstance(text, str):
                normalized_parts.append({"type": "input_text", "text": text})

        if normalized_parts:
            return normalized_parts

    if content is None:
        return [{"type": "input_text", "text": ""}]

    return [{"type": "input_text", "text": str(content)}]


def _normalize_openai_base_url(base_url: str | None) -> str:
    """
    Normalize OpenAI base URL so the SDK points at the API root.

    Accepts common misconfigurations:
    - https://api.openai.com      -> https://api.openai.com/v1
    - https://api.openai.com/v1/  -> https://api.openai.com/v1
    - .../v1/responses            -> .../v1
    """
    if not base_url or not str(base_url).strip():
        return DEFAULT_OPENAI_BASE_URL

    normalized = str(base_url).strip().rstrip("/")

    if normalized.endswith("/responses"):
        normalized = normalized[: -len("/responses")]

    if normalized == "https://api.openai.com":
        normalized = DEFAULT_OPENAI_BASE_URL

    return normalized


def _convert_tools_for_responses(tools: List[Dict[str, Any]] | None) -> List[Dict[str, Any]] | None:
    if not tools:
        return None

    converted: List[Dict[str, Any]] = []
    for tool in tools:
        if tool.get("type") != "function":
            converted.append(tool)
            continue

        fn = tool.get("function", {})
        name = fn.get("name")
        if not name:
            continue

        converted.append(
            {
                "type": "function",
                "name": name,
                "description": fn.get("description", ""),
                "parameters": fn.get("parameters", {"type": "object", "properties": {}}),
            }
        )
    return converted


def _ensure_file_search_tool(
    tools: List[Dict[str, Any]],
    *,
    enable_file_search: bool,
    vector_store_id: str | None,
) -> List[Dict[str, Any]]:
    if not enable_file_search:
        return tools

    updated = list(tools)
    existing_idx = None
    for idx, tool in enumerate(updated):
        if isinstance(tool, dict) and tool.get("type") == "file_search":
            existing_idx = idx
            break

    if existing_idx is None:
        if vector_store_id:
            updated.append({"type": "file_search", "vector_store_ids": [vector_store_id]})
        else:
            updated.append({"type": "file_search"})
        return updated

    existing = dict(updated[existing_idx])
    if vector_store_id and not existing.get("vector_store_ids"):
        existing["vector_store_ids"] = [vector_store_id]
    updated[existing_idx] = existing
    return updated


def _convert_messages_to_responses_input(messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Convert chat-completions style message history into Responses API input items.
    """
    items: List[Dict[str, Any]] = []

    for msg in messages:
        role = msg.get("role")

        if role in {"system", "assistant"}:
            items.append(
                {
                    "role": role,
                    "content": _normalize_content(msg.get("content")),
                }
            )

            # If this assistant turn included tool calls, include them as typed items
            # so subsequent tool outputs can be matched by call_id.
            if role == "assistant":
                for tool_call in msg.get("tool_calls") or []:
                    function = tool_call.get("function", {})
                    name = function.get("name")
                    if not name:
                        continue

                    raw_arguments = function.get("arguments", "{}")
                    if not isinstance(raw_arguments, str):
                        raw_arguments = json.dumps(raw_arguments)

                    call_id = tool_call.get("id") or tool_call.get("call_id")
                    if not call_id:
                        continue

                    items.append(
                        {
                            "type": "function_call",
                            "call_id": call_id,
                            "name": name,
                            "arguments": raw_arguments,
                        }
                    )

            continue

        if role == "user":
            items.append(
                {
                    "role": "user",
                    "content": _normalize_user_content_for_responses(msg.get("content")),
                }
            )
            continue

        if role == "tool":
            call_id = msg.get("tool_call_id")
            if not call_id:
                continue

            items.append(
                {
                    "type": "function_call_output",
                    "call_id": call_id,
                    "output": _normalize_content(msg.get("content")),
                }
            )
            continue

    return items


def _extract_response_content(response: Any) -> str | None:
    text = getattr(response, "output_text", None)
    if text:
        return text

    output_items = getattr(response, "output", None) or []
    text_parts: List[str] = []
    for item in output_items:
        if getattr(item, "type", "") != "message":
            continue

        item_content = getattr(item, "content", None) or []
        for part in item_content:
            part_type = getattr(part, "type", "")
            if part_type in {"output_text", "text"}:
                value = getattr(part, "text", None)
                if value:
                    text_parts.append(value)

    if text_parts:
        return "\n".join(text_parts)
    return None


def _extract_tool_calls(response: Any) -> List[Dict[str, Any]]:
    output_items = getattr(response, "output", None) or []
    calls: List[Dict[str, Any]] = []

    for item in output_items:
        if getattr(item, "type", "") != "function_call":
            continue

        name = getattr(item, "name", None)
        if not name:
            continue

        arguments = getattr(item, "arguments", "{}")
        if not isinstance(arguments, str):
            arguments = json.dumps(arguments)

        call_id = getattr(item, "call_id", None) or getattr(item, "id", None)
        if not call_id:
            continue

        calls.append(
            {
                "id": call_id,
                "type": "function",
                "function": {
                    "name": name,
                    "arguments": arguments,
                },
            }
        )

    return calls


def _extract_reasoning_summary(response: Any) -> str | None:
    """
    Extract model-provided reasoning summaries from Responses output items.
    """
    output_items = getattr(response, "output", None) or []
    summaries: List[str] = []

    for item in output_items:
        if getattr(item, "type", "") != "reasoning":
            continue

        summary_items = getattr(item, "summary", None) or []
        if isinstance(summary_items, dict):
            summary_items = [summary_items]

        for summary in summary_items:
            text = None
            if isinstance(summary, str):
                text = summary
            elif isinstance(summary, dict):
                text = summary.get("text")
            else:
                text = getattr(summary, "text", None)

            if isinstance(text, str) and text.strip():
                summaries.append(text.strip())

    if not summaries:
        return None

    return "\n\n".join(summaries)


def _to_plain_dict(value: Any) -> Dict[str, Any]:
    if value is None:
        return {}
    if isinstance(value, dict):
        return value
    model_dump = getattr(value, "model_dump", None)
    if callable(model_dump):
        dumped = model_dump()
        if isinstance(dumped, dict):
            return dumped
    to_dict = getattr(value, "to_dict", None)
    if callable(to_dict):
        dumped = to_dict()
        if isinstance(dumped, dict):
            return dumped
    if hasattr(value, "__dict__"):
        raw = dict(getattr(value, "__dict__", {}) or {})
        return {k: v for k, v in raw.items() if not k.startswith("_")}
    return {}


def _to_int(value: Any) -> int:
    try:
        return int(value)
    except Exception:
        return 0


def _extract_openai_usage(response: Any) -> Dict[str, Any] | None:
    usage_obj = getattr(response, "usage", None)
    usage = _to_plain_dict(usage_obj)
    if not usage:
        return None

    input_tokens = _to_int(usage.get("input_tokens"))
    output_tokens = _to_int(usage.get("output_tokens"))
    total_tokens = _to_int(usage.get("total_tokens")) or (input_tokens + output_tokens)

    input_details = _to_plain_dict(usage.get("input_tokens_details"))
    output_details = _to_plain_dict(usage.get("output_tokens_details"))

    cached_tokens = _to_int(input_details.get("cached_tokens"))
    reasoning_tokens = _to_int(output_details.get("reasoning_tokens"))

    normalized: Dict[str, Any] = {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": total_tokens,
        "input_tokens_details": {
            "cached_tokens": cached_tokens,
        },
        "output_tokens_details": {
            "reasoning_tokens": reasoning_tokens,
        },
    }
    return normalized


def _read_event_field(event: Any, field: str, default: Any = None) -> Any:
    if isinstance(event, dict):
        return event.get(field, default)
    return getattr(event, field, default)


def _extract_stream_text_delta(event: Any) -> str:
    event_type = str(_read_event_field(event, "type", "") or "")
    if event_type == "response.output_text.delta":
        delta = _read_event_field(event, "delta", "")
        if isinstance(delta, str):
            return delta
        if delta is None:
            return ""
        return str(delta)
    return ""


def _extract_stream_reasoning_delta(event: Any) -> str:
    event_type = str(_read_event_field(event, "type", "") or "")
    if event_type in {"response.reasoning_summary_text.delta", "response.reasoning_text.delta"}:
        delta = _read_event_field(event, "delta", "")
        if isinstance(delta, str):
            return delta
        if delta is None:
            return ""
        return str(delta)
    return ""


def _convert_messages_for_gemini(messages: List[Dict[str, Any]]) -> tuple[str | None, str]:
    """
    Convert chat-style messages into a Gemini-compatible system instruction + prompt text.
    """
    system_parts: List[str] = []
    convo_parts: List[str] = []

    for msg in messages or []:
        role = msg.get("role")
        content = _normalize_content(msg.get("content")).strip()
        if not content:
            continue

        if role == "system":
            system_parts.append(content)
        elif role == "user":
            convo_parts.append(f"User: {content}")
        elif role == "assistant":
            convo_parts.append(f"Assistant: {content}")
        elif role == "tool":
            convo_parts.append(f"Tool: {content}")
        else:
            convo_parts.append(content)

    system_instruction = "\n\n".join(system_parts) if system_parts else None
    prompt = "\n\n".join(convo_parts).strip() or ""
    return system_instruction, prompt


def _extract_gemini_content(response: Any) -> str | None:
    text = getattr(response, "text", None)
    if isinstance(text, str) and text.strip():
        return text

    candidates = getattr(response, "candidates", None) or []
    text_parts: List[str] = []
    for candidate in candidates:
        content = getattr(candidate, "content", None)
        parts = getattr(content, "parts", None) if content else None
        if not parts:
            continue
        for part in parts:
            part_text = getattr(part, "text", None)
            if isinstance(part_text, str) and part_text.strip():
                text_parts.append(part_text)

    if text_parts:
        return "\n".join(text_parts)
    return None


def _convert_tools_for_gemini(tools: List[Dict[str, Any]] | None) -> List[Dict[str, Any]]:
    if not tools:
        return []

    declarations: List[Dict[str, Any]] = []
    for tool in tools:
        if not isinstance(tool, dict) or tool.get("type") != "function":
            continue
        fn = tool.get("function", {})
        name = str(fn.get("name") or "").strip()
        if not name:
            continue
        declarations.append(
            {
                "name": name,
                "description": str(fn.get("description") or ""),
                "parameters": fn.get("parameters") or {"type": "object", "properties": {}},
            }
        )

    if not declarations:
        return []
    return [{"function_declarations": declarations}]


def _extract_named_tool_choice(tool_choice: Any) -> str | None:
    if isinstance(tool_choice, str):
        normalized = tool_choice.strip()
        if normalized and normalized.lower() not in {"auto", "none"}:
            return normalized
        return None

    if not isinstance(tool_choice, dict):
        return None

    choice_type = str(tool_choice.get("type") or "").strip().lower()
    if choice_type == "function":
        fn = tool_choice.get("function", {})
        if isinstance(fn, dict):
            name = str(fn.get("name") or "").strip()
            return name or None
    if choice_type == "tool":
        name = str(tool_choice.get("name") or "").strip()
        return name or None
    return None


def _convert_tool_choice_for_gemini(tool_choice: Any) -> Dict[str, Any] | None:
    if tool_choice is None:
        return None

    if isinstance(tool_choice, str):
        normalized = tool_choice.strip().lower()
        if normalized in {"", "auto"}:
            return None
        if normalized == "none":
            return {"function_calling_config": {"mode": "NONE"}}

    forced_name = _extract_named_tool_choice(tool_choice)
    if forced_name:
        return {
            "function_calling_config": {
                "mode": "ANY",
                "allowed_function_names": [forced_name],
            }
        }
    return None


def _convert_tool_choice_for_responses(tool_choice: Any) -> Any:
    if tool_choice is None:
        return None

    if isinstance(tool_choice, str):
        normalized = tool_choice.strip().lower()
        if normalized in {"", "auto"}:
            return "auto"
        if normalized in {"none", "required"}:
            return normalized
        return {"type": "function", "name": tool_choice.strip()}

    forced_name = _extract_named_tool_choice(tool_choice)
    if forced_name:
        return {"type": "function", "name": forced_name}

    if isinstance(tool_choice, dict):
        choice_type = str(tool_choice.get("type") or "").strip().lower()
        if choice_type in {"auto", "none", "required"}:
            return choice_type
        if choice_type in {
            "file_search",
            "web_search_preview",
            "web_search_preview_2025_03_11",
            "computer_use_preview",
            "image_generation",
            "code_interpreter",
        }:
            return {"type": choice_type}

    return None


def _normalize_gemini_call_id(name: str, raw_id: Any, idx: int) -> str:
    raw = str(raw_id or "").strip()
    if raw:
        return raw
    return f"gemini_call_{name or 'tool'}_{idx}"


def _extract_gemini_tool_calls(response: Any) -> List[Dict[str, Any]] | None:
    calls: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()

    function_calls = getattr(response, "function_calls", None) or []
    for idx, call in enumerate(function_calls):
        name = str(getattr(call, "name", "") or "").strip()
        if not name:
            continue
        args = getattr(call, "args", None)
        if not isinstance(args, dict):
            args = args or {}
        call_id = _normalize_gemini_call_id(name, getattr(call, "id", None), idx)
        if call_id in seen_ids:
            continue
        seen_ids.add(call_id)
        calls.append(
            {
                "id": call_id,
                "type": "function",
                "function": {
                    "name": name,
                    "arguments": json.dumps(args),
                },
            }
        )

    if calls:
        return calls

    candidates = getattr(response, "candidates", None) or []
    dynamic_idx = 0
    for candidate in candidates:
        content = getattr(candidate, "content", None)
        parts = getattr(content, "parts", None) if content else None
        if not parts:
            continue
        for part in parts:
            fn_call = getattr(part, "function_call", None)
            if not fn_call and isinstance(part, dict):
                fn_call = part.get("function_call")
            if not fn_call:
                continue

            name = str(getattr(fn_call, "name", "") or "")
            if not name and isinstance(fn_call, dict):
                name = str(fn_call.get("name") or "")
            name = name.strip()
            if not name:
                continue

            args = getattr(fn_call, "args", None)
            if args is None and isinstance(fn_call, dict):
                args = fn_call.get("args")
            if not isinstance(args, dict):
                args = args or {}
            call_id = _normalize_gemini_call_id(name, getattr(fn_call, "id", None), dynamic_idx)
            dynamic_idx += 1
            if call_id in seen_ids:
                continue
            seen_ids.add(call_id)
            calls.append(
                {
                    "id": call_id,
                    "type": "function",
                    "function": {
                        "name": name,
                        "arguments": json.dumps(args),
                    },
                }
            )

    return calls or None


def _build_gemini_config(
    genai_types: Any,
    *,
    temperature: float | None,
    max_tokens: int,
    system_instruction: str | None,
    tools: List[Dict[str, Any]] | None,
    tool_choice: Any,
    enable_web_search: bool,
) -> tuple[Any, bool]:
    config_kwargs: Dict[str, Any] = {"max_output_tokens": max_tokens}
    if temperature is not None:
        config_kwargs["temperature"] = temperature
    if system_instruction:
        config_kwargs["system_instruction"] = system_instruction

    gemini_tools = _convert_tools_for_gemini(tools)
    if gemini_tools:
        config_kwargs["tools"] = gemini_tools

    if enable_web_search:
        config_kwargs.setdefault("tools", []).append({"google_search": {}})

    tool_config = _convert_tool_choice_for_gemini(tool_choice)
    if tool_config:
        config_kwargs["tool_config"] = tool_config

    try:
        config = genai_types.GenerateContentConfig(**config_kwargs)
    except Exception:
        config = config_kwargs
    return config, bool(enable_web_search)


def gemini_chat(
    messages,
    model="gemini-3-flash-preview",
    temperature=0.7,
    max_tokens=16192,
    timeout=30,
    api_key=None,
    tools=None,
    tool_choice=None,
    enable_web_search=False,
    include_reasoning=False,
    **_kwargs,
):
    """
    Send a request using the Google GenAI SDK (Gemini API).
    """
    api_key = api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise LLMError("Missing GEMINI_API_KEY (or GOOGLE_API_KEY)")

    try:
        from google import genai
        from google.genai import types as genai_types
    except Exception as exc:
        raise LLMError(f"Google GenAI SDK import failed: {exc}") from exc

    system_instruction, prompt = _convert_messages_for_gemini(messages)
    config, has_google_search = _build_gemini_config(
        genai_types,
        temperature=temperature,
        max_tokens=max_tokens,
        system_instruction=system_instruction,
        tools=tools,
        tool_choice=tool_choice,
        enable_web_search=enable_web_search,
    )

    client = genai.Client(api_key=api_key, http_options={"timeout": timeout * 1000})
    try:
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=config,
        )
    except Exception as exc:
        if has_google_search:
            message = str(exc).lower()
            if "google_search" in message or "grounding" in message:
                retry_config, _ = _build_gemini_config(
                    genai_types,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    system_instruction=system_instruction,
                    tools=tools,
                    tool_choice=tool_choice,
                    enable_web_search=False,
                )
                try:
                    response = client.models.generate_content(
                        model=model,
                        contents=prompt,
                        config=retry_config,
                    )
                except Exception as retry_exc:
                    raise LLMError(f"Gemini API error: {retry_exc}") from retry_exc
            else:
                raise LLMError(f"Gemini API error: {exc}") from exc
        else:
            raise LLMError(f"Gemini API error: {exc}") from exc

    content = _extract_gemini_content(response)
    tool_calls = _extract_gemini_tool_calls(response)
    if not content and not tool_calls:
        raise LLMError("Unexpected Gemini response format")

    return {
        "content": content,
        "tool_calls": tool_calls,
        "reasoning": None if include_reasoning else None,
        "usage": None,
        "model": model,
    }


def gemini_chat_stream(
    messages,
    model="gemini-3-flash-preview",
    temperature=0.7,
    max_tokens=16192,
    timeout=30,
    api_key=None,
    tools=None,
    tool_choice=None,
    enable_web_search=False,
    include_reasoning=False,
    on_text_delta: Optional[Callable[[str], None]] = None,
    on_reasoning_delta: Optional[Callable[[str], None]] = None,
    **_kwargs,
):
    """
    Send a streamed request using the Google GenAI SDK and return a
    normalized final payload compatible with openai_chat_stream().
    """
    del include_reasoning
    del on_reasoning_delta

    api_key = api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise LLMError("Missing GEMINI_API_KEY (or GOOGLE_API_KEY)")

    try:
        from google import genai
        from google.genai import types as genai_types
    except Exception as exc:
        raise LLMError(f"Google GenAI SDK import failed: {exc}") from exc

    system_instruction, prompt = _convert_messages_for_gemini(messages)
    config, has_google_search = _build_gemini_config(
        genai_types,
        temperature=temperature,
        max_tokens=max_tokens,
        system_instruction=system_instruction,
        tools=tools,
        tool_choice=tool_choice,
        enable_web_search=enable_web_search,
    )

    client = genai.Client(api_key=api_key, http_options={"timeout": timeout * 1000})

    def _run_stream(current_config):
        text_parts: List[str] = []
        collected_calls: List[Dict[str, Any]] = []
        seen_call_ids: set[str] = set()

        stream = client.models.generate_content_stream(
            model=model,
            contents=prompt,
            config=current_config,
        )
        for chunk in stream:
            delta = _extract_gemini_content(chunk) or ""
            if delta:
                text_parts.append(delta)
                if callable(on_text_delta):
                    try:
                        on_text_delta(delta)
                    except Exception:
                        pass

            chunk_calls = _extract_gemini_tool_calls(chunk) or []
            for call in chunk_calls:
                call_id = str(call.get("id") or "").strip()
                if not call_id or call_id in seen_call_ids:
                    continue
                seen_call_ids.add(call_id)
                collected_calls.append(call)

        content = "".join(text_parts).strip() or None
        return content, (collected_calls or None)

    try:
        content, tool_calls = _run_stream(config)
    except Exception as exc:
        if has_google_search:
            message = str(exc).lower()
            if "google_search" in message or "grounding" in message:
                retry_config, _ = _build_gemini_config(
                    genai_types,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    system_instruction=system_instruction,
                    tools=tools,
                    tool_choice=tool_choice,
                    enable_web_search=False,
                )
                try:
                    content, tool_calls = _run_stream(retry_config)
                except Exception as retry_exc:
                    raise LLMError(f"Gemini streaming error: {retry_exc}") from retry_exc
            else:
                raise LLMError(f"Gemini streaming error: {exc}") from exc
        else:
            raise LLMError(f"Gemini streaming error: {exc}") from exc

    if not content and not tool_calls:
        raise LLMError("Unexpected Gemini response format")

    return {
        "content": content,
        "tool_calls": tool_calls,
        "reasoning": None,
        "usage": None,
        "model": model,
    }


def openai_chat(
    messages,
    model="gpt-5.4",
    temperature=0.7,
    max_tokens=22000,
    timeout=30,
    api_key=None,
    base_url=None,
    tools=None,
    tool_choice=None,
    enable_web_search=False,
    enable_file_search=False,
    vector_store_id=None,
    include_reasoning=True,
):
    """
    Send a request using the official OpenAI Responses API.
    
    Args:
        messages: List of message dicts with 'role' and 'content'
        model: Model name to use
        temperature: Optional sampling temperature. When None, omitted from request.
        max_tokens: Maximum tokens in response
        timeout: Request timeout in seconds
        api_key: API key (or use OPENAI_API_KEY env var)
        base_url: API base URL (or use OPENAI_BASE_URL env var)
        tools: Optional list of tool definitions for function calling
        tool_choice: Optional tool choice strategy ("auto", "none", or specific tool)
        enable_web_search: Include OpenAI's built-in web search tool
        include_reasoning: Request reasoning summaries from the model output
    
    Returns:
        dict with 'content' (str or None) and 'tool_calls' (list or None),
        normalized to the legacy shape expected by the agent loop.
    """
    raw_base_url = base_url or os.getenv("OPENAI_BASE_URL")
    normalized_base_url = _normalize_openai_base_url(raw_base_url)
    api_key = api_key or os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise LLMError("Missing OPENAI_API_KEY")

    try:
        from openai import OpenAI
    except Exception as exc:
        raise LLMError(f"OpenAI SDK import failed: {exc}") from exc

    client = OpenAI(api_key=api_key, base_url=normalized_base_url, timeout=timeout)

    request_payload: Dict[str, Any] = {
        "model": model,
        "input": _convert_messages_to_responses_input(messages),
        "max_output_tokens": max_tokens,
    }
    if temperature is not None:
        request_payload["temperature"] = temperature
    if include_reasoning:
        request_payload["reasoning"] = {"summary": "auto"}

    converted_tools = _convert_tools_for_responses(tools) or []
    if enable_web_search and not any(
        isinstance(tool, dict) and tool.get("type") in {"web_search", "web_search_preview"}
        for tool in converted_tools
    ):
        converted_tools.append({"type": "web_search"})

    converted_tools = _ensure_file_search_tool(
        converted_tools,
        enable_file_search=enable_file_search,
        vector_store_id=vector_store_id,
    )
    if converted_tools:
        request_payload["tools"] = converted_tools
    converted_tool_choice = _convert_tool_choice_for_responses(tool_choice)
    if converted_tool_choice:
        request_payload["tool_choice"] = converted_tool_choice

    try:
        response = client.responses.create(**request_payload)
    except Exception as exc:
        # If base URL is misconfigured and returns 404, retry once against
        # the official OpenAI API root to keep production resilient.
        message = str(exc)
        should_retry_default_base = (
            normalized_base_url != DEFAULT_OPENAI_BASE_URL
            and "404" in message
        )

        if should_retry_default_base:
            try:
                fallback_client = OpenAI(
                    api_key=api_key,
                    base_url=DEFAULT_OPENAI_BASE_URL,
                    timeout=timeout,
                )
                response = fallback_client.responses.create(**request_payload)
            except Exception as retry_exc:
                raise LLMError(f"OpenAI Responses API error: {retry_exc}") from retry_exc
        else:
            raise LLMError(f"OpenAI Responses API error: {exc}") from exc

    model_used = getattr(response, "model", None) or model
    usage = _extract_openai_usage(response)

    return {
        "content": _extract_response_content(response),
        "tool_calls": _extract_tool_calls(response) or None,
        "reasoning": _extract_reasoning_summary(response),
        "usage": usage,
        "model": model_used,
    }


def openai_chat_stream(
    messages,
    model="gpt-5.4",
    temperature=0.7,
    max_tokens=22000,
    timeout=30,
    api_key=None,
    base_url=None,
    tools=None,
    tool_choice=None,
    enable_web_search=False,
    enable_file_search=False,
    vector_store_id=None,
    include_reasoning=True,
    on_text_delta: Optional[Callable[[str], None]] = None,
    on_reasoning_delta: Optional[Callable[[str], None]] = None,
):
    """
    Send a streamed request using the OpenAI Responses API and return a
    normalized final payload compatible with openai_chat().
    """
    raw_base_url = base_url or os.getenv("OPENAI_BASE_URL")
    normalized_base_url = _normalize_openai_base_url(raw_base_url)
    api_key = api_key or os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise LLMError("Missing OPENAI_API_KEY")

    try:
        from openai import OpenAI
    except Exception as exc:
        raise LLMError(f"OpenAI SDK import failed: {exc}") from exc

    request_payload: Dict[str, Any] = {
        "model": model,
        "input": _convert_messages_to_responses_input(messages),
        "max_output_tokens": max_tokens,
    }
    if temperature is not None:
        request_payload["temperature"] = temperature
    if include_reasoning:
        request_payload["reasoning"] = {"summary": "auto"}

    converted_tools = _convert_tools_for_responses(tools) or []
    if enable_web_search and not any(
        isinstance(tool, dict) and tool.get("type") in {"web_search", "web_search_preview"}
        for tool in converted_tools
    ):
        converted_tools.append({"type": "web_search"})

    converted_tools = _ensure_file_search_tool(
        converted_tools,
        enable_file_search=enable_file_search,
        vector_store_id=vector_store_id,
    )
    if converted_tools:
        request_payload["tools"] = converted_tools
    converted_tool_choice = _convert_tool_choice_for_responses(tool_choice)
    if converted_tool_choice:
        request_payload["tool_choice"] = converted_tool_choice

    def _run_stream(openai_client):
        text_deltas: List[str] = []
        reasoning_deltas: List[str] = []

        with openai_client.responses.stream(**request_payload) as stream:
            for stream_event in stream:
                text_delta = _extract_stream_text_delta(stream_event)
                if text_delta:
                    text_deltas.append(text_delta)
                    if callable(on_text_delta):
                        try:
                            on_text_delta(text_delta)
                        except Exception:
                            pass

                reasoning_delta = _extract_stream_reasoning_delta(stream_event)
                if reasoning_delta:
                    reasoning_deltas.append(reasoning_delta)
                    if callable(on_reasoning_delta):
                        try:
                            on_reasoning_delta(reasoning_delta)
                        except Exception:
                            pass

            final_response = stream.get_final_response()

        return final_response, "".join(text_deltas), "".join(reasoning_deltas)

    primary_client = OpenAI(api_key=api_key, base_url=normalized_base_url, timeout=timeout)

    try:
        response, buffered_text, buffered_reasoning = _run_stream(primary_client)
    except Exception as exc:
        message = str(exc)
        should_retry_default_base = (
            normalized_base_url != DEFAULT_OPENAI_BASE_URL
            and "404" in message
        )
        if should_retry_default_base:
            try:
                fallback_client = OpenAI(
                    api_key=api_key,
                    base_url=DEFAULT_OPENAI_BASE_URL,
                    timeout=timeout,
                )
                response, buffered_text, buffered_reasoning = _run_stream(fallback_client)
            except Exception as retry_exc:
                raise LLMError(f"OpenAI Responses streaming error: {retry_exc}") from retry_exc
        else:
            raise LLMError(f"OpenAI Responses streaming error: {exc}") from exc

    content = _extract_response_content(response)
    if not content and buffered_text:
        content = buffered_text

    reasoning = _extract_reasoning_summary(response)
    if not reasoning and buffered_reasoning.strip():
        reasoning = buffered_reasoning.strip()

    model_used = getattr(response, "model", None) or model
    usage = _extract_openai_usage(response)

    return {
        "content": content,
        "tool_calls": _extract_tool_calls(response) or None,
        "reasoning": reasoning,
        "usage": usage,
        "model": model_used,
    }


def is_claude_model(model: str) -> bool:
    """Return True if the model name indicates an Anthropic Claude model."""
    if not model:
        return False
    lowered = model.lower()
    return "claude" in lowered


def is_gemini_model(model: str) -> bool:
    """Return True if the model name indicates a Gemini model."""
    if not model:
        return False
    return str(model).strip().lower().startswith("gemini")


def _convert_messages_for_claude(
    messages: List[Dict[str, Any]],
) -> tuple[str | None, List[Dict[str, Any]]]:
    """
    Convert chat-completions style messages into Anthropic Messages API format.
    Returns (system_prompt, messages_list).
    """
    system_parts: List[str] = []
    claude_messages: List[Dict[str, Any]] = []

    for msg in messages or []:
        role = msg.get("role")
        content = _normalize_content(msg.get("content")).strip()

        if role == "system":
            if content:
                system_parts.append(content)
            continue

        if role == "user":
            claude_messages.append({"role": "user", "content": content or ""})
            continue

        if role == "assistant":
            assistant_entry: Dict[str, Any] = {"role": "assistant", "content": content or ""}
            claude_messages.append(assistant_entry)

            # Include tool_use blocks for tool calls
            tool_calls = msg.get("tool_calls") or []
            if tool_calls:
                tool_use_blocks: List[Dict[str, Any]] = []
                if content:
                    tool_use_blocks.append({"type": "text", "text": content})
                for tc in tool_calls:
                    fn = tc.get("function", {})
                    name = fn.get("name")
                    if not name:
                        continue
                    raw_args = fn.get("arguments", "{}")
                    if isinstance(raw_args, str):
                        try:
                            parsed_args = json.loads(raw_args)
                        except (json.JSONDecodeError, ValueError):
                            parsed_args = {}
                    else:
                        parsed_args = raw_args
                    call_id = tc.get("id") or tc.get("call_id")
                    tool_use_blocks.append({
                        "type": "tool_use",
                        "id": call_id or name,
                        "name": name,
                        "input": parsed_args,
                    })
                assistant_entry["content"] = tool_use_blocks
            continue

        if role == "tool":
            call_id = msg.get("tool_call_id")
            tool_content = _normalize_content(msg.get("content"))
            claude_messages.append({
                "role": "user",
                "content": [{
                    "type": "tool_result",
                    "tool_use_id": call_id or "",
                    "content": tool_content,
                }],
            })
            continue

    system_prompt = "\n\n".join(system_parts) if system_parts else None
    return system_prompt, claude_messages


def _convert_tools_for_claude(tools: List[Dict[str, Any]] | None) -> List[Dict[str, Any]] | None:
    """Convert OpenAI-style tool definitions to Anthropic format."""
    if not tools:
        return None
    converted: List[Dict[str, Any]] = []
    for tool in tools:
        if tool.get("type") != "function":
            continue
        fn = tool.get("function", {})
        name = fn.get("name")
        if not name:
            continue
        converted.append({
            "name": name,
            "description": fn.get("description", ""),
            "input_schema": fn.get("parameters", {"type": "object", "properties": {}}),
        })
    return converted if converted else None


def _extract_claude_tool_calls(response: Any) -> List[Dict[str, Any]] | None:
    """Extract tool calls from Anthropic response, normalized to OpenAI shape."""
    content_blocks = getattr(response, "content", None) or []
    calls: List[Dict[str, Any]] = []
    for block in content_blocks:
        if getattr(block, "type", "") != "tool_use":
            continue
        name = getattr(block, "name", None)
        if not name:
            continue
        tool_input = getattr(block, "input", {})
        call_id = getattr(block, "id", None)
        calls.append({
            "id": call_id or name,
            "type": "function",
            "function": {
                "name": name,
                "arguments": json.dumps(tool_input) if not isinstance(tool_input, str) else tool_input,
            },
        })
    return calls if calls else None


def _extract_claude_text(response: Any) -> str | None:
    """Extract text content from Anthropic response."""
    content_blocks = getattr(response, "content", None) or []
    text_parts: List[str] = []
    for block in content_blocks:
        if getattr(block, "type", "") == "text":
            text = getattr(block, "text", None)
            if isinstance(text, str) and text.strip():
                text_parts.append(text)
    return "\n".join(text_parts) if text_parts else None


def _extract_claude_usage(response: Any) -> Dict[str, Any] | None:
    """Extract usage info from Anthropic response, normalized to OpenAI shape."""
    usage_obj = getattr(response, "usage", None)
    if not usage_obj:
        return None
    input_tokens = _to_int(getattr(usage_obj, "input_tokens", 0))
    output_tokens = _to_int(getattr(usage_obj, "output_tokens", 0))
    cache_read = _to_int(getattr(usage_obj, "cache_read_input_tokens", 0))
    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "input_tokens_details": {"cached_tokens": cache_read},
        "output_tokens_details": {"reasoning_tokens": 0},
    }


def claude_chat(
    messages,
    model="claude-sonnet-4-6",
    temperature=0.7,
    max_tokens=22000,
    timeout=120,
    api_key=None,
    tools=None,
    tool_choice=None,
    include_reasoning=False,
    **_kwargs,
):
    """
    Send a request using the Anthropic Messages API.

    Returns a dict matching openai_chat() shape:
      {content, tool_calls, reasoning, usage, model}
    """
    api_key = api_key or os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        raise LLMError("Missing ANTHROPIC_API_KEY")

    try:
        import anthropic
    except Exception as exc:
        raise LLMError(f"Anthropic SDK import failed: {exc}") from exc

    client = anthropic.Anthropic(api_key=api_key, timeout=timeout)

    system_prompt, claude_messages = _convert_messages_for_claude(messages)

    request_payload: Dict[str, Any] = {
        "model": model,
        "messages": claude_messages,
        "max_tokens": max_tokens,
    }
    if temperature is not None:
        request_payload["temperature"] = temperature
    if system_prompt:
        request_payload["system"] = system_prompt

    converted_tools = _convert_tools_for_claude(tools)
    if converted_tools:
        request_payload["tools"] = converted_tools
    if tool_choice:
        if tool_choice == "auto":
            request_payload["tool_choice"] = {"type": "auto"}
        elif tool_choice == "none":
            request_payload["tool_choice"] = {"type": "none"}
        elif isinstance(tool_choice, str):
            request_payload["tool_choice"] = {"type": "tool", "name": tool_choice}

    try:
        response = client.messages.create(**request_payload)
    except Exception as exc:
        raise LLMError(f"Anthropic Messages API error: {exc}") from exc

    model_used = getattr(response, "model", None) or model

    return {
        "content": _extract_claude_text(response),
        "tool_calls": _extract_claude_tool_calls(response),
        "reasoning": None,
        "usage": _extract_claude_usage(response),
        "model": model_used,
    }


def claude_chat_stream(
    messages,
    model="claude-sonnet-4-6",
    temperature=0.7,
    max_tokens=22000,
    timeout=120,
    api_key=None,
    tools=None,
    tool_choice=None,
    include_reasoning=False,
    on_text_delta: Optional[Callable[[str], None]] = None,
    on_reasoning_delta: Optional[Callable[[str], None]] = None,
    **_kwargs,
):
    """
    Send a streamed request using the Anthropic Messages API.
    Returns a dict matching openai_chat_stream() shape.
    """
    api_key = api_key or os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        raise LLMError("Missing ANTHROPIC_API_KEY")

    try:
        import anthropic
    except Exception as exc:
        raise LLMError(f"Anthropic SDK import failed: {exc}") from exc

    client = anthropic.Anthropic(api_key=api_key, timeout=timeout)

    system_prompt, claude_messages = _convert_messages_for_claude(messages)

    request_payload: Dict[str, Any] = {
        "model": model,
        "messages": claude_messages,
        "max_tokens": max_tokens,
    }
    if temperature is not None:
        request_payload["temperature"] = temperature
    if system_prompt:
        request_payload["system"] = system_prompt

    converted_tools = _convert_tools_for_claude(tools)
    if converted_tools:
        request_payload["tools"] = converted_tools
    if tool_choice:
        if tool_choice == "auto":
            request_payload["tool_choice"] = {"type": "auto"}
        elif tool_choice == "none":
            request_payload["tool_choice"] = {"type": "none"}
        elif isinstance(tool_choice, str):
            request_payload["tool_choice"] = {"type": "tool", "name": tool_choice}

    text_parts: List[str] = []
    tool_calls: List[Dict[str, Any]] = []
    current_tool_name: str | None = None
    current_tool_id: str | None = None
    current_tool_input_json = ""
    usage_data: Dict[str, Any] | None = None
    model_used = model

    try:
        with client.messages.stream(**request_payload) as stream:
            for event in stream:
                event_type = getattr(event, "type", "")

                if event_type == "content_block_start":
                    block = getattr(event, "content_block", None)
                    if block and getattr(block, "type", "") == "tool_use":
                        current_tool_name = getattr(block, "name", None)
                        current_tool_id = getattr(block, "id", None)
                        current_tool_input_json = ""

                elif event_type == "content_block_delta":
                    delta = getattr(event, "delta", None)
                    delta_type = getattr(delta, "type", "")
                    if delta_type == "text_delta":
                        text = getattr(delta, "text", "")
                        if text:
                            text_parts.append(text)
                            if callable(on_text_delta):
                                try:
                                    on_text_delta(text)
                                except Exception:
                                    pass
                    elif delta_type == "input_json_delta":
                        partial = getattr(delta, "partial_json", "")
                        if partial:
                            current_tool_input_json += partial

                elif event_type == "content_block_stop":
                    if current_tool_name:
                        try:
                            parsed_input = json.loads(current_tool_input_json) if current_tool_input_json else {}
                        except (json.JSONDecodeError, ValueError):
                            parsed_input = {}
                        tool_calls.append({
                            "id": current_tool_id or current_tool_name,
                            "type": "function",
                            "function": {
                                "name": current_tool_name,
                                "arguments": json.dumps(parsed_input),
                            },
                        })
                        current_tool_name = None
                        current_tool_id = None
                        current_tool_input_json = ""

                elif event_type == "message_start":
                    msg = getattr(event, "message", None)
                    if msg:
                        model_used = getattr(msg, "model", model) or model

                elif event_type == "message_delta":
                    delta_usage = getattr(getattr(event, "usage", None), "__dict__", None)
                    if delta_usage:
                        pass  # final usage extracted from get_final_message

            final_message = stream.get_final_message()

    except Exception as exc:
        raise LLMError(f"Anthropic streaming error: {exc}") from exc

    content = _extract_claude_text(final_message) or ("".join(text_parts) if text_parts else None)
    final_tool_calls = _extract_claude_tool_calls(final_message) or (tool_calls if tool_calls else None)
    usage_data = _extract_claude_usage(final_message)
    model_used = getattr(final_message, "model", None) or model_used

    return {
        "content": content,
        "tool_calls": final_tool_calls,
        "reasoning": None,
        "usage": usage_data,
        "model": model_used,
    }


def llm_chat(messages, model="gpt-5.4", **kwargs):
    """
    Route to the appropriate LLM provider based on model name.
    Returns the same dict shape as openai_chat().
    """
    if is_claude_model(model):
        return claude_chat(messages, model=model, **kwargs)
    if is_gemini_model(model):
        return gemini_chat(messages, model=model, **kwargs)
    return openai_chat(messages, model=model, **kwargs)


def llm_chat_stream(messages, model="gpt-5.4", **kwargs):
    """
    Route to the appropriate streaming LLM provider based on model name.
    Returns the same dict shape as openai_chat_stream().
    """
    if is_claude_model(model):
        return claude_chat_stream(messages, model=model, **kwargs)
    if is_gemini_model(model):
        return gemini_chat_stream(messages, model=model, **kwargs)
    return openai_chat_stream(messages, model=model, **kwargs)


def generate_text(
    prompt,
    provider="hf",
    **kwargs,
):
    if provider == "hf":
        return hf_generate_text(prompt, **kwargs)
    if provider == "openai_compat":
        messages = [{"role": "user", "content": prompt}]
        return openai_chat(messages, **kwargs)
    if provider == "gemini":
        messages = [{"role": "user", "content": prompt}]
        return gemini_chat(messages, **kwargs)
    raise ValueError("provider must be 'hf', 'openai_compat', or 'gemini'")


def wait_for_hf_model(model, timeout=60, interval=3, token=None):
    start = time.time()
    while time.time() - start < timeout:
        try:
            _ = hf_generate_text(
                "ping",
                model=model,
                max_new_tokens=1,
                temperature=0,
                top_p=1,
                timeout=10,
                token=token,
            )
            return True
        except LLMError as exc:
            if "currently loading" in str(exc).lower():
                time.sleep(interval)
                continue
            return False
    return False


def openai_upload_file(content_bytes: bytes, filename: str, api_key: str | None = None) -> str:
    """
    Upload a file to OpenAI with purpose='assistants'.
    Returns the file_id.
    """
    api_key = api_key or os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise LLMError("Missing OPENAI_API_KEY")

    try:
        from openai import OpenAI
        import io
    except Exception as exc:
        raise LLMError(f"OpenAI SDK or io import failed: {exc}") from exc

    client = OpenAI(api_key=api_key)
    try:
        # Use io.BytesIO to treat bytes as a file-like object
        file_obj = io.BytesIO(content_bytes)
        # OpenAI SDK expects the file-like object to have a 'name' attribute for some purposes
        # but for files.create, passing a tuple (filename, file_obj) is often cleaner.
        response = client.files.create(
            file=(filename, file_obj),
            purpose="assistants"
        )
        return response.id
    except Exception as exc:
        raise LLMError(f"OpenAI file upload failed: {exc}") from exc


def openai_create_vector_store(name: str, file_ids: List[str] | None = None, api_key: str | None = None) -> str:
    """
    Create an OpenAI Vector Store for the File Search tool.
    Returns the vector_store_id.
    """
    api_key = api_key or os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise LLMError("Missing OPENAI_API_KEY")

    normalized_file_ids = [str(fid).strip() for fid in (file_ids or []) if str(fid).strip()]
    if not normalized_file_ids:
        raise LLMError("OpenAI vector store creation failed: no valid file_ids were provided")

    try:
        from openai import OpenAI
    except Exception as exc:
        raise LLMError(f"OpenAI SDK import failed: {exc}") from exc

    client = OpenAI(api_key=api_key)
    try:
        vs = client.vector_stores.create(name=name, file_ids=normalized_file_ids)
        return vs.id
    except Exception as exc:
        # Some SDK/API combinations may reject file_ids on create; retry with files payload.
        try:
            files_payload = [
                {"file_id": fid, "attributes": {"source_file_id": fid}}
                for fid in normalized_file_ids
            ]
            vs = client.vector_stores.create(name=name, files=files_payload)
            return vs.id
        except Exception:
            raise LLMError(f"OpenAI vector store creation failed: {exc}") from exc


def openai_wait_for_vector_store_files(
    vector_store_id: str,
    file_ids: List[str],
    api_key: str | None = None,
    timeout_seconds: int = 120,
    poll_interval_seconds: float = 1.5,
) -> Dict[str, Dict[str, str]]:
    """
    Poll vector store file statuses until terminal or timeout.
    Returns per-file indexing status keyed by original OpenAI file_id.
    """
    results: Dict[str, Dict[str, str]] = {}
    normalized_ids = [str(fid).strip() for fid in (file_ids or []) if str(fid).strip()]
    if not vector_store_id or not normalized_ids:
        return results

    api_key = api_key or os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise LLMError("Missing OPENAI_API_KEY")

    try:
        from openai import OpenAI
    except Exception as exc:
        raise LLMError(f"OpenAI SDK import failed: {exc}") from exc

    client = OpenAI(api_key=api_key)
    pending = set(normalized_ids)
    deadline = time.time() + max(1, int(timeout_seconds))

    while pending and time.time() < deadline:
        try:
            cursor = client.vector_stores.files.list(
                vector_store_id=vector_store_id,
                limit=100,
            )
            for vs_file in cursor:
                attrs = getattr(vs_file, "attributes", None) or {}
                source_file_id = (
                    getattr(vs_file, "file_id", None)
                    or getattr(vs_file, "id", None)
                    or (attrs.get("source_file_id") if isinstance(attrs, dict) else None)
                )
                fid = str(source_file_id or "").strip()
                if not fid or fid not in pending:
                    continue

                status = str(getattr(vs_file, "status", "") or "").lower()
                last_error = getattr(vs_file, "last_error", None)
                error_message = ""
                if last_error is not None:
                    maybe_msg = getattr(last_error, "message", None)
                    if isinstance(maybe_msg, str):
                        error_message = maybe_msg

                if status == "completed":
                    results[fid] = {"status": "indexed"}
                    pending.discard(fid)
                elif status in {"failed", "cancelled"}:
                    payload = {"status": "failed"}
                    if error_message:
                        payload["error"] = error_message
                    results[fid] = payload
                    pending.discard(fid)
                else:
                    results[fid] = {"status": "pending"}
        except Exception:
            # Keep polling on transient list/read errors.
            pass

        if pending:
            time.sleep(max(0.2, float(poll_interval_seconds)))

    for fid in normalized_ids:
        results.setdefault(fid, {"status": "pending"})
    return results


def openai_add_files_to_vector_store(vector_store_id: str, file_ids: List[str], api_key: str | None = None) -> Dict[str, Dict[str, str]]:
    """
    Add files to an existing OpenAI Vector Store using file batches.
    Returns per-file indexing status keyed by original OpenAI file_id.
    """
    results: Dict[str, Dict[str, str]] = {}
    normalized_ids = [str(fid).strip() for fid in (file_ids or []) if str(fid).strip()]
    if not normalized_ids:
        return results
    api_key = api_key or os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise LLMError("Missing OPENAI_API_KEY")

    try:
        from openai import OpenAI
    except Exception as exc:
        raise LLMError(f"OpenAI SDK import failed: {exc}") from exc

    client = OpenAI(api_key=api_key)
    try:
        batch_files = [
            {"file_id": fid, "attributes": {"source_file_id": fid}}
            for fid in normalized_ids
        ]
        client.vector_stores.file_batches.create_and_poll(
            vector_store_id=vector_store_id,
            files=batch_files,
        )
        return openai_wait_for_vector_store_files(
            vector_store_id=vector_store_id,
            file_ids=normalized_ids,
            api_key=api_key,
        )
    except Exception as exc:
        raise LLMError(f"OpenAI vector store update failed: {exc}") from exc


def openai_search_vector_store(
    vector_store_id: str,
    query: str,
    max_results: int = 6,
    api_key: str | None = None,
) -> Dict[str, Any]:
    """
    Search an existing OpenAI Vector Store and return normalized chunk payloads.
    """
    normalized_vs = str(vector_store_id or "").strip()
    normalized_query = str(query or "").strip()
    if not normalized_vs:
        raise LLMError("OpenAI vector store search failed: missing vector_store_id")
    if not normalized_query:
        raise LLMError("OpenAI vector store search failed: missing query")

    api_key = api_key or os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise LLMError("Missing OPENAI_API_KEY")

    try:
        from openai import OpenAI
    except Exception as exc:
        raise LLMError(f"OpenAI SDK import failed: {exc}") from exc

    client = OpenAI(api_key=api_key)
    try:
        results_page = client.vector_stores.search(
            vector_store_id=normalized_vs,
            query=normalized_query,
            max_num_results=max(1, min(int(max_results or 6), 20)),
        )
    except Exception as exc:
        raise LLMError(f"OpenAI vector store search failed: {exc}") from exc

    normalized_results: List[Dict[str, Any]] = []
    for item in (results_page or []):
        filename = str(getattr(item, "filename", "") or "")
        file_id = str(getattr(item, "file_id", "") or "")
        score_raw = getattr(item, "score", None)
        try:
            score = float(score_raw) if score_raw is not None else None
        except Exception:
            score = None

        content_entries = getattr(item, "content", None) or []
        chunks: List[str] = []
        for entry in content_entries:
            text = getattr(entry, "text", None)
            if isinstance(text, str) and text.strip():
                chunks.append(text.strip())

        if chunks:
            for text in chunks:
                normalized_results.append(
                    {
                        "file_id": file_id,
                        "filename": filename,
                        "score": score,
                        "text": text,
                    }
                )
        else:
            normalized_results.append(
                {
                    "file_id": file_id,
                    "filename": filename,
                    "score": score,
                    "text": "",
                }
            )

    return {
        "vector_store_id": normalized_vs,
        "query": normalized_query,
        "results": normalized_results,
    }
