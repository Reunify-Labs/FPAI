"""
Unit tests for the Lambda handler.
"""

import json
import sys
import os

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lambda_handler import handler, create_response


def test_health_endpoint():
    """Test the health check endpoint."""
    event = {
        "httpMethod": "GET",
        "path": "/health",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["status"] == "healthy"


def test_root_endpoint():
    """Test the root endpoint returns health."""
    event = {
        "httpMethod": "GET",
        "path": "/",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 200


def test_tools_endpoint():
    """Test the tools listing endpoint."""
    event = {
        "httpMethod": "GET",
        "path": "/tools",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert "tools" in body
    assert len(body["tools"]) > 0


def test_cors_preflight():
    """Test CORS preflight request."""
    event = {
        "httpMethod": "OPTIONS",
        "path": "/chat",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 200
    assert "Access-Control-Allow-Origin" in response["headers"]


def test_not_found():
    """Test 404 for unknown routes."""
    event = {
        "httpMethod": "GET",
        "path": "/unknown",
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 404


def test_chat_missing_question():
    """Test chat endpoint with missing question."""
    event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({}),
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body


def test_continue_missing_session_id():
    """Test continue endpoint with missing session_id."""
    event = {
        "httpMethod": "POST",
        "path": "/continue",
        "body": json.dumps({"question": "follow up"}),
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body


def test_images_missing_query():
    """Test images endpoint with missing query."""
    event = {
        "httpMethod": "GET",
        "path": "/images",
        "queryStringParameters": {},
    }
    
    response = handler(event, None)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body


def test_create_response_cors():
    """Test response creation with CORS headers."""
    response = create_response(200, {"test": "data"})
    
    assert response["statusCode"] == 200
    assert "Access-Control-Allow-Origin" in response["headers"]
    assert response["headers"]["Access-Control-Allow-Origin"] == "*"


def test_create_response_no_cors():
    """Test response creation without CORS headers."""
    response = create_response(200, {"test": "data"}, cors=False)
    
    assert response["statusCode"] == 200
    assert "Access-Control-Allow-Origin" not in response["headers"]
