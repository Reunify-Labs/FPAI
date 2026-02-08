"""
AWS Lambda handler for the FPAI backend API.

This module provides HTTP endpoints for the agent functionality,
deployed as an AWS Lambda function with API Gateway.
"""

import json
import os
import traceback

from agent import run_agent, execute_tool, TOOLS
from llm_client import LLMError, openai_chat
from wiki_images import search_wiki_images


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
    Handle chat requests.
    
    POST /chat
    Body: {"message": "user message", "system_prompt": "optional system prompt"}
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return create_response(400, {"error": "Invalid JSON body"})
    
    message = body.get("message")
    if not message:
        return create_response(400, {"error": "Missing 'message' field"})
    
    system_prompt = body.get("system_prompt")
    model = body.get("model") or os.getenv("OPENAI_MODEL", "meta/llama-3.1-8b-instruct")
    
    try:
        result = run_agent(
            user_message=message,
            system_message=system_prompt,
            model=model,
            verbose=False,
        )
        return create_response(200, {
            "success": True,
            "response": result,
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
    # Test chat endpoint
    test_event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({
            "message": "Find me images of pandas"
        })
    }
    result = handler(test_event, None)
    print(json.dumps(json.loads(result["body"]), indent=2))
