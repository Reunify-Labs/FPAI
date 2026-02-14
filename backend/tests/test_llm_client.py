from llm_client import _convert_messages_to_responses_input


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
