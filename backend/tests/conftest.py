import sys
from unittest.mock import MagicMock
import pytest

# Mock boto3 for all tests in the session
mock_boto3 = MagicMock()
sys.modules['boto3'] = mock_boto3

@pytest.fixture(autouse=True)
def mock_aws_env(monkeypatch):
    """Set up dummy AWS environment variables for all tests."""
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "dummy")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "dummy")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")
    monkeypatch.setenv("JOBS_TABLE", "fpai-jobs-test")
    monkeypatch.setenv("SESSIONS_TABLE", "fpai-sessions-test")
