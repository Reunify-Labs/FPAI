import sys
import types
from types import SimpleNamespace

import llm_client
from llm_client import (
    LLMError,
    _convert_messages_to_responses_input,
    _extract_reasoning_summary,
    gemini_chat,
    llm_chat,
    llm_chat_stream,
    openai_add_files_to_vector_store,
    openai_chat,
    openai_chat_stream,
    openai_create_vector_store,
    openai_search_vector_store,
    openai_wait_for_vector_store_files,
)


def test_convert_messages_user_text_becomes_input_text_part():
    items = _convert_messages_to_responses_input([
        {"role": "user", "content": "hello"},
    ])

    assert items == [
        {
            "role": "user",
            "content": [{"type": "input_text", "text": "hello"}],
        }
    ]


def test_convert_messages_preserves_input_image_parts_for_user_message():
    items = _convert_messages_to_responses_input([
        {
            "role": "user",
            "content": [
                {"type": "input_text", "text": "Describe this"},
                {
                    "type": "input_image",
                    "image_url": "data:image/png;base64,AAA",
                },
            ],
        }
    ])

    assert items == [
        {
            "role": "user",
            "content": [
                {"type": "input_text", "text": "Describe this"},
                {"type": "input_image", "image_url": "data:image/png;base64,AAA"},
            ],
        }
    ]


def test_convert_messages_supports_legacy_image_url_parts():
    items = _convert_messages_to_responses_input([
        {
            "role": "user",
            "content": [
                {
                    "type": "image_url",
                    "image_url": {"url": "https://example.com/example.png"},
                }
            ],
        }
    ])

    assert items == [
        {
            "role": "user",
            "content": [
                {
                    "type": "input_image",
                    "image_url": "https://example.com/example.png",
                }
            ],
        }
    ]


def test_extract_reasoning_summary_from_responses_output():
    response = SimpleNamespace(
        output=[
            SimpleNamespace(
                type="reasoning",
                summary=[
                    SimpleNamespace(text="Step 1"),
                    {"text": "Step 2"},
                ],
            )
        ]
    )

    assert _extract_reasoning_summary(response) == "Step 1\n\nStep 2"


def test_extract_reasoning_summary_returns_none_when_missing():
    response = SimpleNamespace(output=[SimpleNamespace(type="message")])
    assert _extract_reasoning_summary(response) is None


def test_openai_chat_includes_web_search_tool_and_reasoning_payload(monkeypatch):
    class FakeResponses:
        def __init__(self):
            self.payload = None

        def create(self, **kwargs):
            self.payload = kwargs
            return SimpleNamespace(
                output_text="ok",
                output=[],
                model="gpt-5.2",
                usage={
                    "input_tokens": 120,
                    "output_tokens": 30,
                    "total_tokens": 150,
                    "input_tokens_details": {"cached_tokens": 20},
                    "output_tokens_details": {"reasoning_tokens": 10},
                },
            )

    class FakeOpenAI:
        instances = []

        def __init__(self, **_kwargs):
            self.responses = FakeResponses()
            FakeOpenAI.instances.append(self)

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    result = openai_chat(
        messages=[{"role": "user", "content": "latest news"}],
        model="gpt-5.2",
        api_key="test-key",
        tools=[
            {
                "type": "function",
                "function": {
                    "name": "sample_tool",
                    "description": "sample",
                    "parameters": {"type": "object", "properties": {}},
                },
            }
        ],
        enable_web_search=True,
        include_reasoning=True,
    )

    assert result["content"] == "ok"
    payload = FakeOpenAI.instances[-1].responses.payload
    assert payload["reasoning"] == {"summary": "auto"}
    assert any(tool.get("type") == "web_search" for tool in payload["tools"])
    assert result["usage"]["input_tokens"] == 120
    assert result["usage"]["output_tokens"] == 30
    assert result["usage"]["total_tokens"] == 150


