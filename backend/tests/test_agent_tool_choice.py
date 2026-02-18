import sys

sys.path.insert(0, ".")

from agent import _forced_tool_choice_for_user_message


def test_defaults_to_image_tool_for_general_math_without_animation_signal():
    choice = _forced_tool_choice_for_user_message("tell me about sin waves", user_profile={})
    assert isinstance(choice, dict)
    assert choice.get("type") == "function"
    assert choice.get("name") == "search_wiki_images"


def test_defaults_to_image_tool_for_non_math_topics():
    choice = _forced_tool_choice_for_user_message("tell me about graph databases", user_profile={})
    assert isinstance(choice, dict)
    assert choice.get("type") == "function"
    assert choice.get("name") == "search_wiki_images"


def test_forces_image_tool_when_user_asks_for_images():
    choice = _forced_tool_choice_for_user_message("Show me images of red pandas", user_profile={})
    assert isinstance(choice, dict)
    assert choice.get("type") == "function"
    assert choice.get("name") == "search_wiki_images"


def test_respects_text_only_opt_out():
    choice = _forced_tool_choice_for_user_message("Explain sine waves (text only)", user_profile={})
    assert choice == "none"


def test_defaults_to_image_tool_for_textual_learners_without_opt_out():
    choice = _forced_tool_choice_for_user_message(
        "tell me about sine waves",
        user_profile={"learning_style": "Textual"},
    )
    assert isinstance(choice, dict)
    assert choice.get("name") == "search_wiki_images"


def test_forces_math_animation_when_user_explicitly_requests_animation_steps():
    choice = _forced_tool_choice_for_user_message(
        "Animate sine wave evolution over time step-by-step",
        user_profile={},
    )
    assert isinstance(choice, dict)
    assert choice.get("type") == "function"
    assert choice.get("name") == "generate_math_animation"


def test_vague_prompt_does_not_force_visual_tool():
    choice = _forced_tool_choice_for_user_message("help", user_profile={})
    assert choice == "none"
