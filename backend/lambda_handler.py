"""
AWS Lambda handler for the FPAI backend API.

This module provides HTTP endpoints for the agent functionality,
deployed as an AWS Lambda function with API Gateway.

Endpoints:
- POST /chat - Start a new chat session (expects: {"question": "..."})
- POST /continue - Continue an existing session (expects: {"session_id": "...", "question": "..."})
- GET /health - Health check
- GET /tools - List available tools
- GET/POST /images - Search for images
"""

import json
import os
import traceback

from agent import run_agent_with_session, execute_tool, TOOLS
from llm_client import LLMError
from models import session_store
from tutor_prompts import (
    get_system_prompt_from_profile,
    get_topic_calibration_prompt,
    validate_profile,
    DEFAULT_USER_PROFILE,
)


def create_response(status_code, body, cors=True):
    """Create an API Gateway response with proper headers."""
    headers = {
        "Content-Type": "application/json",
    }
    if cors:
        headers.update({
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        })
    return {
        "statusCode": status_code,
        "headers": headers,
        "body": json.dumps(body) if isinstance(body, (dict, list)) else body,
    }


def handle_chat(event):
    """
    Start a new chat session with personalized tutor support.
    
    POST /chat
    Body: {
        "question": "user question",
        "system_prompt": "optional system prompt (overrides tutor profile)",
        "user_profile": {
            "user_role": "Software Engineer",
            "knowledge_level": "Beginner|Intermediate|Advanced",
            "learning_goal": "Academic|Practical",
            "learning_style": "Code-heavy|Visual|Textual|Mixed",
            "chosen_vibe": "Friendly and encouraging|Sarcastic but helpful|...",
            "other_context": "Any additional preferences"
        },
        "topic_name": "optional topic for calibration questions"
    }
    
    Returns:
    {
        "success": true,
        "session_id": "uuid",
        "block": {
            "id": "uuid",
            "content": "response text",
            "block_type": "text",
            "subblocks": [],
            "metadata": {...},
            "created_at": "iso timestamp"
        },
        "user_profile": {...}  // The validated user profile used
    }
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return create_response(400, {"error": "Invalid JSON body"})
    
    question = body.get("question")
    if not question:
        return create_response(400, {"error": "Missing 'question' field"})
    
    system_prompt = body.get("system_prompt")
    model = body.get("model") or os.getenv(
        "OPENAI_MODEL", "z-ai/glm4.7"
    )
    
    # Handle user profile for personalized tutoring
    user_profile = body.get("user_profile", {})
    topic_name = body.get("topic_name")
    
    # Validate and merge with defaults
    validated_profile = validate_profile(user_profile) if user_profile else None
    
    # Generate the system prompt based on profile or use provided/default
    if system_prompt:
        # User provided explicit system prompt, use it
        final_system_prompt = system_prompt
    elif validated_profile:
        # Generate personalized tutor prompt from profile
        final_system_prompt = get_system_prompt_from_profile(validated_profile)
    else:
        # Default fallback system prompt
        final_system_prompt = (
            "You are a helpful assistant that can search for images on Wikipedia. "
            "When a user asks for images or visual content, use the search_wiki_images "
            "tool. After getting image results, describe what you found and provide "
            "the image URLs."
        )
    
    # If topic_name is provided, prepend calibration prompt
    if topic_name:
        calibration_prompt = get_topic_calibration_prompt(topic_name)
        question = f"{calibration_prompt}\n\nUser's initial question: {question}"
    
    # Create session with user profile and optional client-provided session_id
    session = session_store.create(
        session_id=body.get("session_id"),
        system_message=final_system_prompt,
        user_profile=validated_profile or {},
    )
    
    try:
        # Run agent with session context
        block = run_agent_with_session(
            session=session,
            user_message=question,
            model=model,
            verbose=False,
        )
        
        # Save the session
        session_store.save(session)
        
        response_data = {
            "success": True,
            "session_id": session.id,
            "block": block.to_dict(),
        }
        
        # Include user profile in response if it was set
        if validated_profile:
            response_data["user_profile"] = validated_profile
        
        return create_response(200, response_data)
    except LLMError as e:
        return create_response(502, {
            "success": False,
            "error": f"LLM error: {str(e)}",
        })
    except Exception as e:
        traceback.print_exc()
        return create_response(500, {
            "success": False,
            "error": f"Internal error: {str(e)}",
        })


def handle_continue(event):
    """
    Continue an existing chat session with personalized tutor support.
    Supports drilling down into concepts via parent_block_id.
    
    POST /continue
    Body: {
        "session_id": "uuid",
        "question": "follow-up question",
        "parent_block_id": "optional block_id to drill down into (creates subblock)",
        "topic_name": "optional new topic for calibration questions",
        "update_profile": {  // Optional: update user profile mid-session
            "knowledge_level": "Advanced",
            ...
        }
    }
    
    Returns:
    {
        "success": true,
        "session_id": "uuid",
        "block": {
            "id": "uuid",
            "content": "response text",
            "block_type": "text",
            "subblocks": [],  // Empty initially, populated when drilling down
            "metadata": {
                "tool_results": [...],  // Tool outputs (images, animations)
                "parent_block_id": "..." // If this is a subblock
            },
            "created_at": "iso timestamp"
        },
        "parent_block_id": "..." // If drilling down, shows which block was expanded
        "user_profile": {...}  // Current user profile
    }
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return create_response(400, {"error": "Invalid JSON body"})
    
    session_id = body.get("session_id")
    if not session_id:
        return create_response(400, {"error": "Missing 'session_id' field"})
    
    question = body.get("question")
    if not question:
        return create_response(400, {"error": "Missing 'question' field"})
    
    model = body.get("model") or os.getenv(
        "OPENAI_MODEL", "z-ai/glm4.7"
    )
    topic_name = body.get("topic_name")
    update_profile = body.get("update_profile")
    parent_block_id = body.get("parent_block_id")  # For drilling down
    
    # Retrieve the session
    session = session_store.get(session_id)
    if not session:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })
    
    # Update user profile if requested
    if update_profile and isinstance(update_profile, dict):
        # Merge with existing profile
        current_profile = session.user_profile or {}
        merged_profile = {**current_profile, **update_profile}
        session.user_profile = validate_profile(merged_profile)
    
    # If topic_name is provided, prepend calibration prompt for the new topic
    if topic_name:
        calibration_prompt = get_topic_calibration_prompt(topic_name)
        question = f"{calibration_prompt}\n\nUser's question: {question}"
    
    try:
        # Run agent with existing session context
        block = run_agent_with_session(
            session=session,
            user_message=question,
            model=model,
            verbose=False,
        )
        
        # If parent_block_id is provided, attach this block as a subblock
        if parent_block_id:
            block.metadata["parent_block_id"] = parent_block_id
            # Find the parent block and add this as a subblock
            parent_block = find_block_by_id(session.blocks, parent_block_id)
            if parent_block:
                parent_block.add_subblock(block)
        
        # Save the updated session
        session_store.save(session)
        
        response_data = {
            "success": True,
            "session_id": session.id,
            "block": block.to_dict(),
        }
        
        # Include parent info if drilling down
        if parent_block_id:
            response_data["parent_block_id"] = parent_block_id
        
        # Include user profile in response if available
        if session.user_profile:
            response_data["user_profile"] = session.user_profile
        
        return create_response(200, response_data)
    except LLMError as e:
        return create_response(502, {
            "success": False,
            "error": f"LLM error: {str(e)}",
        })
    except Exception as e:
        traceback.print_exc()
        return create_response(500, {
            "success": False,
            "error": f"Internal error: {str(e)}",
        })


