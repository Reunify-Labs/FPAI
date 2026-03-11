"""
Data models for the FPAI backend API.

This module defines the Block class and session management for chat functionality.
It supports persistent storage using DynamoDB when the SESSIONS_TABLE environment variable is set.

Sessions are stored as:
- Session metadata in SESSIONS_TABLE (one item per session)
- Append-only session events (messages + blocks) in SESSION_ITEMS_TABLE (many items per session)
"""

import base64
import logging
import uuid
import os
import json
from dataclasses import dataclass, field
from typing import Optional, List, Dict, Any
from datetime import datetime, timezone
from botocore.exceptions import ClientError
from aws_clients import get_aws_resource

logger = logging.getLogger(__name__)


def _default_usage_payload() -> Dict[str, Any]:
    return {
        "requests": [],
        "totals": {
            "generation_requests": 0,
            "llm_calls": 0,
            "input_tokens": 0,
            "cached_input_tokens": 0,
            "output_tokens": 0,
            "reasoning_tokens": 0,
            "total_tokens": 0,
        },
    }


@dataclass
class Block:
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    content: str = ""
    block_type: str = "text"
    subblocks: List["Block"] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    
    def add_subblock(self, block: "Block") -> "Block":
        self.subblocks.append(block)
        return block
    
    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "content": self.content,
            "block_type": self.block_type,
            "subblocks": [sb.to_dict() for sb in self.subblocks],
            "metadata": self.metadata,
            "created_at": self.created_at,
        }
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Block":
        # Handle decimal serialization by converting back to float/int if needed
        # Often DynamoDB integers come back as Decimal
        subblocks = [cls.from_dict(sb) for sb in data.get("subblocks", [])]
        return cls(
            id=data.get("id", str(uuid.uuid4())),
            content=data.get("content", ""),
            block_type=data.get("block_type", "text"),
            subblocks=subblocks,
            metadata=data.get("metadata", {}),
            created_at=data.get("created_at", datetime.utcnow().isoformat()),
        )