def test_openai_chat_omits_temperature_when_none(monkeypatch):
    class FakeResponses:
        def __init__(self):
            self.payload = None

        def create(self, **kwargs):
            self.payload = kwargs
            return SimpleNamespace(output_text="ok", output=[], model="gpt-5.2", usage={})

    class FakeOpenAI:
        instances = []

        def __init__(self, **_kwargs):
            self.responses = FakeResponses()
            FakeOpenAI.instances.append(self)

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    openai_chat(
        messages=[{"role": "user", "content": "latest news"}],
        model="gpt-5-mini",
        api_key="test-key",
        temperature=None,
    )

    payload = FakeOpenAI.instances[-1].responses.payload
    assert "temperature" not in payload


def test_openai_chat_includes_file_search_tool_with_vector_store_ids(monkeypatch):
    class FakeResponses:
        def __init__(self):
            self.payload = None

        def create(self, **kwargs):
            self.payload = kwargs
            return SimpleNamespace(output_text="ok", output=[], model="gpt-5.2", usage={})

    class FakeOpenAI:
        instances = []

        def __init__(self, **_kwargs):
            self.responses = FakeResponses()
            FakeOpenAI.instances.append(self)

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    openai_chat(
        messages=[{"role": "user", "content": "Use file search"}],
        model="gpt-5.2",
        api_key="test-key",
        enable_file_search=True,
        vector_store_id="vs_123",
    )

    payload = FakeOpenAI.instances[-1].responses.payload
    file_search_tools = [tool for tool in payload.get("tools", []) if tool.get("type") == "file_search"]
    assert len(file_search_tools) == 1
    assert file_search_tools[0]["vector_store_ids"] == ["vs_123"]
    assert "tool_resources" not in payload


def test_openai_chat_normalizes_named_tool_choice_for_responses(monkeypatch):
    class FakeResponses:
        def __init__(self):
            self.payload = None

        def create(self, **kwargs):
            self.payload = kwargs
            return SimpleNamespace(output_text="ok", output=[], model="gpt-5.2", usage={})

    class FakeOpenAI:
        instances = []

        def __init__(self, **_kwargs):
            self.responses = FakeResponses()
            FakeOpenAI.instances.append(self)

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    openai_chat(
        messages=[{"role": "user", "content": "search my docs"}],
        model="gpt-5.2",
        api_key="test-key",
        tools=[
            {
                "type": "function",
                "function": {
                    "name": "search_uploaded_documents",
                    "description": "Search docs",
                    "parameters": {"type": "object", "properties": {"query": {"type": "string"}}},
                },
            }
        ],
        tool_choice={"type": "function", "function": {"name": "search_uploaded_documents"}},
    )

    payload = FakeOpenAI.instances[-1].responses.payload
    assert payload["tool_choice"] == {"type": "function", "name": "search_uploaded_documents"}


def test_openai_chat_preserves_auto_tool_choice_for_responses(monkeypatch):
    class FakeResponses:
        def __init__(self):
            self.payload = None

        def create(self, **kwargs):
            self.payload = kwargs
            return SimpleNamespace(output_text="ok", output=[], model="gpt-5.2", usage={})

    class FakeOpenAI:
        instances = []

        def __init__(self, **_kwargs):
            self.responses = FakeResponses()
            FakeOpenAI.instances.append(self)

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    openai_chat(
        messages=[{"role": "user", "content": "search my docs"}],
        model="gpt-5.2",
        api_key="test-key",
        tools=[
            {
                "type": "function",
                "function": {
                    "name": "search_uploaded_documents",
                    "description": "Search docs",
                    "parameters": {"type": "object", "properties": {"query": {"type": "string"}}},
                },
            }
        ],
        tool_choice="auto",
    )

    payload = FakeOpenAI.instances[-1].responses.payload
    assert payload["tool_choice"] == "auto"


def test_gemini_chat_uses_google_genai_sdk(monkeypatch):
    class FakeModels:
        def __init__(self):
            self.payload = None

        def generate_content(self, **kwargs):
            self.payload = kwargs
            return SimpleNamespace(text="ok from gemini")

    class FakeClient:
        instances = []

        def __init__(self, **kwargs):
            self.kwargs = kwargs
            self.models = FakeModels()
            FakeClient.instances.append(self)

    fake_genai_module = types.SimpleNamespace(
        Client=FakeClient,
        types=types.SimpleNamespace(
            GenerateContentConfig=lambda **kwargs: kwargs,
        ),
    )
    fake_google_module = types.SimpleNamespace(genai=fake_genai_module)

    monkeypatch.setitem(sys.modules, "google", fake_google_module)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai_module)

    result = gemini_chat(
        messages=[{"role": "user", "content": "hi"}],
        model="gemini-3-flash-preview",
        api_key="test-key",
        max_tokens=123,
    )

    assert result["content"] == "ok from gemini"
    payload = FakeClient.instances[-1].models.payload
    assert payload["model"] == "gemini-3-flash-preview"
    assert payload["config"]["max_output_tokens"] == 123


