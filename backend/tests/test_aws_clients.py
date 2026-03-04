from unittest.mock import patch

import aws_clients


def test_get_aws_client_prefers_service_specific_endpoint(monkeypatch):
    monkeypatch.setenv("AWS_ENDPOINT_URL", "http://global:4566")
    monkeypatch.setenv("AWS_ENDPOINT_URL_DYNAMODB", "http://dynamodb:4566")

    with patch("aws_clients.boto3.client") as mock_client:
        aws_clients.get_aws_client("dynamodb")

    _, kwargs = mock_client.call_args
    assert kwargs["endpoint_url"] == "http://dynamodb:4566"


def test_get_aws_resource_uses_global_endpoint_when_service_specific_missing(monkeypatch):
    monkeypatch.delenv("AWS_ENDPOINT_URL_S3", raising=False)
    monkeypatch.setenv("AWS_ENDPOINT_URL", "http://global:4566")

    with patch("aws_clients.boto3.resource") as mock_resource:
        aws_clients.get_aws_resource("s3")

    _, kwargs = mock_resource.call_args
    assert kwargs["endpoint_url"] == "http://global:4566"


def test_get_aws_client_does_not_set_endpoint_when_not_configured(monkeypatch):
    monkeypatch.delenv("AWS_ENDPOINT_URL", raising=False)
    monkeypatch.delenv("AWS_ENDPOINT_URL_LAMBDA", raising=False)

    with patch("aws_clients.boto3.client") as mock_client:
        aws_clients.get_aws_client("lambda")

    _, kwargs = mock_client.call_args
    assert "endpoint_url" not in kwargs


def test_get_aws_client_respects_explicit_endpoint_arg(monkeypatch):
    monkeypatch.setenv("AWS_ENDPOINT_URL_S3", "http://s3-env:4566")

    with patch("aws_clients.boto3.client") as mock_client:
        aws_clients.get_aws_client("s3", endpoint_url="http://custom:9000")

    _, kwargs = mock_client.call_args
    assert kwargs["endpoint_url"] == "http://custom:9000"
