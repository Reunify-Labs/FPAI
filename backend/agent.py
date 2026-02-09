"""
Agent with tool calling support.

This module provides an agent that can use the LLM with function calling
to invoke tools like Wikipedia image search.
"""

import json
import os

from llm_client import LLMError, openai_chat
from wiki_images import WikiImageError, search_wiki_images, verify_image_url


# Define available tools
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "search_wiki_images",
            "description": "Search Wikipedia Commons for images related to a topic. Use this when the user asks for images, pictures, or visual content about something.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The search term to find images for (e.g., 'aurora borealis', 'Eiffel Tower', 'red panda')",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Maximum number of images to return (1-10)",
                        "default": 3,
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_math_animation",
            "description": "Generate a mathematical animation video using Manim. Use this ONLY when the user asks for a visual explanation of a MATHEMATICAL or PHYSICS concept (e.g. calculus, linear algebra, kinematics). Do NOT use for general topics like animals, history, or basic definitions.",
            "parameters": {
                "type": "object",
                "properties": {
                    "topic": {
                        "type": "string",
                        "description": "The math/physics topic to explain (e.g., 'Euler's Identity', 'Projectile Motion')",
                    },
                },
                "required": ["topic"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_learner_profile",
            "description": (
                "Update the learner's profile based on observed behavior during the conversation. "
                "Use this tool when you observe that the learner's actual level differs from their profile, "
                "or when they explicitly indicate a preference change. Examples: "
                "- Update knowledge_level to 'Advanced' if the learner uses advanced terminology correctly. "
                "- Update knowledge_level to 'Beginner' if the learner struggles with basic concepts. "
                "- Update learning_style if the learner asks for more code examples or visual explanations. "
                "- Update chosen_vibe if the learner asks you to be more formal or casual."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "knowledge_level": {
                        "type": "string",
                        "enum": ["Beginner", "Intermediate", "Advanced"],
                        "description": "Updated knowledge level based on observed understanding",
                    },
                    "learning_goal": {
                        "type": "string",
                        "enum": ["Academic", "Practical"],
                        "description": "Academic (theory-focused) or Practical (application-focused)",
                    },
                    "learning_style": {
                        "type": "string",
                        "description": "Preferred content format (e.g., 'Code-heavy', 'Visual', 'Textual', 'Mixed')",
                    },
                    "chosen_vibe": {
                        "type": "string",
                        "description": "Personality/tone preference (e.g., 'Friendly', 'Professional', 'Sarcastic but helpful')",
                    },
                    "other_context": {
                        "type": "string",
                        "description": "Additional context or constraints observed",
                    },
                    "reason": {
                        "type": "string",
                        "description": "Brief explanation of why the profile is being updated",
                    },
                },
                "required": ["reason"],
            },
        },
    },
]


def execute_tool(name, arguments, session=None):
    """Execute a tool by name with the given arguments.
    
    Args:
        name: The tool name to execute
        arguments: Dictionary of arguments for the tool
        session: Optional Session object (required for update_learner_profile)
    
    Returns:
        Dictionary with 'success' key and tool-specific results
    """
    if name == "search_wiki_images":
        query = arguments.get("query", "")
        limit = arguments.get("limit", 3)
        try:
            images = search_wiki_images(query, limit=limit)
            # Verify each image
            verified_images = []
            for img in images:
                ok, content_type = verify_image_url(img.get("url"))
                if ok:
                    verified_images.append({
                        "title": img.get("title"),
                        "url": img.get("url"),
                        "mime": content_type or img.get("mime"),
                    })
            if not verified_images:
                return {"success": False, "error": f"No valid images found for '{query}'"}
            return {"success": True, "images": verified_images}
        except WikiImageError as e:
            return {"success": False, "error": str(e)}
    
    elif name == "generate_math_animation":
        from math_anim import create_math_animation
        topic = arguments.get("topic", "")
        return create_math_animation(topic)
    
    elif name == "update_learner_profile":
        # This tool updates the learner's profile in the session
        if session is None:
            return {
                "success": False,
                "error": "Session context required for profile updates",
            }
        
        reason = arguments.get("reason", "No reason provided")
        
        # Get current profile or initialize empty
        current_profile = session.user_profile or {}
        previous_profile = current_profile.copy()
        
        # Update only the fields that were provided
        updatable_fields = [
            "knowledge_level",
            "learning_goal",
            "learning_style",
            "chosen_vibe",
            "other_context",
        ]
        
        updates_made = {}
        for field in updatable_fields:
            if field in arguments and arguments[field]:
                old_value = current_profile.get(field, "Not set")
                new_value = arguments[field]
                if old_value != new_value:
                    current_profile[field] = new_value
                    updates_made[field] = {"from": old_value, "to": new_value}
        
        if not updates_made:
            return {
                "success": True,
                "message": "No changes needed - profile already matches",
                "current_profile": current_profile,
            }
        
        # Update the session's user_profile
        session.user_profile = current_profile
        
        return {
            "success": True,
            "message": f"Profile updated: {reason}",
            "updates": updates_made,
            "current_profile": current_profile,
        }
        
    else:
        return {"success": False, "error": f"Unknown tool: {name}"}