def test_llm_chat_routes_gemini_models(monkeypatch):
    observed = {}

    def fake_gemini(messages, model="gemini-3.1-pro-preview", **kwargs):
        observed["messages"] = messages
        observed["model"] = model
        observed["kwargs"] = kwargs
        return {"content": "gemini ok", "tool_calls": None, "reasoning": None}

    monkeypatch.setattr(llm_client, "gemini_chat", fake_gemini)

    result = llm_chat(
        messages=[{"role": "user", "content": "hello"}],
        model="gemini-3.1-pro-preview",
        max_tokens=42,
    )

    assert result["content"] == "gemini ok"
    assert observed["model"] == "gemini-3.1-pro-preview"
    assert observed["kwargs"]["max_tokens"] == 42


def test_llm_chat_stream_routes_gemini_models(monkeypatch):
    observed = {}

    def fake_gemini_stream(messages, model="gemini-3.1-pro-preview", **kwargs):
        observed["messages"] = messages
        observed["model"] = model
        observed["kwargs"] = kwargs
        return {"content": "stream ok", "tool_calls": None, "reasoning": None}

    monkeypatch.setattr(llm_client, "gemini_chat_stream", fake_gemini_stream)

    result = llm_chat_stream(
        messages=[{"role": "user", "content": "hello"}],
        model="gemini-3.1-pro-preview",
        max_tokens=77,
    )

    assert result["content"] == "stream ok"
    assert observed["model"] == "gemini-3.1-pro-preview"
    assert observed["kwargs"]["max_tokens"] == 77


def test_gemini_chat_converts_tools_and_extracts_function_calls(monkeypatch):
    class FakeFunctionCall:
        def __init__(self):
            self.name = "search_uploaded_documents"
            self.args = {"query": "vector database"}
            self.id = "call_1"

    class FakeModels:
        def __init__(self):
            self.payload = None

        def generate_content(self, **kwargs):
            self.payload = kwargs
            return SimpleNamespace(
                text=None,
                function_calls=[FakeFunctionCall()],
                candidates=[],
            )

    class FakeClient:
        instances = []

        def __init__(self, **kwargs):
            self.kwargs = kwargs
            self.models = FakeModels()
            FakeClient.instances.append(self)

    fake_genai_module = types.SimpleNamespace(
        Client=FakeClient,
        types=types.SimpleNamespace(
            GenerateContentConfig=lambda **kwargs: kwargs,
        ),
    )
    fake_google_module = types.SimpleNamespace(genai=fake_genai_module)

    monkeypatch.setitem(sys.modules, "google", fake_google_module)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai_module)

    result = gemini_chat(
        messages=[{"role": "user", "content": "search my docs"}],
        model="gemini-3.1-pro-preview",
        api_key="test-key",
        tools=[
            {
                "type": "function",
                "function": {
                    "name": "search_uploaded_documents",
                    "description": "Search docs",
                    "parameters": {"type": "object", "properties": {"query": {"type": "string"}}},
                },
            }
        ],
        tool_choice={"type": "function", "function": {"name": "search_uploaded_documents"}},
        enable_web_search=True,
    )

    payload = FakeClient.instances[-1].models.payload
    assert payload["model"] == "gemini-3.1-pro-preview"
    config = payload["config"]
    assert isinstance(config.get("tools"), list)
    assert config["tools"][0]["function_declarations"][0]["name"] == "search_uploaded_documents"
    assert any("google_search" in tool for tool in config["tools"])
    assert config["tool_config"]["function_calling_config"]["allowed_function_names"] == ["search_uploaded_documents"]
    assert result["tool_calls"][0]["function"]["name"] == "search_uploaded_documents"


