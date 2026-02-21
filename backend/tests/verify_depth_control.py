import sys
import os
from pprint import pprint

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), "backend"))

from tutor_prompts import get_system_prompt_from_profile, validate_profile

def test_depth_prompts():
    depths = ["Short", "Medium", "Long"]
    
    for depth in depths:
        print(f"\n--- Testing Depth: {depth} ---")
        profile = {
            "knowledge_level": "Beginner",
            "learning_goal": "Practical",
            "explanation_depth": depth
        }
        
        validated = validate_profile(profile)
        print(f"Validated depth: {validated['explanation_depth']}")
        
        prompt = get_system_prompt_from_profile(validated)
        
        # Check if depth is in the prompt
        if f"Explanation Depth:** {depth}" in prompt:
            print(f"✅ Depth '{depth}' found in system prompt.")
        else:
            print(f"❌ Depth '{depth}' NOT found in system prompt.")
            
        # Check for textbook format rule
        if "Applies ONLY if Depth is Medium or Long" in prompt:
            print("✅ Textbook format rule found.")
        else:
            print("❌ Textbook format rule NOT found.")

if __name__ == "__main__":
    test_depth_prompts()
