"""
Data models for the FPAI backend API.

This module defines the Block class and session management for chat functionality.
It now supports persistent storage using DynamoDB when the SESSIONS_TABLE environment variable is set.
"""

import uuid
import os
import json
import boto3
from dataclasses import dataclass, field
from typing import Optional, List, Dict, Any
from datetime import datetime
from botocore.exceptions import ClientError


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
    # User profile for personalized tutoring
    user_profile: Dict[str, Any] = field(default_factory=dict)
    
    def add_user_message(self, content: str) -> None:
        self.messages.append({"role": "user", "content": content})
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
        }
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Session":
        blocks_data = data.get("blocks", [])
        # If stored as JSON string in DynamoDB, parse it
        if isinstance(blocks_data, str):
            try:
                blocks_data = json.loads(blocks_data)
            except:
                blocks_data = []

        blocks = [Block.from_dict(b) for b in blocks_data]
        
        messages = data.get("messages", [])
        if isinstance(messages, str):
            try:
                messages = json.loads(messages)
            except:
                messages = []

        # Handle user_profile which might be stored as JSON string
        user_profile = data.get("user_profile", {})
        if isinstance(user_profile, str):
            try:
                user_profile = json.loads(user_profile)
            except Exception:
                user_profile = {}

        return cls(
            id=data.get("id", str(uuid.uuid4())),
            messages=messages,
            blocks=blocks,
            created_at=data.get("created_at", datetime.utcnow().isoformat()),
            updated_at=data.get("updated_at", datetime.utcnow().isoformat()),
            user_profile=user_profile,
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
                self.dynamodb = boto3.resource("dynamodb")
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
    """
    
    def __init__(self):
        self._local_sessions: Dict[str, Session] = {}
        self.table_name = os.getenv("SESSIONS_TABLE")
        self.dynamodb = None
        self.table = None
        
        if self.table_name:
            try:
                self.dynamodb = boto3.resource("dynamodb")
                self.table = self.dynamodb.Table(self.table_name)
            except Exception as e:
                print(f"Error initializing DynamoDB: {e}")
    
    def create(
        self,
        system_message: Optional[str] = None,
        user_profile: Optional[Dict[str, Any]] = None,
    ) -> Session:
        session = Session(user_profile=user_profile or {})
        if system_message:
            session.messages.append({"role": "system", "content": system_message})
        
        self.save(session)
        return session
    
    def get(self, session_id: str) -> Optional[Session]:
        if self.table:
            try:
                response = self.table.get_item(Key={"id": session_id})
                item = response.get("Item")
                if item:
                    # DynamoDB Decimals need to be handled if we use them, but we serialize complex objects to JSON strings or rely on basic types
                    # For simplicity, we'll assume standard JSON-dumpable types
                    return Session.from_dict(item)
                return None
            except ClientError as e:
                print(f"DynamoDB get error: {e}")
                return None
        else:
            return self._local_sessions.get(session_id)
    
    def save(self, session: Session) -> None:
        if self.table:
            try:
                # Convert complex nested objects (blocks, messages) to JSON strings for simpler DynamoDB storage
                # Alternatively, we can use a recursive function to convert everything to DynamoDB-compatible Map/List
                # But JSON string for 'messages' and 'blocks' is often safer to avoid deep nesting limits
                
                # However, let's try to store as native maps/lists first. Boto3 handles this well mostly.
                # If nested too deep, we might fallback to JSON strings.
                # Let's use to_dict().
                item = session.to_dict()
                
                # Convert floats to Decimal? Boto3 does not do this automatically for floats in dicts unless we use a serializer.
                # But we mostly have strings and lists.
                
                # IMPORTANT: Boto3 DynamoDB expects Decimals for numbers.
                # For safety against float errors, let's just dump complex fields to JSON strings?
                # No, better: standard implementation usually just passes the dict.
                # Issue: Boto3 doesn't like float type for numbers.
                # To be safe and quick, we will serialize 'blocks' and 'messages' as JSON strings.
                
                # item["messages"] = json.dumps(item["messages"])
                # item["blocks"] = json.dumps(item["blocks"])
                # Actually, let's rely on native types but handle floats if any.
                # We don't really have floats in our model yet (maybe in metadata?).
                
                # For robustness, we'll scan and convert float to Decimal if needed, OR just use json serialization for the whole blob? No, that defeats the purpose of columns.
                
                # Let's simplify:
                # Store core fields as attributes.
                # Store 'messages' and 'blocks' as JSON strings to avoid schema issues and float issues.
                db_item = {
                    "id": session.id,
                    "created_at": session.created_at,
                    "updated_at": session.updated_at,
                    "messages": json.dumps(item["messages"]),
                    "blocks": json.dumps(item["blocks"]),
                    "user_profile": json.dumps(item["user_profile"]),
                }
                
                self.table.put_item(Item=db_item)
            except Exception as e:
                print(f"DynamoDB save error: {e}")
        else:
            self._local_sessions[session.id] = session
    
    def delete(self, session_id: str) -> bool:
        if self.table:
            try:
                self.table.delete_item(Key={"id": session_id})
                return True
            except ClientError:
                return False
        else:
            if session_id in self._local_sessions:
                del self._local_sessions[session_id]
                return True
            return False
    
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


# Global session store instance
session_store = SessionStore()

# Global user store instance
user_store = UserStore()