def run_agent(
    user_message,
    system_message=None,
    model=None,
    max_turns=5,
    verbose=True,
):
    """
    Run the agent with tool calling support.
    
    Args:
        user_message: The user's query
        system_message: Optional system prompt
        model: Model to use (defaults to OPENAI_MODEL env var)
        max_turns: Maximum conversation turns (to prevent infinite loops)
        verbose: Print intermediate steps
    
    Returns:
        The final response from the agent
    """
    model = model or os.getenv("OPENAI_MODEL", "meta/llama-3.1-8b-instruct")
    
    system_message = system_message or (
        "You are a helpful assistant that can search for images on Wikipedia. "
        "When a user asks for images or visual content, use the search_wiki_images tool. "
        "After getting image results, describe what you found and provide the image URLs."
    )
    
    messages = [
        {"role": "system", "content": system_message},
        {"role": "user", "content": user_message},
    ]
    
    for turn in range(max_turns):
        if verbose:
            print(f"\n--- Turn {turn + 1} ---")
        
        try:
            response = openai_chat(
                messages,
                model=model,
                tools=TOOLS,
                tool_choice="auto",
                max_tokens=1024,
                timeout=120,
            )
        except LLMError as e:
            if verbose:
                print(f"Error: {e}")
            return f"Error: {e}"
        
        content = response.get("content")
        tool_calls = response.get("tool_calls")
        
        if verbose:
            if content:
                print(f"Assistant: {content[:200]}..." if len(content or "") > 200 else f"Assistant: {content}")
            if tool_calls:
                print(f"Tool calls: {len(tool_calls)}")
        
        # If no tool calls, we're done
        if not tool_calls:
            return content
        
        # Add assistant message with tool calls
        messages.append({
            "role": "assistant",
            "content": content,
            "tool_calls": tool_calls,
        })
        
        # Execute each tool call
        for tool_call in tool_calls:
            tool_id = tool_call.get("id")
            function = tool_call.get("function", {})
            name = function.get("name")
            
            try:
                arguments = json.loads(function.get("arguments", "{}"))
            except json.JSONDecodeError:
                arguments = {}
            
            if verbose:
                print(f"  Calling {name}({arguments})")
            
            result = execute_tool(name, arguments)
            
            if verbose:
                print(f"  Result: {json.dumps(result, indent=2)[:300]}...")
            
            # Add tool result message
            messages.append({
                "role": "tool",
                "tool_call_id": tool_id,
                "content": json.dumps(result),
            })
    
    return "Max turns reached without final response"