def find_block_by_id(blocks, block_id):
    """
    Recursively search for a block by ID in a list of blocks.
    
    Args:
        blocks: List of Block objects to search
        block_id: The ID to find
    
    Returns:
        Block if found, None otherwise
    """
    for block in blocks:
        if block.id == block_id:
            return block
        # Recursively search subblocks
        found = find_block_by_id(block.subblocks, block_id)
        if found:
            return found
    return None


def handle_create_session(event):
    """
    Explicitly create a new session (POST /session).
    This allows the client to get a session_id immediately before starting a possibly long-running chat.
    """
    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return create_response(400, {"error": "Invalid JSON body"})
    
    user_profile = body.get("user_profile")
    validated_profile = validate_profile(user_profile) if user_profile else None
    
    session = session_store.create(user_profile=validated_profile)
    
    return create_response(200, {
        "success": True,
        "session_id": session.id,
        "message": "Session created successfully"
    })


def handle_session(event):
    """
    Get session information.
    
    GET /session?id=uuid
    
    Returns the full session with all blocks and conversation history.
    Video URLs are regenerated to ensure they're always valid.
    """
    params = event.get("queryStringParameters") or {}
    session_id = params.get("id")
    
    if not session_id:
        return create_response(400, {"error": "Missing 'id' parameter"})
    
    session = session_store.get(session_id)
    if not session:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })
    
    # Convert to dict and regenerate any expired video URLs
    session_dict = session.to_dict()
    session_dict["blocks"] = regenerate_video_urls_in_blocks(session_dict.get("blocks", []))
    
    return create_response(200, {
        "success": True,
        "session": session_dict,
    })


