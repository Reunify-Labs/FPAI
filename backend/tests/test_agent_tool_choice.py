import sys

sys.path.insert(0, ".")

from agent import _forced_tool_choice_for_user_message


def test_forces_math_animation_for_sine_waves_by_default():
    choice = _forced_tool_choice_for_user_message("tell me about sin waves", user_profile={})
    assert isinstance(choice, dict)
    assert choice.get("type") == "function"
    assert choice.get("name") == "generate_math_animation"


def test_does_not_force_math_animation_for_graph_database():
    choice = _forced_tool_choice_for_user_message("tell me about graph databases", user_profile={})
    assert choice is None


def test_forces_image_tool_when_user_asks_for_images():
    choice = _forced_tool_choice_for_user_message("Show me images of red pandas", user_profile={})
    assert isinstance(choice, dict)
    assert choice.get("type") == "function"
    assert choice.get("name") == "search_wiki_images"


def test_respects_text_only_opt_out():
    choice = _forced_tool_choice_for_user_message("Explain sine waves (text only)", user_profile={})
    assert choice == "none"


def test_does_not_force_animation_for_textual_learners_without_explicit_visual_request():
    choice = _forced_tool_choice_for_user_message(
        "tell me about sine waves",
        user_profile={"learning_style": "Textual"},
    )
    assert choice is None