@dataclass
class Session:
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    messages: List[Dict[str, Any]] = field(default_factory=list)
    blocks: List[Block] = field(default_factory=list)
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    clarification_attempts: int = 0
    # User profile for personalized tutoring
    user_profile: Dict[str, Any] = field(default_factory=dict)
    # Stored separately in DynamoDB metadata, but surfaced as the first system message on load.
    system_prompt: str = ""
    # Owner user id (Firebase uid). Required for access control in authenticated mode.
    user_id: str = ""
    # Human-readable title derived from the first user question.
    title: str = ""
    # Usage tracking for generation requests.
    usage: Dict[str, Any] = field(default_factory=_default_usage_payload)
    # Soft delete flag
    is_hidden: bool = False
    # OpenAI File Search vector store reference
    openai_vector_store_id: Optional[str] = None
    # Non-block component analyses (panel data)
    analysis_records: List[Dict[str, Any]] = field(default_factory=list)
    # Item-level change records (component edits, analysis writes, etc.)
    item_change_records: List[Dict[str, Any]] = field(default_factory=list)
    
    def add_user_message(self, content: str, attachments: Optional[List[Dict[str, Any]]] = None) -> None:
        msg: Dict[str, Any] = {"role": "user", "content": content}
        if isinstance(attachments, list) and attachments:
            msg["attachments"] = attachments
        self.messages.append(msg)
        self.updated_at = datetime.utcnow().isoformat()
    
    def add_assistant_message(self, content: str, tool_calls: Optional[List] = None) -> None:
        msg = {"role": "assistant", "content": content}
        if tool_calls:
            msg["tool_calls"] = tool_calls
        self.messages.append(msg)
        self.updated_at = datetime.utcnow().isoformat()
    
    def add_tool_result(self, tool_call_id: str, content: str) -> None:
        self.messages.append({
            "role": "tool",
            "tool_call_id": tool_call_id,
            "content": content,
        })
        self.updated_at = datetime.utcnow().isoformat()
    
    def add_block(self, block: Block) -> Block:
        self.blocks.append(block)
        self.updated_at = datetime.utcnow().isoformat()
        return block

    def record_generation_usage(self, request_usage: Dict[str, Any]) -> None:
        """
        Upsert a per-request usage entry and recompute session totals.
        """
        if not isinstance(request_usage, dict):
            return

        request_id = str(request_usage.get("request_id") or "").strip()
        if not request_id:
            return

        payload = self.usage if isinstance(self.usage, dict) else _default_usage_payload()
        requests = payload.get("requests")
        if not isinstance(requests, list):
            requests = []

        replaced = False
        for idx, existing in enumerate(requests):
            if isinstance(existing, dict) and str(existing.get("request_id") or "").strip() == request_id:
                requests[idx] = request_usage
                replaced = True
                break
        if not replaced:
            requests.append(request_usage)

        totals = {
            "generation_requests": 0,
            "llm_calls": 0,
            "input_tokens": 0,
            "cached_input_tokens": 0,
            "output_tokens": 0,
            "reasoning_tokens": 0,
            "total_tokens": 0,
        }

        def _as_int(value: Any) -> int:
            try:
                return int(value)
            except Exception:
                return 0

        for req in requests:
            if not isinstance(req, dict):
                continue
            totals["generation_requests"] += 1

            usage = req.get("usage") if isinstance(req.get("usage"), dict) else {}

            totals["llm_calls"] += _as_int(req.get("llm_calls"))
            totals["input_tokens"] += _as_int(usage.get("input_tokens"))
            totals["cached_input_tokens"] += _as_int(usage.get("cached_input_tokens"))
            totals["output_tokens"] += _as_int(usage.get("output_tokens"))
            totals["reasoning_tokens"] += _as_int(usage.get("reasoning_tokens"))
            totals["total_tokens"] += _as_int(usage.get("total_tokens"))
        payload["requests"] = requests
        payload["totals"] = totals
        self.usage = payload
        self.updated_at = datetime.utcnow().isoformat()
    
    def get_context_messages(self) -> List[Dict[str, Any]]:
        return self.messages.copy()
    
    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "messages": self.messages,
            "blocks": [b.to_dict() for b in self.blocks],
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "user_profile": self.user_profile,
            "title": self.title,
            "usage": self.usage if isinstance(self.usage, dict) else _default_usage_payload(),
            "is_hidden": self.is_hidden,
            "openai_vector_store_id": self.openai_vector_store_id,
            "analysis_records": self.analysis_records if isinstance(self.analysis_records, list) else [],
            "item_change_records": self.item_change_records if isinstance(self.item_change_records, list) else [],
        }
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Session":
        blocks_data = data.get("blocks", [])
        # If stored as JSON string in DynamoDB, parse it
        if isinstance(blocks_data, str):
            try:
                blocks_data = json.loads(blocks_data)
            except Exception:
                blocks_data = []

        blocks = [Block.from_dict(b) for b in blocks_data]
        
        messages = data.get("messages", [])
        if isinstance(messages, str):
            try:
                messages = json.loads(messages)
            except Exception:
                messages = []

        # Handle user_profile which might be stored as JSON string
        user_profile = data.get("user_profile", {})
        if isinstance(user_profile, str):
            try:
                user_profile = json.loads(user_profile)
            except Exception:
                user_profile = {}

        usage = data.get("usage", _default_usage_payload())
        if isinstance(usage, str):
            try:
                usage = json.loads(usage)
            except Exception:
                usage = _default_usage_payload()
        if not isinstance(usage, dict):
            usage = _default_usage_payload()
        analysis_records = data.get("analysis_records", [])
        if isinstance(analysis_records, str):
            try:
                analysis_records = json.loads(analysis_records)
            except Exception:
                analysis_records = []
        if not isinstance(analysis_records, list):
            analysis_records = []
        item_change_records = data.get("item_change_records", [])
        if isinstance(item_change_records, str):
            try:
                item_change_records = json.loads(item_change_records)
            except Exception:
                item_change_records = []
        if not isinstance(item_change_records, list):
            item_change_records = []

        return cls(
            id=data.get("id", str(uuid.uuid4())),
            messages=messages,
            blocks=blocks,
            created_at=data.get("created_at", datetime.utcnow().isoformat()),
            updated_at=data.get("updated_at", datetime.utcnow().isoformat()),
            user_profile=user_profile,
            user_id=data.get("user_id", "") or data.get("owner_user_id", "") or "",
            title=data.get("title", "") or "",
            usage=usage,
            is_hidden=bool(data.get("is_hidden", False)),
            openai_vector_store_id=data.get("openai_vector_store_id"),
            analysis_records=analysis_records,
            item_change_records=item_change_records,
        )