def test_gemini_chat_stream_emits_deltas_and_collects_tool_calls(monkeypatch):
    class FakeFunctionCall:
        def __init__(self, name, args, call_id):
            self.name = name
            self.args = args
            self.id = call_id

    class FakeModels:
        def __init__(self):
            self.payload = None

        def generate_content_stream(self, **kwargs):
            self.payload = kwargs
            return [
                SimpleNamespace(text="Hello ", candidates=[]),
                SimpleNamespace(text="world", candidates=[]),
                SimpleNamespace(
                    text=None,
                    function_calls=[FakeFunctionCall("search_uploaded_documents", {"query": "paper"}, "call_2")],
                    candidates=[],
                ),
            ]

    class FakeClient:
        instances = []

        def __init__(self, **kwargs):
            self.kwargs = kwargs
            self.models = FakeModels()
            FakeClient.instances.append(self)

    fake_genai_module = types.SimpleNamespace(
        Client=FakeClient,
        types=types.SimpleNamespace(
            GenerateContentConfig=lambda **kwargs: kwargs,
        ),
    )
    fake_google_module = types.SimpleNamespace(genai=fake_genai_module)
    monkeypatch.setitem(sys.modules, "google", fake_google_module)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai_module)

    text_chunks = []
    result = llm_client.gemini_chat_stream(
        messages=[{"role": "user", "content": "hello"}],
        model="gemini-3.1-pro-preview",
        api_key="test-key",
        on_text_delta=text_chunks.append,
    )

    assert result["content"] == "Hello world"
    assert "".join(text_chunks) == "Hello world"
    assert result["tool_calls"][0]["id"] == "call_2"
    assert result["tool_calls"][0]["function"]["name"] == "search_uploaded_documents"


def test_openai_search_vector_store_normalizes_chunks(monkeypatch):
    class FakeContent:
        def __init__(self, text):
            self.text = text

    class FakeSearchResult:
        def __init__(self):
            self.file_id = "file_1"
            self.filename = "paper.pdf"
            self.score = 0.93
            self.content = [FakeContent("Chunk A"), FakeContent("Chunk B")]

    class FakeVectorStores:
        def search(self, **_kwargs):
            return [FakeSearchResult()]

    class FakeOpenAI:
        def __init__(self, **_kwargs):
            self.vector_stores = FakeVectorStores()

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    payload = openai_search_vector_store(
        vector_store_id="vs_123",
        query="summarize",
        max_results=4,
        api_key="test-key",
    )

    assert payload["vector_store_id"] == "vs_123"
    assert payload["query"] == "summarize"
    assert len(payload["results"]) == 2
    assert payload["results"][0]["filename"] == "paper.pdf"
    assert payload["results"][0]["text"] == "Chunk A"


def test_openai_chat_stream_emits_text_and_reasoning_deltas(monkeypatch):
    class FakeStream:
        def __init__(self, events, final_response):
            self._events = events
            self._final_response = final_response

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def __iter__(self):
            return iter(self._events)

        def get_final_response(self):
            return self._final_response

    class FakeResponses:
        def __init__(self):
            self.payload = None

        def stream(self, **kwargs):
            self.payload = kwargs
            events = [
                SimpleNamespace(type="response.output_text.delta", delta="Hello "),
                SimpleNamespace(type="response.reasoning_summary_text.delta", delta="Compare options. "),
                SimpleNamespace(type="response.output_text.delta", delta="world"),
                SimpleNamespace(type="response.reasoning_summary_text.delta", delta="Pick simplest."),
            ]
            final_response = SimpleNamespace(
                output_text="Hello world",
                output=[],
                model="gpt-5.2",
                usage={
                    "input_tokens": 20,
                    "output_tokens": 8,
                    "total_tokens": 28,
                    "input_tokens_details": {"cached_tokens": 2},
                    "output_tokens_details": {"reasoning_tokens": 3},
                },
            )
            return FakeStream(events, final_response)

    class FakeOpenAI:
        instances = []

        def __init__(self, **_kwargs):
            self.responses = FakeResponses()
            FakeOpenAI.instances.append(self)

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    text_chunks = []
    reasoning_chunks = []
    result = openai_chat_stream(
        messages=[{"role": "user", "content": "hello"}],
        model="gpt-5.2",
        api_key="test-key",
        include_reasoning=True,
        on_text_delta=text_chunks.append,
        on_reasoning_delta=reasoning_chunks.append,
    )

    assert result["content"] == "Hello world"
    assert "".join(text_chunks) == "Hello world"
    assert "".join(reasoning_chunks) == "Compare options. Pick simplest."
    payload = FakeOpenAI.instances[-1].responses.payload
    assert payload["reasoning"] == {"summary": "auto"}


