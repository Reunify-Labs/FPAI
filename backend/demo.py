import os

from llm_client import LLMError, generate_text, hf_generate_text, openai_chat
from wiki_images import search_wiki_images, verify_image_url


def demo_hugging_face():
    model = os.getenv("HF_MODEL", "gpt2")
    prompt = "Write a short haiku about wind and pine."
    try:
        text = hf_generate_text(prompt, model=model, max_new_tokens=60)
        print("Hugging Face:")
        print(text)
    except LLMError as exc:
        print("Hugging Face:")
        print(f"Error: {exc}")
    print()


def demo_openai_compat():
    model = os.getenv("OPENAI_MODEL", "gpt-3.5-turbo")
    messages = [
        {"role": "system", "content": "You are a concise assistant."},
        {"role": "user", "content": "Summarize how rainbows form in one sentence."},
    ]
    try:
        response = openai_chat(messages, model=model, max_tokens=60)
        text = response.get("content") if isinstance(response, dict) else response
        print("OpenAI-compatible:")
        print(text)
    except LLMError as exc:
        print("OpenAI-compatible:")
        print(f"Error: {exc}")
    print()


def demo_unified():
    try:
        text = generate_text(
            "Give me three creative titles for a sci-fi novel.",
            provider="hf",
            model=os.getenv("HF_MODEL", "gpt2"),
            max_new_tokens=50,
        )
        print("Unified (HF provider):")
        print(text)
    except LLMError as exc:
        print("Unified (HF provider):")
        print(f"Error: {exc}")
    print()


def demo_wiki_image():
    query = os.getenv("WIKI_QUERY", "aurora borealis")
    try:
        images = search_wiki_images(query, limit=1)
        if not images:
            print("Wiki image: no results")
            return
        image = images[0]
        ok, content_type = verify_image_url(image.get("url"))
        print("Wiki image:")
        print(f"Title: {image.get('title')}")
        print(f"URL: {image.get('url')}")
        print(f"MIME (API): {image.get('mime')}")
        print(f"MIME (URL): {content_type}")
        print(f"Valid image: {ok}")
        print()
    except Exception as exc:
        print("Wiki image:")
        print(f"Error: {exc}")
        print()


if __name__ == "__main__":
    demo_hugging_face()
    demo_openai_compat()
    demo_unified()
    demo_wiki_image()
