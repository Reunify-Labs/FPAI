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


def gemini_chat(
    messages,
    model="gemini-3-flash-preview",
    temperature=0.7,
    max_tokens=16192,
    timeout=30,
    api_key=None,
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

    config_kwargs: Dict[str, Any] = {
        "temperature": temperature,
        "max_output_tokens": max_tokens,
    }
    if system_instruction:
        config_kwargs["system_instruction"] = system_instruction

    try:
        config = genai_types.GenerateContentConfig(**config_kwargs)
    except Exception:
        # Keep compatibility if SDK config classes change.
        config = config_kwargs

    client = genai.Client(api_key=api_key)
    try:
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=config,
        )
    except Exception as exc:
        raise LLMError(f"Gemini API error: {exc}") from exc

    content = _extract_gemini_content(response)
    if not content:
        raise LLMError("Unexpected Gemini response format")

    return {
        "content": content,
        "tool_calls": None,
        "reasoning": None,
    }


def openai_chat(
    messages,
    model="gpt-5.2",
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
    if tool_choice:
        request_payload["tool_choice"] = tool_choice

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
    model="gpt-5.2",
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
    if tool_choice:
        request_payload["tool_choice"] = tool_choice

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
    if not file_ids:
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
            for fid in file_ids
        ]
        batch = client.vector_stores.file_batches.create_and_poll(
            vector_store_id=vector_store_id,
            files=batch_files,
        )
        batch_id = getattr(batch, "id", None)
        if not batch_id:
            for fid in file_ids:
                results[fid] = {"status": "indexed"}
            return results

        cursor = client.vector_stores.file_batches.list_files(
            batch_id=batch_id,
            vector_store_id=vector_store_id,
            limit=100,
        )
        for vs_file in cursor:
            attrs = getattr(vs_file, "attributes", None) or {}
            source_file_id = attrs.get("source_file_id") if isinstance(attrs, dict) else None
            if not source_file_id:
                continue

            status = str(getattr(vs_file, "status", "") or "").lower()
            last_error = getattr(vs_file, "last_error", None)
            error_message = ""
            if last_error is not None:
                maybe_msg = getattr(last_error, "message", None)
                if isinstance(maybe_msg, str):
                    error_message = maybe_msg
            if status == "completed":
                results[source_file_id] = {"status": "indexed"}
            elif status in {"failed", "cancelled"}:
                payload = {"status": "failed"}
                if error_message:
                    payload["error"] = error_message
                results[source_file_id] = payload
            else:
                results[source_file_id] = {"status": "pending"}

        for fid in file_ids:
            results.setdefault(fid, {"status": "indexed"})
        return results
    except Exception as exc:
        raise LLMError(f"OpenAI vector store update failed: {exc}") from exc
