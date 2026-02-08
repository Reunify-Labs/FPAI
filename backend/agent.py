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
    }
]


def execute_tool(name, arguments):
    """Execute a tool by name with the given arguments."""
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
                timeout=60,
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
