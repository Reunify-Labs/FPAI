"""
Data models for the FPAI backend API.

This module defines the Block class and session management for chat functionality.
"""

import uuid
from dataclasses import dataclass, field, asdict
from typing import Optional, List, Dict, Any
from datetime import datetime


@dataclass
class Block:
    """
    A block represents a chat response unit.
    
    Each block contains:
    - id: Unique identifier for this block
    - content: The main text content of the response
    - block_type: Type of block (e.g., "text", "image", "tool_result")
    - subblocks: Nested blocks for continued conversations
    - metadata: Additional data (tool calls, images, etc.)
    - created_at: Timestamp of creation
    """
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    content: str = ""
    block_type: str = "text"
    subblocks: List["Block"] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    
    def add_subblock(self, block: "Block") -> "Block":
        """Add a subblock and return it."""
        self.subblocks.append(block)
        return block
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary for JSON serialization."""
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
        """Create a Block from a dictionary."""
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
    """
    A session represents a conversation with context.
    
    Each session contains:
    - id: Unique session identifier
    - messages: List of conversation messages (for LLM context)
    - blocks: List of response blocks (root level)
    - created_at: Timestamp of creation
    - updated_at: Timestamp of last update
    """
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    messages: List[Dict[str, Any]] = field(default_factory=list)
    blocks: List[Block] = field(default_factory=list)
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    
    def add_user_message(self, content: str) -> None:
        """Add a user message to the conversation."""
        self.messages.append({"role": "user", "content": content})
        self.updated_at = datetime.utcnow().isoformat()
    
    def add_assistant_message(self, content: str, tool_calls: Optional[List] = None) -> None:
        """Add an assistant message to the conversation."""
        msg = {"role": "assistant", "content": content}
        if tool_calls:
            msg["tool_calls"] = tool_calls
        self.messages.append(msg)
        self.updated_at = datetime.utcnow().isoformat()
    
    def add_tool_result(self, tool_call_id: str, content: str) -> None:
        """Add a tool result to the conversation."""
        self.messages.append({
            "role": "tool",
            "tool_call_id": tool_call_id,
            "content": content,
        })
        self.updated_at = datetime.utcnow().isoformat()
    
    def add_block(self, block: Block) -> Block:
        """Add a root-level block and return it."""
        self.blocks.append(block)
        self.updated_at = datetime.utcnow().isoformat()
        return block
    
    def get_context_messages(self) -> List[Dict[str, Any]]:
        """Get all messages for LLM context."""
        return self.messages.copy()
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary for JSON serialization."""
        return {
            "id": self.id,
            "messages": self.messages,
            "blocks": [b.to_dict() for b in self.blocks],
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Session":
        """Create a Session from a dictionary."""
        blocks = [Block.from_dict(b) for b in data.get("blocks", [])]
        return cls(
            id=data.get("id", str(uuid.uuid4())),
            messages=data.get("messages", []),
            blocks=blocks,
            created_at=data.get("created_at", datetime.utcnow().isoformat()),
            updated_at=data.get("updated_at", datetime.utcnow().isoformat()),
        )


class SessionStore:
    """
    In-memory session store.
    
    Note: For production, this should be replaced with a persistent store
    like DynamoDB, Redis, or a database.
    """
    
    def __init__(self):
        self._sessions: Dict[str, Session] = {}
    
    def create(self, system_message: Optional[str] = None) -> Session:
        """Create a new session."""
        session = Session()
        if system_message:
            session.messages.append({"role": "system", "content": system_message})
        self._sessions[session.id] = session
        return session
    
    def get(self, session_id: str) -> Optional[Session]:
        """Get a session by ID."""
        return self._sessions.get(session_id)
    
    def save(self, session: Session) -> None:
        """Save/update a session."""
        self._sessions[session.id] = session
    
    def delete(self, session_id: str) -> bool:
        """Delete a session. Returns True if deleted, False if not found."""
        if session_id in self._sessions:
            del self._sessions[session_id]
            return True
        return False
    
    def list_all(self) -> List[str]:
        """List all session IDs."""
        return list(self._sessions.keys())


# Global session store instance
session_store = SessionStore()