def test_openai_add_files_to_vector_store_returns_per_file_status(monkeypatch):
    class FakeFileBatches:
        def __init__(self):
            self.calls = []

        def create_and_poll(self, **_kwargs):
            self.calls.append(_kwargs)
            return SimpleNamespace(id="vsfb_1")

    class FakeVectorStores:
        def __init__(self):
            self.file_batches = FakeFileBatches()

    class FakeOpenAI:
        def __init__(self, **_kwargs):
            self.vector_stores = FakeVectorStores()

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)
    monkeypatch.setattr(
        llm_client,
        "openai_wait_for_vector_store_files",
        lambda vector_store_id, file_ids, api_key=None, timeout_seconds=120, poll_interval_seconds=1.5: {
            "file_a": {"status": "indexed"},
            "file_b": {"status": "failed", "error": "unsupported file"},
        },
    )

    result = openai_add_files_to_vector_store(
        vector_store_id="vs_123",
        file_ids=["file_a", "file_b"],
        api_key="test-key",
    )

    assert result["file_a"]["status"] == "indexed"
    assert result["file_b"]["status"] == "failed"
    assert "unsupported file" in result["file_b"]["error"]


def test_openai_wait_for_vector_store_files_maps_vector_store_file_id_field(monkeypatch):
    class FakeVectorStoreFile:
        def __init__(self, file_id, status, error=None):
            self.id = file_id
            self.file_id = None
            self.attributes = {}
            self.status = status
            self.last_error = SimpleNamespace(message=error) if error else None

    class FakeVectorStoreFiles:
        def list(self, **_kwargs):
            return [
                FakeVectorStoreFile("file_a", "completed"),
                FakeVectorStoreFile("file_b", "failed", error="bad file"),
            ]

    class FakeVectorStores:
        def __init__(self):
            self.files = FakeVectorStoreFiles()

    class FakeOpenAI:
        def __init__(self, **_kwargs):
            self.vector_stores = FakeVectorStores()

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    result = openai_wait_for_vector_store_files(
        vector_store_id="vs_123",
        file_ids=["file_a", "file_b"],
        api_key="test-key",
        timeout_seconds=1,
        poll_interval_seconds=0.01,
    )

    assert result["file_a"]["status"] == "indexed"
    assert result["file_b"]["status"] == "failed"
    assert result["file_b"]["error"] == "bad file"


def test_openai_create_vector_store_requires_non_empty_file_ids():
    try:
        openai_create_vector_store(name="Session test", file_ids=[], api_key="test-key")
        raise AssertionError("Expected LLMError for empty file_ids")
    except LLMError as exc:
        assert "no valid file_ids were provided" in str(exc)


def test_openai_create_vector_store_retries_with_files_payload(monkeypatch):
    class FakeVectorStores:
        def __init__(self):
            self.calls = []

        def create(self, **kwargs):
            self.calls.append(kwargs)
            if "file_ids" in kwargs:
                raise RuntimeError("file_ids or files must be provided")
            return SimpleNamespace(id="vs_123")

    class FakeOpenAI:
        instances = []

        def __init__(self, **_kwargs):
            self.vector_stores = FakeVectorStores()
            FakeOpenAI.instances.append(self)

    fake_module = types.SimpleNamespace(OpenAI=FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_module)

    vs_id = openai_create_vector_store(
        name="Session test",
        file_ids=["file_1", " file_2 "],
        api_key="test-key",
    )

    assert vs_id == "vs_123"
    calls = FakeOpenAI.instances[-1].vector_stores.calls
    assert len(calls) == 2
    assert calls[0]["file_ids"] == ["file_1", "file_2"]
    assert calls[1]["files"] == [
        {"file_id": "file_1", "attributes": {"source_file_id": "file_1"}},
        {"file_id": "file_2", "attributes": {"source_file_id": "file_2"}},
    ]
