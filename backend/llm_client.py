import json
import os
import time
import urllib.error
import urllib.request


class LLMError(Exception):
    pass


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


def openai_chat(
    messages,
    model="gpt-3.5-turbo",
    temperature=0.7,
    max_tokens=256,
    timeout=30,
    api_key=None,
    base_url=None,
    tools=None,
    tool_choice=None,
):
    """
    Send a chat completion request to an OpenAI-compatible API.
    
    Args:
        messages: List of message dicts with 'role' and 'content'
        model: Model name to use
        temperature: Sampling temperature
        max_tokens: Maximum tokens in response
        timeout: Request timeout in seconds
        api_key: API key (or use OPENAI_API_KEY env var)
        base_url: API base URL (or use OPENAI_BASE_URL env var)
        tools: Optional list of tool definitions for function calling
        tool_choice: Optional tool choice strategy ("auto", "none", or specific tool)
    
    Returns:
        dict with 'content' (str or None) and 'tool_calls' (list or None)
    """
    base_url = base_url or os.getenv("OPENAI_BASE_URL", "http://localhost:1234/v1")
    api_key = api_key or os.getenv("OPENAI_API_KEY")
    headers = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if tools:
        payload["tools"] = tools
    if tool_choice:
        payload["tool_choice"] = tool_choice
    url = f"{base_url.rstrip('/')}/chat/completions"
    status, text = _http_post_json(url, payload, headers=headers, timeout=timeout)
    try:
        data = json.loads(text) if text else None
    except json.JSONDecodeError:
        data = None
    if status >= 400:
        if isinstance(data, dict) and data.get("error"):
            raise LLMError(f"OpenAI-compatible error ({status}): {data['error']}")
        raise LLMError(f"OpenAI-compatible error ({status}): {text}")
    if isinstance(data, dict) and data.get("choices"):
        choice = data["choices"][0]
        message = choice.get("message", {})
        return {
            "content": message.get("content"),
            "tool_calls": message.get("tool_calls"),
        }
    raise LLMError("Unexpected OpenAI-compatible response format")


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
    raise ValueError("provider must be 'hf' or 'openai_compat'")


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
