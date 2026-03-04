"""
Unit tests for the personalized tutor prompts module.
"""

import sys
sys.path.insert(0, '.')

from tutor_prompts import (
    get_component_edit_system_prompt,
    get_subblock_system_prompt,
    get_system_prompt,
    get_system_prompt_from_profile,
    get_threaded_response_system_prompt,
    get_topic_calibration_prompt,
    validate_profile,
    DEFAULT_USER_PROFILE,
)


def test_get_system_prompt():
    """Test generating a system prompt with explicit parameters."""
    prompt = get_system_prompt(
        user_role="Software Engineer",
        knowledge_level="Advanced",
        learning_goal="Practical",
        learning_style="Code-heavy",
        chosen_vibe="Sarcastic but helpful",
        other_context="Prefer short answers"
    )
    
    assert "Software Engineer" in prompt
    assert "Advanced" in prompt
    assert "Practical" in prompt
    assert "Code-heavy" in prompt
    assert "Sarcastic but helpful" in prompt
    assert "Prefer short answers" in prompt
    assert "LEARNING PROFILE ACTIVATION" in prompt


def test_get_system_prompt_defaults():
    """Test generating a system prompt with default values."""
    prompt = get_system_prompt()
    
    assert "Learner" in prompt
    assert "Beginner" in prompt
    assert "Practical" in prompt


def test_get_topic_calibration_prompt():
    """Test generating a topic calibration prompt."""
    prompt = get_topic_calibration_prompt("Machine Learning")
    
    assert "Machine Learning" in prompt
    assert "Current Familiarity" in prompt
    assert "Use Case" in prompt
    assert "Barrier" in prompt
    assert "TOPIC CALIBRATION" in prompt


def test_get_subblock_system_prompt():
    """Test generating the dedicated subblock prompt."""
    prompt = get_subblock_system_prompt(
        parent_topic="CPU architecture",
        parent_summary="Pipelines improve throughput but branch misses stall execution.",
        highlight_context="branch prediction",
    )

    assert "DELICATE SUBBLOCK TUTOR PROMPT" in prompt
    assert "CPU architecture" in prompt
    assert "branch prediction" in prompt
    assert "Do NOT run onboarding, calibration, or profile discovery." in prompt
    assert "Parent block summary (for context):" in prompt


def test_get_threaded_response_system_prompt():
    """Test threaded response prompt (full context mode)."""
    prompt = get_threaded_response_system_prompt(
        parent_topic="CPU pipelines",
        parent_content="Pipelines improve throughput. Branch prediction helps.",
        explanation_depth="Medium",
    )
    assert "THREADED RESPONSE PROMPT" in prompt
    assert "Full parent block content" in prompt
    assert "Pipelines improve throughput" in prompt


def test_get_subblock_system_prompt_table_analysis():
    """Test subblock prompt when analyzing a table (raw content mode)."""
    prompt = get_subblock_system_prompt(
        parent_topic="Data comparison",
        parent_summary="| A | B |\n|---|---|\n| 1 | 2 |",
        highlight_context="the table in this section",
        is_table_analysis=True,
    )

    assert "Parent block content (contains the table to analyze" in prompt
    assert "| A | B |" in prompt


def test_get_component_edit_system_prompt():
    prompt = get_component_edit_system_prompt(
        component_type="quiz",
        instruction="Increase to 8 questions with mixed difficulty",
        operation="extend",
        target_path="content_nodes[5]",
        existing_component_data='{"questions":[{"id":"q1","question":"What is CPU?"}]}',
    )

    assert "COMPONENT EDIT MODE" in prompt
    assert "Component type: quiz" in prompt
    assert "Increase to 8 questions" in prompt
    assert "content_nodes[5]" in prompt
    assert "Existing component data" in prompt


def test_get_system_prompt_from_profile():
    """Test generating a system prompt from a profile dict."""
    profile = {
        "user_role": "Data Scientist",
        "knowledge_level": "Intermediate",
        "learning_goal": "Academic",
    }
    
    prompt = get_system_prompt_from_profile(profile)
    
    assert "Data Scientist" in prompt
    assert "Intermediate" in prompt
    assert "Academic" in prompt
    # Should use defaults for missing fields
    assert "Friendly and encouraging" in prompt


def test_get_system_prompt_from_empty_profile():
    """Test generating a system prompt from an empty profile."""
    prompt = get_system_prompt_from_profile({})
    
    # Should use all defaults
    for key, value in DEFAULT_USER_PROFILE.items():
        assert value in prompt


def test_get_system_prompt_from_none_profile():
    """Test generating a system prompt from None."""
    prompt = get_system_prompt_from_profile(None)
    
    # Should use all defaults
    assert "Learner" in prompt
    assert "Beginner" in prompt