def regenerate_video_urls_in_blocks(blocks):
    """
    Recursively scan blocks and regenerate presigned URLs for any videos.
    
    Looks for tool_results with s3_key and s3_bucket in metadata,
    and generates fresh presigned URLs.
    """
    from math_anim import regenerate_presigned_url
    
    for block in blocks:
        # Check tool_results in metadata
        tool_results = block.get("metadata", {}).get("tool_results", [])
        for result in tool_results:
            s3_key = result.get("s3_key")
            s3_bucket = result.get("s3_bucket")
            if s3_key and s3_bucket:
                # Regenerate fresh presigned URL
                result["video_url"] = regenerate_presigned_url(s3_bucket, s3_key)
        
        # Recursively process subblocks
        if block.get("subblocks"):
            regenerate_video_urls_in_blocks(block["subblocks"])
    
    return blocks


def handle_search_images(event):
    """
    Handle image search requests.
    
    GET /images?query=...&limit=3
    POST /images  Body: {"query": "...", "limit": 3}
    """
    if event.get("httpMethod") == "GET":
        params = event.get("queryStringParameters") or {}
        query = params.get("query", "")
        limit = int(params.get("limit", 3))
    else:
        try:
            body = json.loads(event.get("body", "{}"))
            query = body.get("query", "")
            limit = int(body.get("limit", 3))
        except (json.JSONDecodeError, ValueError):
            return create_response(400, {"error": "Invalid request"})
    
    if not query:
        return create_response(400, {"error": "Missing 'query' parameter"})
    
    result = execute_tool("search_wiki_images", {"query": query, "limit": limit})
    
    if result.get("success"):
        return create_response(200, result)
    else:
        return create_response(404, result)


def handle_tools(event):
    """
    Get available tools.
    
    GET /tools
    """
    return create_response(200, {
        "tools": TOOLS,
    })


def handle_health(event):
    """
    Health check endpoint.
    
    GET /health
    """
    return create_response(200, {
        "status": "healthy",
        "version": "1.0.0",
    })


def handler(event, context):
    """
    Main Lambda handler - routes requests to appropriate handlers.
    """
    # Handle CORS preflight
    if event.get("httpMethod") == "OPTIONS":
        return create_response(200, "")
    
    path = event.get("path", "/")
    method = event.get("httpMethod", "GET")
    
    # Route requests
    if path == "/health" or path == "/":
        return handle_health(event)
    elif path == "/chat" and method == "POST":
        return handle_chat(event)
    elif path == "/continue" and method == "POST":
        return handle_continue(event)
    elif path == "/session":
        if method == "POST":
            return handle_create_session(event)
        elif method == "GET":
            return handle_session(event)
    elif path == "/images":
        return handle_search_images(event)
    elif path == "/tools" and method == "GET":
        return handle_tools(event)
    else:
        return create_response(404, {
            "error": f"Not found: {method} {path}",
        })


# For local testing
if __name__ == "__main__":
    print("Testing /chat endpoint...")
    chat_event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({
            "question": "Find me images of pandas"
        })
    }
    result = handler(chat_event, None)
    response_body = json.loads(result["body"])
    print(json.dumps(response_body, indent=2))
    
    if response_body.get("success"):
        session_id = response_body.get("session_id")
        print(f"\nTesting /continue endpoint with session: {session_id}...")
        continue_event = {
            "httpMethod": "POST",
            "path": "/continue",
            "body": json.dumps({
                "session_id": session_id,
                "question": "Show me more images of red pandas"
            })
        }
        result = handler(continue_event, None)
        print(json.dumps(json.loads(result["body"]), indent=2))
