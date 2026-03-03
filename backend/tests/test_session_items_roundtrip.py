import json
from contextlib import contextmanager
from unittest.mock import patch

from botocore.exceptions import ClientError


class FakeDynamoTable:
    """
    Minimal DynamoDB Table test double supporting the subset of operations used by the backend.
    """

    def __init__(self, key_fields):
        self.key_fields = tuple(key_fields)
        self._items = {}  # key tuple -> item dict

    def _key_tuple(self, d):
        return tuple(d[k] for k in self.key_fields)

    def put_item(self, Item, ConditionExpression=None, **_kwargs):
        key = self._key_tuple(Item)
        if ConditionExpression and "attribute_not_exists" in str(ConditionExpression):
            if key in self._items:
                raise ClientError(
                    {
                        "Error": {
                            "Code": "ConditionalCheckFailedException",
                            "Message": "Conditional check failed",
                        }
                    },
                    "PutItem",
                )
        self._items[key] = dict(Item)
        return {}

    def get_item(self, Key, **_kwargs):
        item = self._items.get(self._key_tuple(Key))
        return {"Item": dict(item)} if item else {}

    def delete_item(self, Key, **_kwargs):
        self._items.pop(self._key_tuple(Key), None)
        return {}

    def update_item(
        self,
        Key,
        UpdateExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
        **_kwargs,
    ):
        item = self._items.get(self._key_tuple(Key)) or dict(Key)
        if UpdateExpression and UpdateExpression.startswith("SET "):
            assigns = [a.strip() for a in UpdateExpression[len("SET ") :].split(",") if a.strip()]
            for assign in assigns:
                lhs, rhs = [x.strip() for x in assign.split("=", 1)]
                attr_name = ExpressionAttributeNames.get(lhs, lhs) if ExpressionAttributeNames else lhs
                attr_value = ExpressionAttributeValues.get(rhs, rhs) if ExpressionAttributeValues else rhs
                item[attr_name] = attr_value

        self._items[self._key_tuple(Key)] = item
        return {}

    def scan(self, ProjectionExpression=None, **_kwargs):
        items = [dict(i) for i in self._items.values()]
        if ProjectionExpression:
            fields = [f.strip() for f in ProjectionExpression.split(",") if f.strip()]
            items = [{k: it.get(k) for k in fields if k in it} for it in items]
        return {"Items": items}

    def query(
        self,
        KeyConditionExpression=None,
        ScanIndexForward=True,
        ProjectionExpression=None,
        ExclusiveStartKey=None,
        Limit=None,
        **_kwargs,
    ):
        # SessionItemsTable queries are always: Key("session_id").eq(session_id)
        session_id = None
        expr = KeyConditionExpression
        if expr is not None and hasattr(expr, "_values"):
            # boto3.dynamodb.conditions.Equals stores (Key("session_id"), value)
            session_id = expr._values[1]

        items = []
        for key, item in self._items.items():
            if len(self.key_fields) == 2 and self.key_fields[0] == "session_id":
                if session_id is None or key[0] == session_id:
                    items.append((key, item))

        # Sort by SK
        items.sort(key=lambda kv: kv[0][1], reverse=not bool(ScanIndexForward))

        # Apply ExclusiveStartKey
        if ExclusiveStartKey:
            start = self._key_tuple(ExclusiveStartKey)
            for idx, (k, _it) in enumerate(items):
                if k == start:
                    items = items[idx + 1 :]
                    break

        last_evaluated = None
        if Limit is not None and len(items) > Limit:
            page = items[:Limit]
            last = page[-1][0]
            last_evaluated = {self.key_fields[0]: last[0], self.key_fields[1]: last[1]}
            items = page

        out = [dict(it) for _k, it in items]
        if ProjectionExpression:
            fields = [f.strip() for f in ProjectionExpression.split(",") if f.strip()]
            out = [{k: it.get(k) for k in fields if k in it} for it in out]

        resp = {"Items": out}
        if last_evaluated:
            resp["LastEvaluatedKey"] = last_evaluated
        return resp

    @contextmanager
    def batch_writer(self):
        class _Batch:
            def __init__(self, table):
                self._table = table

            def delete_item(self, Key):
                self._table.delete_item(Key)

        yield _Batch(self)