def run_agent_with_session(
    session,
    user_message,
    model=None,
    max_turns=5,
    verbose=True,
):
    """
    Run the agent with session context, maintaining conversation history.
    
    Args:
        session: Session object containing conversation context
        user_message: The user's query
        model: Model to use (defaults to OPENAI_MODEL env var)
        max_turns: Maximum conversation turns (to prevent infinite loops)
        verbose: Print intermediate steps
    
    Returns:
        Block object containing the response
    """
    from models import Block
    
    model = model or os.getenv("OPENAI_MODEL", "meta/llama-3.1-8b-instruct")
    
    # Add user message to session
    session.add_user_message(user_message)
    
    # Get messages from session context
    messages = session.get_context_messages()
    
    # Create a block for this response
    response_block = Block(
        block_type="text",
        metadata={
            "user_message": user_message,
            "model": model,
        }
    )
    
    for turn in range(max_turns):
        if verbose:
            print(f"\n--- Turn {turn + 1} ---")
        
        try:
            response = openai_chat(
                messages,
                model=model,
                tools=TOOLS,
                tool_choice="auto",
                max_tokens=1024,
                timeout=120,
            )
        except LLMError as e:
            if verbose:
                print(f"Error: {e}")
            response_block.content = f"Error: {e}"
            response_block.metadata["error"] = str(e)
            session.add_block(response_block)
            return response_block
        
        content = response.get("content")
        tool_calls = response.get("tool_calls")
        
        if verbose:
            if content:
                print(f"Assistant: {content[:200]}..." if len(content or "") > 200 else f"Assistant: {content}")
            if tool_calls:
                print(f"Tool calls: {len(tool_calls)}")
        
        # If no tool calls, we're done
        if not tool_calls:
            response_block.content = content or ""
            session.add_assistant_message(content)
            session.add_block(response_block)
            return response_block
        
        # Add assistant message with tool calls
        messages.append({
            "role": "assistant",
            "content": content,
            "tool_calls": tool_calls,
        })
        session.add_assistant_message(content, tool_calls)
        
        # Execute each tool call and store results in metadata (not subblocks)
        # Subblocks are only created when user drills down via /continue
        if "tool_results" not in response_block.metadata:
            response_block.metadata["tool_results"] = []
        
        for tool_call in tool_calls:
            tool_id = tool_call.get("id")
            function = tool_call.get("function", {})
            name = function.get("name")
            
            try:
                arguments = json.loads(function.get("arguments", "{}"))
            except json.JSONDecodeError:
                arguments = {}
            
            if verbose:
                print(f"  Calling {name}({arguments})")
            
            result = execute_tool(name, arguments, session=session)
            
            if verbose:
                print(f"  Result: {json.dumps(result, indent=2)[:300]}...")
            
            # Store tool result in metadata instead of subblock
            tool_result_entry = {
                "tool_name": name,
                "tool_call_id": tool_id,
                "arguments": arguments,
                "success": result.get("success", False),
                "result": result,
            }
            
            # Add images directly if present
            if result.get("images"):
                tool_result_entry["images"] = result["images"]
            
            # Add video info if present (for animations)
            if result.get("video_url"):
                tool_result_entry["video_url"] = result["video_url"]
            if result.get("s3_key"):
                tool_result_entry["s3_key"] = result["s3_key"]
            if result.get("s3_bucket"):
                tool_result_entry["s3_bucket"] = result["s3_bucket"]
            
            response_block.metadata["tool_results"].append(tool_result_entry)
            
            # Add tool result message
            result_str = json.dumps(result)
            messages.append({
                "role": "tool",
                "tool_call_id": tool_id,
                "content": result_str,
            })
            session.add_tool_result(tool_id, result_str)
    
    response_block.content = "Max turns reached without final response"
    response_block.metadata["max_turns_reached"] = True
    session.add_block(response_block)
    return response_block


def demo_agent():
    """Demo the agent with some example queries."""
    queries = [
        "Find me some images of the Northern Lights",
        "Show me pictures of the Great Wall of China",
        "What is the capital of France?",  # Should NOT trigger tool call
    ]
    
    for query in queries:
        print("\n" + "=" * 60)
        print(f"User: {query}")
        print("=" * 60)
        
        result = run_agent(query)
        
        print("\n--- Final Response ---")
        print(result)


if __name__ == "__main__":
    demo_agent()