def test_validate_profile_valid():
    """Test validating a valid profile."""
    profile = {
        "user_role": "Teacher",
        "knowledge_level": "Advanced",
        "learning_goal": "Academic",
        "learning_style": "Visual",
        "chosen_vibe": "Professional",
        "other_context": "Teaching college students"
    }
    
    validated = validate_profile(profile)
    
    assert validated["user_role"] == "Teacher"
    assert validated["knowledge_level"] == "Advanced"
    assert validated["learning_goal"] == "Academic"
    assert validated["learning_style"] == "Visual"


def test_validate_profile_invalid_knowledge_level():
    """Test validating a profile with invalid knowledge level."""
    profile = {
        "user_role": "Student",
        "knowledge_level": "Super Expert",  # Invalid
        "learning_goal": "Practical",
    }
    
    validated = validate_profile(profile)
    
    # Invalid knowledge_level should be replaced with default
    assert validated["knowledge_level"] == DEFAULT_USER_PROFILE["knowledge_level"]
    assert validated["user_role"] == "Student"


def test_validate_profile_invalid_learning_goal():
    """Test validating a profile with invalid learning goal."""
    profile = {
        "user_role": "Student",
        "knowledge_level": "Beginner",
        "learning_goal": "Fun",  # Invalid
    }
    
    validated = validate_profile(profile)
    
    # Invalid learning_goal should be replaced with default
    assert validated["learning_goal"] == DEFAULT_USER_PROFILE["learning_goal"]


def test_validate_profile_non_string_values():
    """Test validating a profile with non-string values."""
    profile = {
        "user_role": 123,  # Number instead of string
        "knowledge_level": "Beginner",
    }
    
    validated = validate_profile(profile)
    
    # Should convert to string
    assert validated["user_role"] == "123"
    assert isinstance(validated["user_role"], str)


def test_validate_profile_missing_fields():
    """Test validating a profile with missing fields."""
    profile = {
        "user_role": "Developer",
    }
    
    validated = validate_profile(profile)
    
    # Should fill in defaults for missing fields
    assert validated["user_role"] == "Developer"
    assert validated["knowledge_level"] == DEFAULT_USER_PROFILE["knowledge_level"]
    assert validated["learning_goal"] == DEFAULT_USER_PROFILE["learning_goal"]
    assert validated["learning_style"] == DEFAULT_USER_PROFILE["learning_style"]
    assert validated["chosen_vibe"] == DEFAULT_USER_PROFILE["chosen_vibe"]
    assert validated["other_context"] == DEFAULT_USER_PROFILE["other_context"]
    assert validated["preferred_name"] == DEFAULT_USER_PROFILE["preferred_name"]
    assert validated["background_level"] == DEFAULT_USER_PROFILE["background_level"]


def test_get_system_prompt_from_profile_includes_preferred_name_and_background():
    profile = {
        "preferred_name": "J",
        "background_level": "New to machine learning but strong in software engineering.",
    }

    prompt = get_system_prompt_from_profile(profile)

    assert "Preferred Name" in prompt
    assert "Background And Level" in prompt
    assert "J" in prompt
    assert "New to machine learning but strong in software engineering." in prompt


def test_validate_profile_preserves_non_string_custom_fields():
    profile = {
        "onboarding_goals": ["curiosity", "career_work"],
        "discovery_source": "search",
    }
    validated = validate_profile(profile)
    assert isinstance(validated["onboarding_goals"], list)
    assert validated["onboarding_goals"] == ["curiosity", "career_work"]


if __name__ == "__main__":
    print("Running tutor prompts tests...")
    
    test_get_system_prompt()
    print("✅ test_get_system_prompt")
    
    test_get_system_prompt_defaults()
    print("✅ test_get_system_prompt_defaults")
    
    test_get_topic_calibration_prompt()
    print("✅ test_get_topic_calibration_prompt")
    
    test_get_system_prompt_from_profile()
    print("✅ test_get_system_prompt_from_profile")
    
    test_get_system_prompt_from_empty_profile()
    print("✅ test_get_system_prompt_from_empty_profile")
    
    test_get_system_prompt_from_none_profile()
    print("✅ test_get_system_prompt_from_none_profile")
    
    test_validate_profile_valid()
    print("✅ test_validate_profile_valid")
    
    test_validate_profile_invalid_knowledge_level()
    print("✅ test_validate_profile_invalid_knowledge_level")
    
    test_validate_profile_invalid_learning_goal()
    print("✅ test_validate_profile_invalid_learning_goal")
    
    test_validate_profile_non_string_values()
    print("✅ test_validate_profile_non_string_values")
    
    test_validate_profile_missing_fields()
    print("✅ test_validate_profile_missing_fields")
    
    print()
    print("🎉 All tutor prompts tests passed!")