def test_dynamodb_event_storage_roundtrip_matches_session_shape():
    """
    End-to-end sanity check:
    - worker writes one event per job (messages_json + block_json)
    - GET /session rehydrates nested blocks + messages in the same shape the frontend consumes
    """
    from models import Block, SessionStore
    from lambda_handler import handler, process_async_job

    sessions_table = FakeDynamoTable(("id",))
    items_table = FakeDynamoTable(("session_id", "sk"))
    jobs_table = FakeDynamoTable(("id",))

    store = SessionStore()
    store.table = sessions_table
    store.items_table = items_table

    # owner_user_id must match the auth-bypass user injected by conftest so that
    # _enforce_session_owner passes when GET /session is called via handler().
    session = store.create(system_message="SYS", user_profile={"learning_style": "Mixed"}, owner_user_id="auth-bypass-user")

    jobs_table.put_item(
        Item={
            "id": "job-1",
            "session_id": session.id,
            "status": "PENDING",
            "created_at": "2026-02-09T12:00:00Z",
        }
    )
    jobs_table.put_item(
        Item={
            "id": "job-2",
            "session_id": session.id,
            "status": "PENDING",
            "created_at": "2026-02-09T12:00:10Z",
        }
    )

    def fake_agent(*, session, user_message, model=None, persist_block=True, block_id=None, **_kwargs):
        # Mimic the real agent's side effects on session.messages.
        session.add_user_message(user_message)
        session.add_assistant_message(f"Assistant: {user_message}")

        b = Block(
            id=block_id,
            content=f"Assistant: {user_message}",
            block_type="text",
            metadata={"user_message": user_message, "model": model},
        )
        if persist_block:
            session.add_block(b)
        return b

    with patch("lambda_handler.session_store", store), patch(
        "lambda_handler.get_jobs_table", return_value=jobs_table
    ), patch("lambda_handler.run_agent_with_session", side_effect=fake_agent):
        process_async_job(
            {
                "job_id": "job-1",
                "session_id": session.id,
                "user_message": "Hello",
                "model": "test-model",
                "action": "chat",
            }
        )
        process_async_job(
            {
                "job_id": "job-2",
                "session_id": session.id,
                "user_message": "What about X?",
                "model": "test-model",
                "action": "continue",
                "parent_block_id": "job-1",
            }
        )

        job_resp = handler(
            {
                "httpMethod": "GET",
                "path": "/jobs/job-2",
                "resource": "/jobs/{job_id}",
                "pathParameters": {"job_id": "job-2"},
            },
            None,
        )
        assert job_resp["statusCode"] == 200
        job_body = json.loads(job_resp["body"])
        assert job_body.get("status") == "COMPLETED"
        assert isinstance(job_body.get("result"), dict)
        assert job_body["result"].get("block", {}).get("id") == "job-2"
        assert job_body["result"].get("parent_block_id") == "job-1"

        resp = handler(
            {
                "httpMethod": "GET",
                "path": "/session",
                "queryStringParameters": {"id": session.id},
            },
            None,
        )

    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert body.get("success") is True

    sess = body.get("session") or {}
    assert sess.get("id") == session.id
    assert isinstance(sess.get("messages"), list)
    assert all(
        isinstance(msg, dict) and str(msg.get("role") or "").lower() in {"user", "assistant"}
        for msg in sess.get("messages", [])
    )
    assert isinstance(sess.get("blocks"), list)
    assert isinstance(sess.get("user_profile"), dict)

    # Frontend requires block nodes with id/content/metadata/subblocks.
    root = sess["blocks"][0]
    assert root["id"] == "job-1"
    assert isinstance(root.get("subblocks"), list)
    assert root.get("metadata", {}).get("user_message") == "Hello"

    child = root["subblocks"][0]
    assert child["id"] == "job-2"
    assert child.get("metadata", {}).get("parent_block_id") == "job-1"