@dataclass
class User:
    """
    Minimal user record for future authentication.

    Note: The table may be empty initially (no registration yet).
    """

    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    email: str = ""
    display_name: str = ""
    profile: Dict[str, Any] = field(default_factory=dict)
    metadata: Dict[str, Any] = field(default_factory=dict)
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "email": self.email,
            "display_name": self.display_name,
            "profile": self.profile,
            "metadata": self.metadata,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "User":
        profile = data.get("profile", {})
        if isinstance(profile, str):
            try:
                profile = json.loads(profile)
            except Exception:
                profile = {}

        metadata = data.get("metadata", {})
        if isinstance(metadata, str):
            try:
                metadata = json.loads(metadata)
            except Exception:
                metadata = {}

        return cls(
            id=data.get("id", str(uuid.uuid4())),
            email=data.get("email", "") or "",
            display_name=data.get("display_name", "") or "",
            profile=profile if isinstance(profile, dict) else {},
            metadata=metadata if isinstance(metadata, dict) else {},
            created_at=data.get("created_at", datetime.utcnow().isoformat()),
            updated_at=data.get("updated_at", datetime.utcnow().isoformat()),
        )


class UserStore:
    """
    User store that abstracts between in-memory and DynamoDB.
    """

    def __init__(self):
        self._local_users: Dict[str, User] = {}
        self.table_name = os.getenv("USERS_TABLE")
        self.dynamodb = None
        self.table = None

        if self.table_name:
            try:
                self.dynamodb = get_aws_resource("dynamodb")
                self.table = self.dynamodb.Table(self.table_name)
            except Exception as e:
                print(f"Error initializing Users DynamoDB: {e}")

    def create(
        self,
        email: str = "",
        display_name: str = "",
        profile: Optional[Dict[str, Any]] = None,
        metadata: Optional[Dict[str, Any]] = None,
        user_id: Optional[str] = None,
    ) -> User:
        user = User(
            id=user_id or str(uuid.uuid4()),
            email=email or "",
            display_name=display_name or "",
            profile=profile or {},
            metadata=metadata or {},
        )
        self.save(user)
        return user

    def get(self, user_id: str) -> Optional[User]:
        if not user_id:
            return None

        if self.table:
            try:
                response = self.table.get_item(Key={"id": user_id})
                item = response.get("Item")
                return User.from_dict(item) if item else None
            except ClientError as e:
                print(f"Users DynamoDB get error: {e}")
                return None
        return self._local_users.get(user_id)

    def get_by_email(self, email: str) -> Optional[User]:
        if not email:
            return None

        email_norm = email.strip().lower()
        if not email_norm:
            return None

        if self.table:
            try:
                from boto3.dynamodb.conditions import Key

                resp = self.table.query(
                    IndexName="email-index",
                    KeyConditionExpression=Key("email").eq(email_norm),
                    Limit=1,
                )
                items = resp.get("Items") or []
                return User.from_dict(items[0]) if items else None
            except Exception as e:
                # If the index isn't present or query fails, avoid scanning in prod by default.
                print(f"Users DynamoDB query by email error: {e}")
                return None

        for u in self._local_users.values():
            if (u.email or "").strip().lower() == email_norm:
                return u
        return None

    def save(self, user: User) -> None:
        user.updated_at = datetime.utcnow().isoformat()

        if self.table:
            try:
                item = user.to_dict()
                db_item = {
                    "id": item["id"],
                    # Store normalized email for stable lookups via GSI.
                    "email": (item.get("email") or "").strip().lower(),
                    "display_name": item.get("display_name") or "",
                    "created_at": item.get("created_at") or datetime.utcnow().isoformat(),
                    "updated_at": item.get("updated_at") or datetime.utcnow().isoformat(),
                    "profile": json.dumps(item.get("profile") or {}),
                    "metadata": json.dumps(item.get("metadata") or {}),
                }
                self.table.put_item(Item=db_item)
            except Exception as e:
                print(f"Users DynamoDB save error: {e}")
        else:
            self._local_users[user.id] = user

    def delete(self, user_id: str) -> bool:
        if not user_id:
            return False

        if self.table:
            try:
                self.table.delete_item(Key={"id": user_id})
                return True
            except ClientError:
                return False

        if user_id in self._local_users:
            del self._local_users[user_id]
            return True
        return False

    def list_all(self) -> List[str]:
        if self.table:
            try:
                response = self.table.scan(ProjectionExpression="id")
                return [item["id"] for item in response.get("Items", [])]
            except Exception:
                return []
        return list(self._local_users.keys())


