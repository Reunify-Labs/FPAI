from pathlib import Path


def test_admin_function_policy_is_read_only_for_dynamodb():
    template_path = Path(__file__).resolve().parents[1] / "template.yaml"
    text = template_path.read_text(encoding="utf-8")

    start = text.find("  AdminFunction:")
    end = text.find("  AdminLogGroup:", start)
    assert start >= 0 and end > start, "AdminFunction block missing from template"

    block = text[start:end]

    # Read actions expected.
    assert "dynamodb:GetItem" in block
    assert "dynamodb:Query" in block
    assert "dynamodb:Scan" in block

    # Write actions must not exist in admin function IAM policy.
    forbidden = [
        "dynamodb:PutItem",
        "dynamodb:UpdateItem",
        "dynamodb:DeleteItem",
        "dynamodb:BatchWriteItem",
        "dynamodb:TransactWriteItems",
    ]
    for action in forbidden:
        assert action not in block, f"Forbidden action present in admin IAM policy: {action}"
