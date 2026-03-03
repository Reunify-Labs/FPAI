from unittest.mock import MagicMock
import pytest

# Setup default mock behaviors for DynamoDB
mock_table = MagicMock()
mock_table.scan.return_value = {"Items": []}
mock_table.get_item.return_value = {}
mock_table.put_item.return_value = {}
mock_table.update_item.return_value = {}

mock_db_resource = MagicMock()
mock_db_resource.Table.return_value = mock_table

mock_lambda = MagicMock()
mock_lambda.invoke.return_value = {"StatusCode": 202, "Payload": MagicMock()}

@pytest.fixture(autouse=True)
def mock_aws_env(monkeypatch):
    """Set up dummy AWS environment variables for all tests."""
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "dummy")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "dummy")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")
    monkeypatch.setenv("JOBS_TABLE", "fpai-jobs-test")
    monkeypatch.setenv("SESSIONS_TABLE", "fpai-sessions-test")
    monkeypatch.setenv("SESSION_SHARES_TABLE", "fpai-session-shares-test")
    monkeypatch.setenv("UPLOAD_PREP_TABLE", "fpai-upload-prep-test")
    monkeypatch.setenv("AWS_LAMBDA_FUNCTION_NAME", "fpai-backend-test")
    monkeypatch.setenv("AUTH_REQUIRED", "false")


@pytest.fixture(autouse=True)
def mock_boto3(monkeypatch):
    """
    Patch boto3's resource/client methods without replacing the boto3 module.
    This keeps boto3 submodules (e.g. boto3.dynamodb.conditions) importable.
    """
    import boto3

    monkeypatch.setattr(boto3, "resource", MagicMock(return_value=mock_db_resource))
    monkeypatch.setattr(boto3, "client", MagicMock(return_value=mock_lambda))