class SessionStore:
    """
    Session store that abstracts between in-memory and DynamoDB.

    DynamoDB layout:
    - SESSIONS_TABLE: one item per session (metadata only)
    - SESSION_ITEMS_TABLE: append-only events per session, keyed by (session_id, sk)
    """
    
    def __init__(self):
        self._local_sessions: Dict[str, Session] = {}
        self.table_name = os.getenv("SESSIONS_TABLE")
        self.items_table_name = os.getenv("SESSION_ITEMS_TABLE")
        self.dynamodb = None
        self.table = None
        self.items_table = None
        
        if self.table_name:
            try:
                self.dynamodb = get_aws_resource("dynamodb")
                self.table = self.dynamodb.Table(self.table_name)
                if self.items_table_name:
                    self.items_table = self.dynamodb.Table(self.items_table_name)
            except Exception as e:
                print(f"Error initializing DynamoDB: {e}")

    @staticmethod
    def _json_loads_or_default(value: Any, default: Any):
        if value is None:
            return default
        if isinstance(value, (dict, list)):
            return value
        if isinstance(value, str):
            try:
                return json.loads(value)
            except Exception:
                return default
        return default

    @staticmethod
    def _iso_to_epoch_ms(iso_str: str) -> int:
        """
        Parse an ISO timestamp (naive treated as UTC) to epoch milliseconds.
        """
        if not iso_str or not isinstance(iso_str, str):
            return int(datetime.now(tz=timezone.utc).timestamp() * 1000)
        try:
            dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return int(dt.timestamp() * 1000)
        except Exception:
            return int(datetime.now(tz=timezone.utc).timestamp() * 1000)

    @staticmethod
    def _make_event_sk(event_ms: int, job_id: str) -> str:
        # 13-digit ms timestamp keeps lexicographic ordering aligned with time.
        safe_job = job_id or str(uuid.uuid4())
        return f"EVT#{event_ms:013d}#{safe_job}"
    
    def create(
        self,
        system_message: Optional[str] = None,
        user_profile: Optional[Dict[str, Any]] = None,
        owner_user_id: Optional[str] = None,
        title: Optional[str] = None,
    ) -> Session:
        session = Session(
            user_profile=user_profile or {},
            system_prompt=system_message or "",
            user_id=(owner_user_id or "").strip(),
            title=(title or "").strip(),
        )
        # Keep system prompt as the first message for compatibility with existing agent logic.
        if system_message:
            session.messages.append({"role": "system", "content": system_message})

        # Persist metadata only (messages/blocks are stored as events).
        self.save(session)
        return session
    
    def get(self, session_id: str) -> Optional[Session]:
        if self.table:
            try:
                response = self.table.get_item(Key={"id": session_id}, ConsistentRead=True)
                item = response.get("Item")
                if not item:
                    return None

                # Metadata
                user_profile = self._json_loads_or_default(item.get("user_profile"), {})
                system_prompt = item.get("system_prompt") or ""
                usage_payload = self._json_loads_or_default(item.get("usage"), _default_usage_payload())
                if not isinstance(usage_payload, dict):
                    usage_payload = _default_usage_payload()
                analysis_records_payload = self._json_loads_or_default(item.get("analysis_records"), [])
                if not isinstance(analysis_records_payload, list):
                    analysis_records_payload = []
                item_change_records_payload = self._json_loads_or_default(item.get("item_change_records"), [])
                if not isinstance(item_change_records_payload, list):
                    item_change_records_payload = []
                session = Session(
                    id=item.get("id", session_id),
                    messages=[],
                    blocks=[],
                    created_at=item.get("created_at", datetime.utcnow().isoformat()),
                    updated_at=item.get("updated_at", datetime.utcnow().isoformat()),
                    user_profile=user_profile if isinstance(user_profile, dict) else {},
                    system_prompt=system_prompt,
                    user_id=item.get("owner_user_id", "") or "",
                    title=item.get("title", "") or "",
                    usage=usage_payload,
                    is_hidden=item.get("is_hidden", False),
                    openai_vector_store_id=(item.get("openai_vector_store_id") or None),
                    analysis_records=analysis_records_payload,
                    item_change_records=item_change_records_payload,
                )

                # Re-hydrate system prompt as first system message (if present).
                if system_prompt:
                    session.messages.append({"role": "system", "content": system_prompt})

                if not self.items_table:
                    return session

                # Fetch all events (paginated).
                events: List[Dict[str, Any]] = []
                start_key = None
                while True:
                    from boto3.dynamodb.conditions import Key

                    query_kwargs = {
                        "KeyConditionExpression": Key("session_id").eq(session_id),
                        "ScanIndexForward": True,
                        "ConsistentRead": True,
                    }
                    if start_key:
                        query_kwargs["ExclusiveStartKey"] = start_key

                    resp = self.items_table.query(**query_kwargs)
                    events.extend(resp.get("Items") or [])
                    start_key = resp.get("LastEvaluatedKey")
                    if not start_key:
                        break

                # Build messages + blocks from events.
                blocks_map: Dict[str, Block] = {}
                parent_by_id: Dict[str, Optional[str]] = {}
                block_order: List[str] = []

                for ev in events:
                    sk = ev.get("sk") or ""
                    if not isinstance(sk, str) or not sk.startswith("EVT#"):
                        continue

                    msgs = self._json_loads_or_default(ev.get("messages_json"), [])
                    if isinstance(msgs, list):
                        session.messages.extend([m for m in msgs if isinstance(m, dict)])

                    block_data = self._json_loads_or_default(ev.get("block_json"), None)
                    if isinstance(block_data, dict):
                        b = Block.from_dict(block_data)
                        blocks_map[b.id] = b
                        parent = ev.get("parent_block_id") or None
                        parent_by_id[b.id] = parent if isinstance(parent, str) and parent.strip() else None
                        if b.id in block_order:
                            block_order.remove(b.id)
                        block_order.append(b.id)

                roots: List[Block] = []
                for bid in block_order:
                    parent_id = parent_by_id.get(bid)
                    if parent_id and parent_id in blocks_map:
                        blocks_map[parent_id].add_subblock(blocks_map[bid])
                    else:
                        roots.append(blocks_map[bid])

                session.blocks = roots
                return session
            except ClientError as e:
                print(f"DynamoDB get error: {e}")
                return None
        else:
            return self._local_sessions.get(session_id)
    
    def save(self, session: Session) -> None:
        if self.table:
            try:
                # Persist metadata only. Messages + blocks are stored as append-only events.
                db_item = {
                    "id": session.id,
                    "created_at": session.created_at,
                    "updated_at": session.updated_at,
                    "system_prompt": session.system_prompt or (
                        session.messages[0].get("content") if session.messages and session.messages[0].get("role") == "system" else ""
                    ),
                    "user_profile": json.dumps(session.user_profile or {}),
                    "owner_user_id": (session.user_id or "").strip(),
                    "title": (session.title or "").strip(),
                    "usage": json.dumps(session.usage if isinstance(session.usage, dict) else _default_usage_payload()),
                    "is_hidden": session.is_hidden,
                    "openai_vector_store_id": session.openai_vector_store_id or "",
                    "analysis_records": json.dumps(session.analysis_records if isinstance(session.analysis_records, list) else []),
                    "item_change_records": json.dumps(
                        session.item_change_records if isinstance(session.item_change_records, list) else []
                    ),
                }

                self.table.put_item(Item=db_item)
            except Exception as e:
                print(f"DynamoDB save error: {e}")
        else:
            self._local_sessions[session.id] = session

    def append_event(
        self,
        session_id: str,
        *,
        job_id: str,
        event_created_at: Optional[str],
        messages: List[Dict[str, Any]],
        block: Optional[Block],
        parent_block_id: Optional[str] = None,
        action: Optional[str] = None,
        model: Optional[str] = None,
    ) -> str:
        """
        Append a single immutable session event. This is the primary write path for session content.

        Returns the computed event sort key (sk).
        """
        if not session_id:
            raise ValueError("session_id required")
        if not job_id:
            raise ValueError("job_id required")

        event_ms = self._iso_to_epoch_ms(event_created_at or "")
        sk = self._make_event_sk(event_ms, job_id)

        # Local mode: events are implicit in the in-memory Session object, so no-op.
        # If DynamoDB is configured but SESSION_ITEMS_TABLE is missing, fail loudly.
        if self.table and not self.items_table:
            raise RuntimeError("SESSION_ITEMS_TABLE is required when using DynamoDB session storage")
        if not self.items_table:
            return sk

        block_dict = block.to_dict() if block else None
        item = {
            "session_id": session_id,
            "sk": sk,
            "kind": "event",
            "job_id": job_id,
            "created_at": event_created_at or datetime.utcnow().isoformat(),
            "messages_json": json.dumps(messages or []),
            "block_id": block.id if block else "",
            "parent_block_id": parent_block_id or "",
            "block_json": json.dumps(block_dict) if isinstance(block_dict, dict) else "",
        }
        if action:
            item["action"] = action
        if model:
            item["model"] = model

        try:
            # Idempotent by (session_id, sk): retries will hit ConditionalCheckFailedException.
            self.items_table.put_item(
                Item=item,
                ConditionExpression="attribute_not_exists(sk)",
            )
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                # Already written; treat as success.
                return sk
            raise

        return sk
    
    def delete(self, session_id: str) -> bool:
        """
        Soft delete: mark as hidden instead of actual deletion.
        Data is preserved but hidden from user-facing queries.
        """
        if self.table:
            try:
                self.table.update_item(
                    Key={"id": session_id},
                    UpdateExpression="SET is_hidden = :h, updated_at = :u",
                    ExpressionAttributeValues={
                        ":h": True,
                        ":u": datetime.utcnow().isoformat(),
                    },
                    ConditionExpression="attribute_exists(id)",
                )
                return True
            except ClientError as e:
                if e.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                    return False  # session_id does not exist
                return False
        else:
            session = self._local_sessions.get(session_id)
            if not session:
                return False
            session.is_hidden = True
            session.updated_at = datetime.utcnow().isoformat()
            return True
    
    def list_all(self) -> List[str]:
        if self.table:
            # Scanning is expensive, avoid if possible.
            # Only implementing for compatibility/debug.
            try:
                response = self.table.scan(ProjectionExpression="id")
                return [item["id"] for item in response.get("Items", [])]
            except Exception:
                return []
        else:
            return list(self._local_sessions.keys())

    def list_by_user(
        self,
        user_id: str,
        limit: int = 20,
        cursor: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Return paginated session metadata for a user.

        Uses the ``owner_user_id-updated_at-index`` GSI so this is an
        O(user_sessions) query, not a full table scan.

        Args:
            user_id: Firebase UID of the session owner. Must be non-empty.
            limit:   Maximum sessions per page (default 20).
            cursor:  Opaque pagination cursor — base64-encoded JSON of the
                     DynamoDB ``LastEvaluatedKey`` from the previous call.

        Returns:
            ``{"sessions": [...], "next_cursor": "<str>" | None}``

        Raises:
            ValueError: If *user_id* is empty.
            ClientError: On DynamoDB errors (logged with full traceback).
            Exception: On unexpected errors (logged with full traceback).
        """
        if not user_id or not user_id.strip():
            raise ValueError("user_id must be non-empty")

        # ── Local (non-DynamoDB) mode — simple offset-based pagination ──
        if not self.table:
            all_sessions = [
                {
                    "id": s.id,
                    "created_at": s.created_at,
                    "updated_at": s.updated_at,
                    "title": s.title,
                    "owner_user_id": s.user_id,
                }
                for s in self._local_sessions.values()
                if s.user_id == user_id and not s.is_hidden
            ]
            all_sessions.sort(key=lambda x: x.get("updated_at") or "", reverse=True)

            offset = 0
            if cursor:
                try:
                    offset = int(json.loads(base64.b64decode(cursor).decode()))
                except Exception:
                    offset = 0

            page = all_sessions[offset: offset + limit]
            next_offset = offset + limit
            next_cursor: Optional[str] = (
                base64.b64encode(json.dumps(next_offset).encode()).decode()
                if next_offset < len(all_sessions)
                else None
            )
            return {"sessions": page, "next_cursor": next_cursor}

        # ── DynamoDB path — GSI query ──
        from boto3.dynamodb.conditions import Key

        exclusive_start_key: Optional[Dict[str, Any]] = None
        if cursor:
            try:
                exclusive_start_key = json.loads(base64.b64decode(cursor).decode())
            except Exception:
                logger.warning(
                    "list_by_user: invalid cursor ignored. user_id=%s", user_id
                )

        _MAX_ITERATIONS = 5  # safety cap
        index_candidates = (
            ("owner_user_id-updated_at-index-v2", True),
            ("owner_user_id-updated_at-index", False),
        )
        last_not_found_error: Optional[ClientError] = None

        for index_name, supports_hidden_filter in index_candidates:
            try:
                collected: List[Dict[str, Any]] = []
                next_key = exclusive_start_key

                for _ in range(_MAX_ITERATIONS):
                    kwargs: Dict[str, Any] = {
                        "IndexName": index_name,
                        "KeyConditionExpression": Key("owner_user_id").eq(user_id),
                        "ScanIndexForward": False,
                        "Limit": limit if supports_hidden_filter else max(limit * 2, limit),
                        "ProjectionExpression": "#sid, title, created_at, updated_at, owner_user_id",
                        "ExpressionAttributeNames": {"#sid": "id"},
                    }
                    if supports_hidden_filter:
                        kwargs["FilterExpression"] = "attribute_not_exists(is_hidden) OR is_hidden = :false"
                        kwargs["ExpressionAttributeValues"] = {":false": False}
                    if next_key:
                        kwargs["ExclusiveStartKey"] = next_key

                    resp = self.table.query(**kwargs)
                    items = resp.get("Items") or []
                    next_key = resp.get("LastEvaluatedKey")

                    # Legacy index does not project `is_hidden`; hydrate to preserve hidden-session filtering.
                    if not supports_hidden_filter and items:
                        hydrated: List[Dict[str, Any]] = []
                        for item in items:
                            sid = item.get("id")
                            if not sid:
                                continue
                            session_resp = self.table.get_item(
                                Key={"id": sid},
                                ProjectionExpression="#sid, title, created_at, updated_at, owner_user_id, is_hidden",
                                ExpressionAttributeNames={"#sid": "id"},
                            )
                            session_item = session_resp.get("Item") or {}
                            if session_item.get("is_hidden"):
                                continue
                            hydrated.append(
                                {
                                    "id": session_item.get("id"),
                                    "title": session_item.get("title"),
                                    "created_at": session_item.get("created_at"),
                                    "updated_at": session_item.get("updated_at"),
                                    "owner_user_id": session_item.get("owner_user_id"),
                                }
                            )
                            if len(collected) + len(hydrated) >= limit:
                                break
                        items = hydrated

                    collected.extend(items)

                    if len(collected) >= limit or not next_key:
                        break

                page = collected[:limit]
                next_cursor = (
                    base64.b64encode(json.dumps(next_key).encode()).decode()
                    if next_key and len(collected) >= limit
                    else None
                )
                return {"sessions": page, "next_cursor": next_cursor}

            except ClientError as e:
                error = e.response.get("Error", {})
                code = error.get("Code", "")
                message = (error.get("Message") or "").lower()
                missing_index = "does not have the specified index" in message
                if code == "ResourceNotFoundException" or (
                    code == "ValidationException" and missing_index
                ):
                    last_not_found_error = e
                    continue
                logger.error(
                    "list_by_user: DynamoDB ClientError for user_id=%s: %s",
                    user_id,
                    e,
                    exc_info=True,
                )
                raise

        if last_not_found_error:
            logger.error(
                "list_by_user: no supported owner_user_id index found. user_id=%s",
                user_id,
            )
            raise last_not_found_error


# Global session store instance
session_store = SessionStore()

# Global user store instance
user_store = UserStore()
