import sys
from unittest.mock import MagicMock
import pytest

# Mock boto3 for all tests in the session
mock_boto3 = MagicMock()

# Setup default mock behaviors for DynamoDB
mock_table = MagicMock()
mock_table.scan.return_value = {"Items": []}
mock_table.get_item.return_value = {}
mock_table.put_item.return_value = {}
mock_table.update_item.return_value = {}

mock_db_resource = MagicMock()
mock_db_resource.Table.return_value = mock_table
mock_boto3.resource.return_value = mock_db_resource

mock_lambda = MagicMock()
mock_lambda.invoke.return_value = {"StatusCode": 202, "Payload": MagicMock()}
mock_boto3.client.return_value = mock_lambda

sys.modules['boto3'] = mock_boto3

@pytest.fixture(autouse=True)
def mock_aws_env(monkeypatch):
    """Set up dummy AWS environment variables for all tests."""
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "dummy")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "dummy")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")
    monkeypatch.setenv("JOBS_TABLE", "fpai-jobs-test")
    monkeypatch.setenv("SESSIONS_TABLE", "fpai-sessions-test")
    monkeypatch.setenv("AWS_LAMBDA_FUNCTION_NAME", "fpai-backend-test")
