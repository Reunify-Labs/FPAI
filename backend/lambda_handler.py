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
from models import Block, Session, session_store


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
    Start a new chat session.
    
    POST /chat
    Body: {"question": "user question", "system_prompt": "optional system prompt"}
    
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
        }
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
    model = body.get("model") or os.getenv("OPENAI_MODEL", "meta/llama-3.1-8b-instruct")
    
    # Create a new session
    default_system = (
        "You are a helpful assistant that can search for images on Wikipedia. "
        "When a user asks for images or visual content, use the search_wiki_images tool. "
        "After getting image results, describe what you found and provide the image URLs."
    )
    session = session_store.create(system_message=system_prompt or default_system)
    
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
        
        return create_response(200, {
            "success": True,
            "session_id": session.id,
            "block": block.to_dict(),
        })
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
    Continue an existing chat session.
    
    POST /continue
    Body: {"session_id": "uuid", "question": "follow-up question"}
    
    Returns:
    {
        "success": true,
        "session_id": "uuid",
        "block": {
            "id": "uuid",
            "content": "response text",
            "block_type": "text",
            "subblocks": [...],  // Contains previous conversation blocks
            "metadata": {...},
            "created_at": "iso timestamp"
        }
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
    
    model = body.get("model") or os.getenv("OPENAI_MODEL", "meta/llama-3.1-8b-instruct")
    
    # Retrieve the session
    session = session_store.get(session_id)
    if not session:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })
    
    try:
        # Run agent with existing session context
        block = run_agent_with_session(
            session=session,
            user_message=question,
            model=model,
            verbose=False,
        )
        
        # The block now includes subblocks from previous conversation
        # Add previous blocks as subblocks to show conversation history
        if len(session.blocks) > 1:
            # The latest block is the current response
            # Previous blocks are the conversation history
            for prev_block in session.blocks[:-1]:
                block.subblocks.append(prev_block)
        
        # Save the updated session
        session_store.save(session)
        
        return create_response(200, {
            "success": True,
            "session_id": session.id,
            "block": block.to_dict(),
        })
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


def handle_session(event):
    """
    Get session information.
    
    GET /session?id=uuid
    
    Returns the full session with all blocks and conversation history.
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
    
    return create_response(200, {
        "success": True,
        "session": session.to_dict(),
    })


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
    elif path == "/session" and method == "GET":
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
