"""
AWS Lambda handler for the FPAI backend API.

This module provides HTTP endpoints for the agent functionality,
deployed as an AWS Lambda function with API Gateway.

Endpoints:
- POST /chat - Start a new chat session (expects: {"question": "..."})
- POST /continue - Continue an existing session (expects: {"session_id": "...", "question": "..."})
- PUT /session?id=... - Update session metadata (currently title)
- DELETE /session?id=... - Delete a session and its events
- GET /memory - Read persisted user memory/profile
- DELETE /memory - Clear persisted user memory/profile
- GET /health - Health check
- GET /tools - List available tools
- GET/POST /images - Search for images
"""

import base64
import hashlib
import json
import logging
import os
import re
import traceback
from dataclasses import dataclass, field
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

import time
import uuid
import boto3
from datetime import datetime
from botocore.exceptions import ClientError
try:
    from boto3.dynamodb.conditions import Key
except Exception:  # pragma: no cover - import fallback for mocked boto3 in CI route checks
    Key = None

from agent import run_agent_with_session, execute_tool, TOOLS
from llm_client import LLMError
from models import session_store, user_store
from tutor_prompts import (
    get_system_prompt_from_profile,
    get_topic_calibration_prompt,
    validate_profile,
)

# Internal globals for lazy initialization
_lambda_client = None
_jobs_table = None
_job_events_table = None
_firebase_app = None
_invites_table = None
_waitlist_table = None
_session_shares_table = None

logger = logging.getLogger(__name__)
if not logger.handlers:
    # Set up basic stream handler for standalone testing
    import sys

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(levelname)s: %(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.INFO)


def _emit_trace_event(trace_event: str, **fields) -> None:
    """Emit structured trace events for admin monitoring/log analytics."""
    try:
        payload = {
            "trace_event": str(trace_event or "").strip() or "unknown",
            "timestamp": _utc_now_iso(),
        }
        for key, value in fields.items():
            if value is None:
                continue
            payload[str(key)] = value
        logger.info(json.dumps(payload, separators=(",", ":")))
    except Exception:
        # Trace logs are best-effort and must never break user flows.
        pass

# Allowed CORS origins (exact match)
ALLOWED_ORIGINS = {
    "http://localhost:3000",
    "http://localhost:5173",
    "https://d1gyb6wodlq2q2.cloudfront.net",
    "https://fpai.io",
}

# Allowed CORS origin suffixes (wildcard subdomain matching)
_ALLOWED_ORIGIN_SUFFIXES = (
    ".reunifylabs.com",
    ".amplifyapp.com",
    ".vercel.app",
)

# Allowed LLM models that users may select
ALLOWED_MODELS = {"gpt-5.2"}

# Maximum length of the question/message field (characters)
_MAX_QUESTION_CHARS = 100000

# Module-level CORS origin for the current request (safe: Lambda = 1 request per instance)
_current_cors_origin = ""
_TEXT_ATTACHMENT_EXTENSIONS = {
    "txt",
    "md",
    "markdown",
    "rst",
    "json",
    "jsonl",
    "yaml",
    "yml",
    "toml",
    "ini",
    "cfg",
    "conf",
    "env",
    "csv",
    "tsv",
    "xml",
    "html",
    "htm",
    "css",
    "scss",
    "sass",
    "less",
    "js",
    "jsx",
    "mjs",
    "cjs",
    "ts",
    "tsx",
    "py",
    "python",
    "c",
    "cc",
    "cpp",
    "cxx",
    "h",
    "hpp",
    "java",
    "kt",
    "kts",
    "go",
    "rs",
    "php",
    "rb",
    "swift",
    "scala",
    "r",
    "sql",
    "sh",
    "bash",
    "zsh",
    "ps1",
    "bat",
    "lua",
    "pl",
    "ipynb",
    "log",
}

_TEXT_ATTACHMENT_MIME_TYPES = {
    "application/json",
    "application/ld+json",
    "application/xml",
    "application/javascript",
    "application/x-javascript",
    "application/sql",
    "application/x-sh",
    "application/x-httpd-php",
    "application/x-yaml",
    "application/yaml",
    "application/toml",
    "application/csv",
}

_IMAGE_ATTACHMENT_EXTENSIONS = {
    "png",
    "jpg",
    "jpeg",
    "webp",
    "gif",
    "bmp",
    "tif",
    "tiff",
    "heic",
    "heif",
}

_MAX_ATTACHMENTS_PER_REQUEST = 8
_MAX_ATTACHMENT_CHARS = 12000
_MAX_TOTAL_ATTACHMENT_CHARS = 50000

def get_lambda_client():
    global _lambda_client
    if _lambda_client is None:
        _lambda_client = boto3.client("lambda")
    return _lambda_client

def get_jobs_table():
    global _jobs_table
    if _jobs_table is None:
        table_name = os.getenv("JOBS_TABLE")
        if table_name:
            try:
                _dynamodb = boto3.resource("dynamodb")
                _jobs_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize DynamoDB table: {e}")
    return _jobs_table


def get_job_events_table():
    global _job_events_table
    if _job_events_table is None:
        table_name = os.getenv("JOB_EVENTS_TABLE")
        if table_name:
            try:
                _dynamodb = boto3.resource("dynamodb")
                _job_events_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize job events table: {e}")
    return _job_events_table

_feedback_table = None
_FALSEY_ENV_VALUES = {"0", "false", "no", "off"}
_DEFAULT_JOB_EVENT_LIMIT = 100
_MAX_JOB_EVENT_LIMIT = 500
_MAX_JOB_EVENT_WAIT_MS = 25000
_DEFAULT_JOB_EVENT_WAIT_MS = 25000
_JOB_EVENT_POLL_SLEEP_SECONDS = 0.25
_SHARE_TOKEN_MIN_BYTES = 32
_SHARE_READ_RATE_LIMIT_WINDOW_SECONDS = 60
_SHARE_READ_RATE_LIMIT_MAX_REQUESTS = 120
_share_read_access_log: Dict[str, List[float]] = {}

def get_feedback_table():
    global _feedback_table
    if _feedback_table is None:
        table_name = os.getenv("FEEDBACK_TABLE")
        if table_name:
            try:
                _dynamodb = boto3.resource("dynamodb")
                _feedback_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize feedback table: {e}")
    return _feedback_table


def _is_job_event_streaming_enabled() -> bool:
    return str(os.getenv("ENABLE_JOB_EVENT_STREAMING", "false")).strip().lower() not in _FALSEY_ENV_VALUES


def get_waitlist_table():
    global _waitlist_table
    if _waitlist_table is None:
        table_name = os.getenv("WAITLIST_TABLE")
        if table_name:
            try:
                _dynamodb = boto3.resource("dynamodb")
                _waitlist_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize waitlist table: {e}")
    return _waitlist_table


def get_invites_table():
    global _invites_table
    if _invites_table is None:
        table_name = os.getenv("INVITES_TABLE")
        if table_name:
            try:
                _dynamodb = boto3.resource("dynamodb")
                _invites_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize invites table: {e}")
    return _invites_table


def get_session_shares_table():
    global _session_shares_table
    if _session_shares_table is None:
        table_name = os.getenv("SESSION_SHARES_TABLE")
        if table_name:
            try:
                _dynamodb = boto3.resource("dynamodb")
                _session_shares_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize session shares table: {e}")
    return _session_shares_table


@dataclass
class AuthenticatedUser:
    user_id: str
    email: str = ""
    claims: Dict[str, Any] = field(default_factory=dict)


def _auth_required() -> bool:
    # Defaults to secure behavior. Tests can disable via AUTH_REQUIRED=false.
    return str(os.getenv("AUTH_REQUIRED", "true")).strip().lower() not in _FALSEY_ENV_VALUES


def _beta_gate_enabled() -> bool:
    # If auth is disabled (local/tests), also disable beta gating.
    if not _auth_required():
        return False
    return str(os.getenv("BETA_GATE_ENABLED", "false")).strip().lower() not in _FALSEY_ENV_VALUES


def _get_header(event: Dict[str, Any], header_name: str) -> str:
    headers = event.get("headers") or {}
    if not isinstance(headers, dict):
        return ""

    target = header_name.lower()
    for key, value in headers.items():
        if isinstance(key, str) and key.lower() == target:
            return str(value or "")
    return ""


def _extract_bearer_token(event: Dict[str, Any]) -> Optional[str]:
    raw = _get_header(event, "Authorization").strip()
    if not raw:
        return None

    parts = raw.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def _get_firebase_auth_module():
    try:
        import firebase_admin
        from firebase_admin import auth as firebase_auth
        from firebase_admin import credentials
    except Exception as e:
        raise RuntimeError(f"Firebase admin SDK unavailable: {e}") from e
    return firebase_admin, firebase_auth, credentials


def _init_firebase_app():
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app

    firebase_admin, _, credentials = _get_firebase_auth_module()

    project_id = str(os.getenv("FIREBASE_PROJECT_ID", "")).strip()
    sa_json = str(os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "")).strip()
    sa_b64 = str(os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON_B64", "")).strip()

    options = {"projectId": project_id} if project_id else None
    cred = None

    try:
        if sa_json:
            cred = credentials.Certificate(json.loads(sa_json))
        elif sa_b64:
            decoded = base64.b64decode(sa_b64).decode("utf-8")
            cred = credentials.Certificate(json.loads(decoded))
    except Exception as e:
        raise RuntimeError(f"Invalid Firebase service account configuration: {e}") from e

    try:
        if cred is not None:
            _firebase_app = firebase_admin.initialize_app(cred, options)
        elif options:
            _firebase_app = firebase_admin.initialize_app(options=options)
        else:
            _firebase_app = firebase_admin.initialize_app()
    except ValueError:
        # Already initialized in warm Lambda runtime.
        _firebase_app = firebase_admin.get_app()

    return _firebase_app


def _verify_firebase_token(id_token: str) -> Dict[str, Any]:
    _, firebase_auth, _ = _get_firebase_auth_module()
    app = _init_firebase_app()
    claims = firebase_auth.verify_id_token(id_token, app=app, check_revoked=False)
    if not isinstance(claims, dict):
        raise ValueError("Invalid token claims")
    return claims


def authenticate_request(event: Dict[str, Any]):
    if not _auth_required():
        return AuthenticatedUser(user_id="auth-bypass-user"), None

    token = _extract_bearer_token(event)
    if not token:
        return None, create_response(401, {"error": "Unauthorized: Missing Bearer token"})

    try:
        claims = _verify_firebase_token(token)
    except Exception as e:
        return None, create_response(401, {"error": f"Unauthorized: {e}"})

    user_id = str(claims.get("uid") or claims.get("sub") or "").strip()
    if not user_id:
        return None, create_response(401, {"error": "Unauthorized: Token missing uid"})

    email = str(claims.get("email") or "").strip()
    return AuthenticatedUser(user_id=user_id, email=email, claims=claims), None


def authenticate_request_optional(event: Dict[str, Any]) -> Optional[AuthenticatedUser]:
    token = _extract_bearer_token(event)
    if not token:
        return None
    try:
        claims = _verify_firebase_token(token)
        user_id = str(claims.get("uid") or claims.get("sub") or "").strip()
        if not user_id:
            return None
        email = str(claims.get("email") or "").strip()
        return AuthenticatedUser(user_id=user_id, email=email, claims=claims)
    except Exception:
        return None


def _get_authenticated_user(event: Dict[str, Any]) -> AuthenticatedUser:
    user = event.get("_auth_user")
    if isinstance(user, AuthenticatedUser):
        return user
    raise RuntimeError("Authenticated user missing from request context")


def _enforce_session_owner(session, user: AuthenticatedUser):
    owner_id = str(getattr(session, "user_id", "") or "").strip()
    if not owner_id:
        return create_response(403, {"success": False, "error": "Session owner missing"})
    if owner_id != user.user_id:
        return create_response(403, {"success": False, "error": "Forbidden: Session does not belong to user"})
    return None


def hash_invite_token(token: str) -> str:
    normalized = str(token or "").strip()
    if not normalized:
        return ""
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _set_beta_custom_claim(user_id: str) -> bool:
    if not isinstance(user_id, str) or not user_id.strip():
        return False
    try:
        _, firebase_auth, _ = _get_firebase_auth_module()
        app = _init_firebase_app()
        current_claims: Dict[str, Any] = {}
        try:
            user_record = firebase_auth.get_user(user_id, app=app)
            if isinstance(getattr(user_record, "custom_claims", None), dict):
                current_claims = dict(user_record.custom_claims)
        except Exception:
            current_claims = {}

        if current_claims.get("beta_access") is True:
            return True

        current_claims["beta_access"] = True
        firebase_auth.set_custom_user_claims(user_id, current_claims, app=app)
        return True
    except Exception as e:
        logger.warning("Failed to set beta_access custom claim for user_id=%s: %s", user_id, e)
        return False


def grant_beta_access(
    user_id: str,
    email: str = "",
    reason: str = "invite_redeem",
    invite_id: str = "",
) -> bool:
    if not isinstance(user_id, str) or not user_id.strip():
        return False
    user_id = user_id.strip()
    if user_id == "auth-bypass-user":
        return True

    now_epoch = int(time.time())
    try:
        existing = user_store.get(user_id)
    except Exception as e:
        logger.warning("Failed to read user while granting beta access user_id=%s: %s", user_id, e)
        existing = None

    if existing:
        metadata = getattr(existing, "metadata", {})
        if not isinstance(metadata, dict):
            metadata = {}
        metadata["beta_access"] = True
        metadata["beta_granted_at_epoch"] = now_epoch
        metadata["beta_grant_reason"] = reason
        metadata["beta_invite_id"] = invite_id or ""
        existing.metadata = metadata
        if email and not getattr(existing, "email", ""):
            existing.email = email
        user_store.save(existing)
    else:
        user_store.create(
            user_id=user_id,
            email=email or "",
            metadata={
                "beta_access": True,
                "beta_granted_at_epoch": now_epoch,
                "beta_grant_reason": reason,
                "beta_invite_id": invite_id or "",
            },
        )

    _set_beta_custom_claim(user_id)
    return True


def user_has_beta_access(user_id: str, claims: Optional[Dict[str, Any]] = None) -> bool:
    if isinstance(claims, dict) and claims.get("beta_access") is True:
        return True

    if not isinstance(user_id, str) or not user_id.strip():
        return False
    if user_id.strip() == "auth-bypass-user":
        return True

    try:
        existing = user_store.get(user_id.strip())
    except Exception:
        existing = None
    if not existing:
        return False

    metadata = getattr(existing, "metadata", {})
    if not isinstance(metadata, dict):
        return False
    return metadata.get("beta_access") is True


def auto_grandfather_if_existing_user(user_id: str, email: str = "") -> bool:
    if not isinstance(user_id, str) or not user_id.strip():
        return False
    if user_id.strip() == "auth-bypass-user":
        return True

    if user_has_beta_access(user_id):
        return True

    try:
        result = session_store.list_by_user(user_id.strip(), limit=1)
    except Exception as e:
        logger.warning("Failed to evaluate grandfather access for user_id=%s: %s", user_id, e)
        return False

    sessions = result.get("sessions") if isinstance(result, dict) else []
    if isinstance(sessions, list) and sessions:
        return grant_beta_access(
            user_id=user_id,
            email=email,
            reason="grandfather_existing_sessions",
            invite_id="",
        )
    return False


def _beta_gate_bypassed(path: str, method: str) -> bool:
    if method == "OPTIONS":
        return True
    return path in {"/", "/health", "/access", "/invites/redeem", "/waitlist"}


def _enforce_beta_access(event: Dict[str, Any]):
    if not _beta_gate_enabled():
        return None

    path = str(event.get("path", "/") or "/")
    method = str(event.get("httpMethod", "GET") or "GET").upper()
    if _beta_gate_bypassed(path, method):
        return None

    auth_user = _get_authenticated_user(event)
    if user_has_beta_access(auth_user.user_id, auth_user.claims):
        return None
    if auto_grandfather_if_existing_user(auth_user.user_id, auth_user.email):
        return None

    return create_response(
        403,
        {
            "success": False,
            "code": "BETA_ACCESS_REQUIRED",
            "error": "Invite redemption required for beta access.",
            "beta_access": False,
            "reason_code": "BETA_ACCESS_REQUIRED",
        },
    )


def _load_saved_user_profile(user_id: str) -> Dict[str, Any]:
    if not isinstance(user_id, str) or not user_id.strip():
        return {}
    if user_id.strip() == "auth-bypass-user":
        return {}
    try:
        user = user_store.get(user_id.strip())
    except Exception:
        return {}
    if not user:
        return {}
    profile = getattr(user, "profile", {})
    return profile if isinstance(profile, dict) else {}


def _persist_user_profile(user_id: str, profile: Dict[str, Any], email: str = "") -> None:
    if not isinstance(user_id, str) or not user_id.strip():
        return
    if user_id.strip() == "auth-bypass-user":
        return
    if not isinstance(profile, dict) or not profile:
        return

    user_id = user_id.strip()
    validated = validate_profile(profile)
    try:
        existing = user_store.get(user_id)
        if existing:
            merged = {**(existing.profile or {}), **validated}
            existing.profile = validate_profile(merged)
            if email and not getattr(existing, "email", ""):
                existing.email = email
            user_store.save(existing)
            return
        user_store.create(
            user_id=user_id,
            email=email or "",
            profile=validated,
        )
    except Exception as e:
        logger.warning("Failed to persist user profile for user_id=%s: %s", user_id, e)


def _clear_saved_user_profile(user_id: str) -> bool:
    if not isinstance(user_id, str) or not user_id.strip():
        return False
    if user_id.strip() == "auth-bypass-user":
        return True

    try:
        existing = user_store.get(user_id.strip())
        if not existing:
            # Nothing persisted yet, treat as already cleared.
            return True
        existing.profile = {}
        user_store.save(existing)
        return True
    except Exception as e:
        logger.warning("Failed to clear user profile for user_id=%s: %s", user_id, e)
        return False


def _is_text_attachment(name, mime):
    normalized_name = str(name or "").strip().lower()
    normalized_mime = str(mime or "").strip().lower()

    if "." in normalized_name:
        extension = normalized_name.rsplit(".", 1)[-1]
        if extension in _TEXT_ATTACHMENT_EXTENSIONS:
            return True

    if normalized_mime.startswith("text/"):
        return True

    return normalized_mime in _TEXT_ATTACHMENT_MIME_TYPES


def _is_image_attachment(name, mime):
    normalized_name = str(name or "").strip().lower()
    normalized_mime = str(mime or "").strip().lower()

    if normalized_mime.startswith("image/"):
        return True

    if "." in normalized_name:
        extension = normalized_name.rsplit(".", 1)[-1]
        return extension in _IMAGE_ATTACHMENT_EXTENSIONS

    return False


def _infer_image_mime_type(name, mime):
    normalized_mime = str(mime or "").strip().lower()
    if normalized_mime.startswith("image/"):
        return normalized_mime

    normalized_name = str(name or "").strip().lower()
    if "." in normalized_name:
        extension = normalized_name.rsplit(".", 1)[-1]
        if extension in _IMAGE_ATTACHMENT_EXTENSIONS:
            if extension == "jpg":
                extension = "jpeg"
            return f"image/{extension}"

    return "image/png"


def _normalize_text_attachments(raw_attachments):
    if not isinstance(raw_attachments, list):
        return []

    normalized = []
    total_chars = 0
    for item in raw_attachments[:_MAX_ATTACHMENTS_PER_REQUEST]:
        if not isinstance(item, dict):
            continue

        name = str(item.get("name") or "").strip()
        mime = str(item.get("type") or "").strip()
        content = item.get("content")

        if not name or not isinstance(content, str):
            continue
        if not _is_text_attachment(name, mime):
            continue

        cleaned = content.strip("\ufeff")
        if not cleaned.strip():
            continue

        remaining = _MAX_TOTAL_ATTACHMENT_CHARS - total_chars
        if remaining <= 0:
            break

        trimmed = cleaned[:min(_MAX_ATTACHMENT_CHARS, remaining)]
        normalized.append({
            "name": name,
            "type": mime or "text/plain",
            "content": trimmed,
        })
        total_chars += len(trimmed)

    return normalized


def _merge_question_with_attachments(question, attachments):
    if not attachments:
        return question

    chunks = []
    for attachment in attachments:
        chunks.append(
            f"[Attachment: {attachment['name']}]\n{attachment['content']}"
        )

    return (
        f"{question}\n\n"
        "The user attached text files. Use them as additional context:\n\n"
        + "\n\n".join(chunks)
    )


def create_response(status_code, body, cors=True):
    """Create an API Gateway response with proper headers."""
    headers = {
        "Content-Type": "application/json",
    }
    if cors:
        headers.update({
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
        })
    return {
        "statusCode": status_code,
        "headers": headers,
        "body": json.dumps(body) if isinstance(body, (dict, list)) else body,
    }


def _utc_now_iso() -> str:
    return datetime.utcnow().isoformat(timespec="milliseconds") + "Z"


class StreamEventWriter:
    def __init__(self, job_id: str, expiration_time: int | None = None):
        self.job_id = str(job_id or "").strip()
        self.expiration_time = int(expiration_time) if expiration_time else int(time.time()) + 3600
        self._table = get_job_events_table()
        self._ordinal = 0

    @property
    def enabled(self) -> bool:
        return bool(self.job_id and self._table and _is_job_event_streaming_enabled())

    def emit(self, event_type: str, delta: str | None = None) -> str | None:
        if not self.enabled:
            return None

        self._ordinal += 1
        event_id = f"EVT#{int(time.time() * 1000):013d}#{self._ordinal:06d}"
        item = {
            "job_id": self.job_id,
            "event_id": event_id,
            "type": str(event_type or "").strip() or "unknown",
            "created_at": _utc_now_iso(),
            "expiration_time": self.expiration_time,
        }
        if isinstance(delta, str) and delta:
            item["delta"] = delta

        try:
            self._table.put_item(Item=item)
            return event_id
        except Exception as e:
            print(f"Failed to persist stream event for job {self.job_id}: {e}")
            return None


def _parse_bounded_int(
    raw_value: Any,
    *,
    default: int,
    minimum: int,
    maximum: int,
) -> int:
    if raw_value is None or str(raw_value).strip() == "":
        return default
    try:
        value = int(raw_value)
    except (TypeError, ValueError):
        return default
    if value < minimum:
        return minimum
    if value > maximum:
        return maximum
    return value


def _validate_email(value: str) -> bool:
    return bool(re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", value))


def _normalize_text(value: Any, max_len: int) -> str:
    if value is None:
        return ""
    normalized = " ".join(str(value).strip().split())
    if not normalized:
        return ""
    return normalized[:max_len]


def _get_client_ip(event: Dict[str, Any]) -> str:
    request_context = event.get("requestContext") or {}
    identity = request_context.get("identity") or {}
    ip = str(identity.get("sourceIp") or "").strip()
    if ip:
        return ip[:128]

    http_ctx = request_context.get("http") or {}
    ip = str(http_ctx.get("sourceIp") or "").strip()
    if ip:
        return ip[:128]

    forwarded = _get_header(event, "X-Forwarded-For")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first[:128]
    return ""


def handle_waitlist_signup(event):
    """
    Public waitlist signup endpoint.

    POST /waitlist
    Body: {
      "name": "...",
      "email": "...",
      "field": "...",
      "is_student": true|false,
      "source": "optional",
      "page_path": "optional"
    }
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return create_response(400, {"success": False, "code": "WAITLIST_INVALID_BODY", "error": "Invalid JSON body"})

    if not isinstance(body, dict):
        return create_response(400, {"success": False, "code": "WAITLIST_INVALID_BODY", "error": "Invalid JSON body"})

    name = _normalize_text(body.get("name"), 120)
    email = _normalize_text(body.get("email"), 255).lower()
    field_value = _normalize_text(body.get("field"), 160)
    source = _normalize_text(body.get("source"), 120)
    page_path = _normalize_text(body.get("page_path"), 180)
    is_student = bool(body.get("is_student"))

    if not name:
        return create_response(400, {"success": False, "code": "WAITLIST_NAME_REQUIRED", "error": "Name is required"})
    if not email:
        return create_response(400, {"success": False, "code": "WAITLIST_EMAIL_REQUIRED", "error": "Email is required"})
    if not _validate_email(email):
        return create_response(400, {"success": False, "code": "WAITLIST_EMAIL_INVALID", "error": "Email is invalid"})
    if not field_value:
        return create_response(400, {"success": False, "code": "WAITLIST_FIELD_REQUIRED", "error": "Field is required"})

    table = get_waitlist_table()
    if not table:
        return create_response(500, {"success": False, "code": "WAITLIST_STORAGE_UNAVAILABLE", "error": "Waitlist storage is not configured"})

    now_epoch = int(time.time())
    now_iso = datetime.utcnow().isoformat()
    entry_id = str(uuid.uuid4())
    request_context = event.get("requestContext") or {}
    request_id = str(request_context.get("requestId") or request_context.get("request-id") or "").strip()
    user_agent = _normalize_text(_get_header(event, "User-Agent"), 320)
    referer = _normalize_text(_get_header(event, "Referer"), 300)
    origin = _normalize_text(_get_header(event, "Origin"), 200)
    country = _normalize_text(_get_header(event, "CloudFront-Viewer-Country"), 8)
    ip_address = _get_client_ip(event)

    item = {
        "id": entry_id,
        "email": email,
        "email_lower": email,
        "name": name,
        "field": field_value,
        "is_student": is_student,
        "status": "NEW",
        "created_at": now_iso,
        "created_at_epoch": now_epoch,
        "ip_address": ip_address,
        "user_agent": user_agent,
        "referer": referer,
        "origin": origin,
        "request_id": request_id,
    }
    if source:
        item["source"] = source
    if page_path:
        item["page_path"] = page_path
    if country:
        item["country"] = country

    try:
        table.put_item(Item=item)
    except Exception as e:
        logger.exception("Failed to save waitlist entry")
        return create_response(500, {"success": False, "code": "WAITLIST_SAVE_FAILED", "error": str(e)})

    return create_response(
        200,
        {
            "success": True,
            "entry_id": entry_id,
            "created_at": now_iso,
        },
    )


def handle_chat(event):
    """
    Start a new chat session with personalized tutor support.
    
    POST /chat
    Body: {
        "question": "user question",
        "system_prompt": "optional system prompt (overrides tutor profile)",
        "user_profile": {
            "user_role": "Software Engineer",
            "knowledge_level": "Beginner|Intermediate|Advanced",
            "learning_goal": "Academic|Practical",
            "learning_style": "Code-heavy|Visual|Textual|Mixed",
            "chosen_vibe": "Friendly and encouraging|Sarcastic but helpful|...",
            "other_context": "Any additional preferences"
        },
        "topic_name": "optional topic for calibration questions"
    }
    
    Returns:
    {
        "success": true,
        "session_id": "uuid",
        "block": {
            "id": "uuid",
            "content": "response text",
            "block_type": "text",
            "subblocks": [],
            "metadata": {...},
            "created_at": "iso timestamp"
        },
        "user_profile": {...}  // The validated user profile used
    }
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return create_response(400, {"error": "Invalid JSON body"})

    auth_user = _get_authenticated_user(event)
    
    question = body.get("question")
    if not question:
        return create_response(400, {"error": "Missing 'question' field"})
    attachments = _normalize_text_attachments(body.get("attachments"))
    
    system_prompt = body.get("system_prompt")
    model = body.get("model") or os.getenv(
        "OPENAI_MODEL", "gpt-5.2"
    )
    
    # Handle user profile for personalized tutoring.
    # For new sessions, merge explicit request fields over persisted user-level profile.
    user_profile = body.get("user_profile", {})
    saved_profile = _load_saved_user_profile(auth_user.user_id)
    topic_name = body.get("topic_name")
    
    merged_profile = {}
    if isinstance(saved_profile, dict):
        merged_profile.update(saved_profile)
    if isinstance(user_profile, dict):
        merged_profile.update(user_profile)

    # Validate provided/saved profile if present. Keep truly empty memory as {}.
    validated_profile = validate_profile(merged_profile) if merged_profile else {}
    
    # Generate the system prompt based on profile or use provided/default
    if system_prompt:
        # User provided explicit system prompt, use it
        final_system_prompt = system_prompt
    else:
        # Always use the adaptive tutor prompt so profile updates/context capture work from turn one.
        final_system_prompt = get_system_prompt_from_profile(validated_profile or {})
    
    # If topic_name is provided, prepend calibration prompt
    if topic_name:
        calibration_prompt = get_topic_calibration_prompt(topic_name)
        question = f"{calibration_prompt}\n\nUser's initial question: {question}"

    question_with_attachments = _merge_question_with_attachments(question, attachments)
    
    # Create session with user profile; store raw question as the human-readable title.
    session = session_store.create(
        system_message=final_system_prompt,
        user_profile=validated_profile or {},
        owner_user_id=auth_user.user_id,
        title=question[:200] if question else "",
    )

    # Keep user-level profile in sync for future sessions.
    if validated_profile:
        _persist_user_profile(auth_user.user_id, validated_profile, email=auth_user.email)
    
    files = body.get("files")  # Optional: [{name, type, content: base64}]
    
    web_search = bool(body.get("web_search"))

    # Start async job
    job_id = create_async_job(
        session_id=session.id,
        user_message=question_with_attachments,
        model=model,
        action="chat",
        files=files,
        web_search=web_search,
        owner_user_id=auth_user.user_id,
    )
    
    stream_supported = bool(_is_job_event_streaming_enabled() and get_job_events_table())
    _emit_trace_event(
        "request_accepted",
        route="/chat",
        method="POST",
        user_id=auth_user.user_id,
        email=auth_user.email,
        session_id=session.id,
        job_id=job_id,
        model=model,
        web_search=web_search,
        has_attachments=bool(attachments or files),
        status="PENDING",
    )

    return create_response(202, {
        "success": True,
        "session_id": session.id,
        "job_id": job_id,
        "message": "Request accepted for processing",
        "status": "pending",
        "stream_supported": stream_supported,
        "stream_protocol": "job-events-v1" if stream_supported else None,
    })


def handle_continue(event):
    """
    Continue an existing chat session with personalized tutor support.
    Supports drilling down into concepts via parent_block_id.
    
    POST /continue
    Body: {
        "session_id": "uuid",
        "question": "follow-up question",
        "parent_block_id": "optional block_id to drill down into (creates subblock)",
        "topic_name": "optional new topic for calibration questions",
        "update_profile": {  // Optional: update user profile mid-session
            "knowledge_level": "Advanced",
            ...
        }
    }
    
    Returns:
    {
        "success": true,
        "session_id": "uuid",
        "block": {
            "id": "uuid",
            "content": "response text",
            "block_type": "text",
            "subblocks": [],  // Empty initially, populated when drilling down
            "metadata": {
                "tool_results": [...],  // Tool outputs (images, animations)
                "parent_block_id": "..." // If this is a subblock
            },
            "created_at": "iso timestamp"
        },
        "parent_block_id": "..." // If drilling down, shows which block was expanded
        "user_profile": {...}  // Current user profile
    }
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return create_response(400, {"error": "Invalid JSON body"})

    auth_user = _get_authenticated_user(event)
    
    session_id = body.get("session_id")
    if not session_id:
        return create_response(400, {"error": "Missing 'session_id' field"})
    
    question = body.get("question")
    if not question:
        return create_response(400, {"error": "Missing 'question' field"})
    attachments = _normalize_text_attachments(body.get("attachments"))
    
    model = body.get("model") or os.getenv(
        "OPENAI_MODEL", "gpt-5.2"
    )
    topic_name = body.get("topic_name")
    update_profile = body.get("update_profile")
    parent_block_id = body.get("parent_block_id")  # For drilling down
    
    # Retrieve the session
    session = session_store.get(session_id)
    if not session:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error
    
    # Update user profile if requested
    if update_profile and isinstance(update_profile, dict):
        # Merge with existing profile
        current_profile = session.user_profile or {}
        merged_profile = {**current_profile, **update_profile}
        session.user_profile = validate_profile(merged_profile)
        session.updated_at = datetime.utcnow().isoformat()
        # Persist profile updates immediately (metadata-only write).
        session_store.save(session)
        _persist_user_profile(auth_user.user_id, session.user_profile, email=auth_user.email)
    
    # If topic_name is provided, prepend calibration prompt for the new topic
    if topic_name:
        calibration_prompt = get_topic_calibration_prompt(topic_name)
        question = f"{calibration_prompt}\n\nUser's question: {question}"

    question_with_attachments = _merge_question_with_attachments(question, attachments)
    
    files = body.get("files")  # Optional: [{name, type, content: base64}]
    highlight_context = body.get("highlight_context")  # Text user highlighted for subblock
    
    web_search = bool(body.get("web_search"))

    # Start async job
    job_id = create_async_job(
        session_id=session.id,
        user_message=question_with_attachments,
        model=model,
        action="continue",
        parent_block_id=parent_block_id,
        files=files,
        highlight_context=highlight_context,
        web_search=web_search,
        owner_user_id=auth_user.user_id,
    )
    
    stream_supported = bool(_is_job_event_streaming_enabled() and get_job_events_table())
    _emit_trace_event(
        "request_accepted",
        route="/continue",
        method="POST",
        user_id=auth_user.user_id,
        email=auth_user.email,
        session_id=session.id,
        job_id=job_id,
        model=model,
        web_search=web_search,
        parent_block_id=parent_block_id or "",
        context_block_id=context_block_id or "",
        status="PENDING",
    )

    return create_response(202, {
        "success": True,
        "session_id": session.id,
        "job_id": job_id,
        "message": "Request accepted for processing",
        "status": "pending",
        "stream_supported": stream_supported,
        "stream_protocol": "job-events-v1" if stream_supported else None,
    })


def find_block_by_id(blocks, block_id):
    """
    Recursively search for a block by ID in a list of blocks.
    
    Args:
        blocks: List of Block objects to search
        block_id: The ID to find
    
    Returns:
        Block if found, None otherwise
    """
    for block in blocks:
        if block.id == block_id:
            return block
        # Recursively search subblocks
        found = find_block_by_id(block.subblocks, block_id)
        if found:
            return found
    return None


def handle_list_sessions(event):
    """
    List sessions belonging to the authenticated user.

    GET /sessions
    GET /sessions?limit=20
    GET /sessions?limit=20&cursor=<base64_last_key>

    Returns:
        200: { success: true, sessions: [...], next_cursor: "..." | null }
        400: { success: false, error: "..." }  — bad parameters
        500: { success: false, error: "..." }  — unexpected backend error
    """
    auth_user = _get_authenticated_user(event)
    params = event.get("queryStringParameters") or {}

    # Validate and parse limit
    try:
        limit = min(int(params.get("limit", 20)), 100)
        if limit < 1:
            return create_response(400, {
                "success": False,
                "error": "limit must be a positive integer",
            })
    except (TypeError, ValueError):
        return create_response(400, {
            "success": False,
            "error": "limit must be a valid integer",
        })

    # Defensive user_id check (auth middleware guarantees this, but be safe)
    user_id = (auth_user.user_id or "").strip()
    if not user_id:
        return create_response(400, {
            "success": False,
            "error": "Authenticated user ID is missing",
        })

    # Cursor is an opaque base64 token — pass through to models layer for validation
    cursor = params.get("cursor") or None

    try:
        result = session_store.list_by_user(user_id, limit=limit, cursor=cursor)
    except ValueError as e:
        return create_response(400, {"success": False, "error": str(e)})
    except Exception as e:
        logger.error(
            "handle_list_sessions: error for user_id=%s: %s",
            user_id,
            e,
            exc_info=True,
        )
        return create_response(500, {
            "success": False,
            "error": "Failed to retrieve sessions. Please try again.",
        })

    return create_response(200, {
        "success": True,
        "sessions": result["sessions"],
        "next_cursor": result["next_cursor"],
    })


def handle_session(event):
    """
    Get session information.

    GET /session?id=uuid

    Returns the full session with all blocks and conversation history.
    Video URLs are regenerated to ensure they're always valid.
    """
    params = event.get("queryStringParameters") or {}
    session_id = params.get("id")

    auth_user = _get_authenticated_user(event)
    
    if not session_id:
        return create_response(400, {"error": "Missing 'id' parameter"})
    
    session = session_store.get(session_id)
    if not session:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error
    
    # Convert to dict and regenerate any expired video URLs
    session_dict = session.to_dict()
    session_dict["blocks"] = regenerate_video_urls_in_blocks(session_dict.get("blocks", []))
    
    return create_response(200, {
        "success": True,
        "session": session_dict,
    })


def _generate_share_token() -> str:
    raw = os.urandom(_SHARE_TOKEN_MIN_BYTES)
    return base64.urlsafe_b64encode(raw).decode("utf-8").rstrip("=")


def _hash_share_token(token: str) -> str:
    normalized = str(token or "").strip()
    if not normalized:
        return ""
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _share_token_from_event(event: Dict[str, Any]) -> str:
    path_params = event.get("pathParameters") or {}
    if isinstance(path_params, dict):
        token = str(path_params.get("token") or "").strip()
        if token:
            return token
    path = str(event.get("path") or "").strip()
    marker = "/session/shares/"
    if marker in path:
        return path.split(marker, 1)[1].strip().split("/", 1)[0]
    return ""


def _session_message_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: List[str] = []
        for item in content:
            if isinstance(item, str):
                text = item.strip()
                if text:
                    parts.append(text)
                continue
            if isinstance(item, dict):
                text = str(item.get("text") or "").strip()
                if text:
                    parts.append(text)
                    continue
                nested = _session_message_text(item.get("content"))
                if nested:
                    parts.append(nested)
        return "\n\n".join(parts)
    if isinstance(content, dict):
        direct = str(content.get("text") or "").strip()
        if direct:
            return direct
        return _session_message_text(content.get("content"))
    return ""


def _share_block_title(block: Dict[str, Any], idx: int) -> str:
    if not isinstance(block, dict):
        return f"Block {idx + 1}"
    meta = block.get("metadata")
    if isinstance(meta, dict):
        user_message = _clean_preview_text(str(meta.get("user_message") or "").strip(), max_chars=80)
        if user_message:
            return user_message
    content = str(block.get("content") or "").strip()
    if not content:
        return f"Block {idx + 1}"
    heading = re.search(r"^#{1,3}\s+(.+)$", content, flags=re.MULTILINE)
    if heading and heading.group(1).strip():
        return _clean_preview_text(heading.group(1).strip(), max_chars=80)
    first_line = content.splitlines()[0].strip()
    return _clean_preview_text(first_line, max_chars=80) or f"Block {idx + 1}"


def _sanitize_shared_block(block: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(block, dict):
        return {}
    metadata = block.get("metadata")
    safe_metadata: Dict[str, Any] = {}
    if isinstance(metadata, dict):
        for key in ("user_message", "thinking", "reasoning_summary", "model", "response_kind"):
            value = metadata.get(key)
            if isinstance(value, str) and value.strip():
                safe_metadata[key] = value
    sanitized_subblocks = []
    for child in block.get("subblocks") or []:
        if isinstance(child, dict):
            sanitized_subblocks.append(_sanitize_shared_block(child))
    payload = {
        "id": str(block.get("id") or ""),
        "content": str(block.get("content") or ""),
        "block_type": str(block.get("block_type") or "text"),
        "created_at": str(block.get("created_at") or ""),
        "subblocks": sanitized_subblocks,
    }
    if safe_metadata:
        payload["metadata"] = safe_metadata
    return payload


def _build_share_preview_payload(session_dict: Dict[str, Any]) -> Dict[str, Any]:
    blocks = session_dict.get("blocks")
    if not isinstance(blocks, list):
        blocks = []
    top_blocks = []
    for idx, block in enumerate(blocks[:20]):
        if not isinstance(block, dict):
            continue
        snippet = _clean_preview_text(str(block.get("content") or ""), max_chars=220)
        top_blocks.append({
            "block_id": str(block.get("id") or ""),
            "title": _share_block_title(block, idx),
            "snippet": snippet,
            "created_at": str(block.get("created_at") or ""),
        })
    return {
        "session_id": str(session_dict.get("id") or ""),
        "title": str(session_dict.get("title") or ""),
        "created_at": str(session_dict.get("created_at") or ""),
        "updated_at": str(session_dict.get("updated_at") or ""),
        "block_count": len(blocks),
        "top_blocks": top_blocks,
    }


def _build_share_full_payload(session_dict: Dict[str, Any]) -> Dict[str, Any]:
    blocks = session_dict.get("blocks")
    if not isinstance(blocks, list):
        blocks = []
    messages = session_dict.get("messages")
    if not isinstance(messages, list):
        messages = []

    safe_messages: List[Dict[str, Any]] = []
    for msg in messages:
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role") or "").strip().lower()
        if role not in {"user", "assistant"}:
            continue
        text = _session_message_text(msg.get("content"))
        if not text.strip():
            continue
        safe_messages.append({
            "role": role,
            "content": text,
        })
        if len(safe_messages) >= 200:
            break

    safe_blocks = [_sanitize_shared_block(b) for b in blocks if isinstance(b, dict)]
    return {
        "session": {
            "id": str(session_dict.get("id") or ""),
            "title": str(session_dict.get("title") or ""),
            "created_at": str(session_dict.get("created_at") or ""),
            "updated_at": str(session_dict.get("updated_at") or ""),
            "messages": safe_messages,
            "blocks": safe_blocks,
        }
    }


def _build_share_snapshots(session_obj: Any) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    session_dict = session_obj.to_dict() if session_obj else {}
    if not isinstance(session_dict, dict):
        session_dict = {}
    session_dict["blocks"] = regenerate_video_urls_in_blocks(session_dict.get("blocks", []))
    return _build_share_preview_payload(session_dict), _build_share_full_payload(session_dict)


def _share_item_owner_id(item: Dict[str, Any]) -> str:
    return str((item or {}).get("owner_user_id") or "").strip()


def _coerce_share_payload(value: Any) -> Dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return {}
    return {}


def _serialize_share_summary(item: Dict[str, Any]) -> Dict[str, Any]:
    preview_payload = _coerce_share_payload(item.get("preview_payload"))
    return {
        "share_id": str(item.get("share_id") or ""),
        "session_id": str(item.get("session_id") or ""),
        "owner_user_id": _share_item_owner_id(item),
        "created_at": str(item.get("created_at") or ""),
        "revoked": bool(item.get("revoked", False)),
        "revoked_at": str(item.get("revoked_at") or ""),
        "version": str(item.get("version") or "v1"),
        "title": str(preview_payload.get("title") or ""),
    }


def _build_share_url(event: Dict[str, Any], token: str) -> str:
    origin = _get_header(event, "Origin").strip()
    if origin.startswith("http://") or origin.startswith("https://"):
        return f"{origin.rstrip('/')}/shared/?token={token}"
    configured = str(os.getenv("APP_PUBLIC_BASE_URL") or "").strip()
    if configured:
        return f"{configured.rstrip('/')}/shared/?token={token}"
    return f"/shared/?token={token}"


def _share_read_rate_limited(token_hash: str) -> bool:
    if not token_hash:
        return False
    now = time.time()
    cutoff = now - _SHARE_READ_RATE_LIMIT_WINDOW_SECONDS
    history = [ts for ts in _share_read_access_log.get(token_hash, []) if ts >= cutoff]
    if len(history) >= _SHARE_READ_RATE_LIMIT_MAX_REQUESTS:
        _share_read_access_log[token_hash] = history
        return True
    history.append(now)
    _share_read_access_log[token_hash] = history
    if len(_share_read_access_log) > 2000:
        for key in list(_share_read_access_log.keys())[:1000]:
            if not _share_read_access_log.get(key):
                _share_read_access_log.pop(key, None)
    return False


def handle_create_session_share(event):
    auth_user = _get_authenticated_user(event)
    shares_table = get_session_shares_table()
    if not shares_table:
        return create_response(500, {"success": False, "error": "Session shares table not configured"})

    try:
        body = json.loads(event.get("body", "{}"))
    except (TypeError, json.JSONDecodeError):
        return create_response(400, {"success": False, "error": "Invalid JSON body"})
    if not isinstance(body, dict):
        return create_response(400, {"success": False, "error": "Invalid JSON body"})

    session_id = str(body.get("session_id") or "").strip()
    if not session_id:
        return create_response(400, {"success": False, "error": "Missing 'session_id' field"})

    session = session_store.get(session_id)
    if not session or session.is_hidden:
        return create_response(404, {"success": False, "error": f"Session not found: {session_id}"})

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error

    preview_payload, full_payload = _build_share_snapshots(session)
    token = _generate_share_token()
    token_hash = _hash_share_token(token)
    created_at = _utc_now_iso()

    item = {
        "share_id": token_hash,
        "token_hash": token_hash,
        "session_id": session_id,
        "owner_user_id": auth_user.user_id,
        "created_at": created_at,
        "revoked": False,
        "revoked_at": "",
        "preview_payload": preview_payload,
        "full_payload": full_payload,
        "version": "v1",
    }
    shares_table.put_item(Item=item)

    return create_response(200, {
        "success": True,
        "share_id": token_hash,
        "session_id": session_id,
        "created_at": created_at,
        "revoked": False,
        "share_url": _build_share_url(event, token),
    })


def handle_list_session_shares(event):
    auth_user = _get_authenticated_user(event)
    shares_table = get_session_shares_table()
    if not shares_table:
        return create_response(500, {"success": False, "error": "Session shares table not configured"})

    params = event.get("queryStringParameters") or {}
    session_id = str((params or {}).get("session_id") or "").strip()
    if not session_id:
        return create_response(400, {"success": False, "error": "Missing 'session_id' query parameter"})

    session = session_store.get(session_id)
    if not session or session.is_hidden:
        return create_response(404, {"success": False, "error": f"Session not found: {session_id}"})

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error

    items: List[Dict[str, Any]] = []
    if Key is not None:
        response = shares_table.query(
            IndexName="session_id-created_at-index",
            KeyConditionExpression=Key("session_id").eq(session_id),
            ScanIndexForward=False,
            Limit=200,
        )
        items = response.get("Items") or []
    else:
        response = shares_table.scan()
        items = [i for i in (response.get("Items") or []) if str(i.get("session_id") or "") == session_id]

    summaries = [s for s in (_serialize_share_summary(i) for i in items) if s.get("owner_user_id") == auth_user.user_id]
    return create_response(200, {"success": True, "items": summaries})


def _load_share_item(token: str) -> Optional[Dict[str, Any]]:
    shares_table = get_session_shares_table()
    if not shares_table:
        return None
    token_hash = _hash_share_token(token)
    if not token_hash:
        return None
    response = shares_table.get_item(Key={"share_id": token_hash})
    item = response.get("Item")
    return item if isinstance(item, dict) else None


def handle_delete_session_share(event):
    auth_user = _get_authenticated_user(event)
    shares_table = get_session_shares_table()
    if not shares_table:
        return create_response(500, {"success": False, "error": "Session shares table not configured"})

    token = _share_token_from_event(event)
    if not token:
        return create_response(400, {"success": False, "error": "Missing share token"})
    token_hash = _hash_share_token(token)
    if not token_hash:
        return create_response(400, {"success": False, "error": "Invalid share token"})

    item = _load_share_item(token)
    if not item:
        return create_response(404, {"success": False, "error": "Share link not found"})

    if _share_item_owner_id(item) != auth_user.user_id:
        return create_response(403, {"success": False, "error": "Forbidden: Share link does not belong to user"})

    if bool(item.get("revoked", False)):
        return create_response(200, {"success": True, "revoked": True})

    shares_table.update_item(
        Key={"share_id": token_hash},
        UpdateExpression="SET revoked = :r, revoked_at = :ra",
        ExpressionAttributeValues={
            ":r": True,
            ":ra": _utc_now_iso(),
        },
    )
    return create_response(200, {"success": True, "revoked": True})


def handle_get_session_share(event):
    shares_table = get_session_shares_table()
    if not shares_table:
        return create_response(500, {"success": False, "error": "Session shares table not configured"})

    token = _share_token_from_event(event)
    if not token:
        return create_response(404, {"success": False, "error": "Share link not found"})
    token_hash = _hash_share_token(token)
    if not token_hash:
        return create_response(404, {"success": False, "error": "Share link not found"})

    if _share_read_rate_limited(token_hash):
        logger.warning("session_share_rate_limited token_hash_prefix=%s", token_hash[:12])
        return create_response(429, {"success": False, "error": "Too many requests. Try again shortly."})

    item = _load_share_item(token)
    if not item:
        logger.info("session_share_not_found token_hash_prefix=%s", token_hash[:12])
        return create_response(404, {"success": False, "error": "Share link not found"})

    if bool(item.get("revoked", False)):
        logger.info("session_share_revoked token_hash_prefix=%s", token_hash[:12])
        return create_response(410, {"success": False, "error": "Share link has been revoked"})

    auth_user = authenticate_request_optional(event)
    access_level = "full" if auth_user else "preview"
    payload_key = "full_payload" if access_level == "full" else "preview_payload"
    payload = _coerce_share_payload(item.get(payload_key))

    logger.info(
        "session_share_access token_hash_prefix=%s access_level=%s authed=%s",
        token_hash[:12],
        access_level,
        bool(auth_user),
    )
    return create_response(200, {
        "success": True,
        "access_level": access_level,
        "share": _serialize_share_summary(item),
        "payload": payload,
    })


def _resolve_session_id(event):
    params = event.get("queryStringParameters") or {}
    if isinstance(params, dict):
        session_id = str(params.get("id") or "").strip()
        if session_id:
            return session_id

    try:
        body = json.loads(event.get("body", "{}"))
    except (TypeError, json.JSONDecodeError):
        body = {}

    if isinstance(body, dict):
        session_id = str(body.get("id") or body.get("session_id") or "").strip()
        if session_id:
            return session_id

    return ""


def handle_update_session(event):
    """
    Update session metadata.

    PUT /session?id=uuid
    Body: { "title": "New title" }
    """
    session_id = _resolve_session_id(event)
    if not session_id:
        return create_response(400, {"error": "Missing session id. Provide query parameter 'id' or body field 'id'."})

    try:
        body = json.loads(event.get("body", "{}"))
    except (TypeError, json.JSONDecodeError):
        return create_response(400, {"error": "Invalid JSON body"})

    if not isinstance(body, dict):
        return create_response(400, {"error": "Invalid JSON body"})

    title = str(body.get("title") or "").strip()
    if not title:
        return create_response(400, {"error": "Missing 'title' field"})

    auth_user = _get_authenticated_user(event)
    session = session_store.get(session_id)
    if not session:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error

    # Keep title bounded and normalized to avoid oversized metadata.
    session.title = " ".join(title.split())[:200]
    session.updated_at = datetime.utcnow().isoformat()
    session_store.save(session)

    return create_response(200, {
        "success": True,
        "session_id": session.id,
        "title": session.title,
        "updated_at": session.updated_at,
    })


def handle_delete_session(event):
    """
    Delete a session and all its events.

    DELETE /session?id=uuid
    """
    session_id = _resolve_session_id(event)
    if not session_id:
        return create_response(400, {"error": "Missing session id. Provide query parameter 'id' or body field 'id'."})

    auth_user = _get_authenticated_user(event)
    session = session_store.get(session_id)
    if not session:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error

    deleted = session_store.delete(session_id)
    if not deleted:
        return create_response(500, {
            "success": False,
            "error": "Failed to delete session",
        })

    return create_response(200, {
        "success": True,
        "deleted": True,
        "session_id": session_id,
    })


def handle_get_memory(event):
    """
    Read persisted user memory/profile.

    GET /memory
    """
    auth_user = _get_authenticated_user(event)
    memory = _load_saved_user_profile(auth_user.user_id)
    if isinstance(memory, dict):
        memory = {k: v for k, v in memory.items() if not str(k).startswith("__")}
    return create_response(200, {
        "success": True,
        "user_id": auth_user.user_id,
        "memory": memory if isinstance(memory, dict) else {},
        "has_memory": bool(isinstance(memory, dict) and memory),
    })


def handle_clear_memory(event):
    """
    Clear persisted user memory/profile.

    DELETE /memory
    """
    auth_user = _get_authenticated_user(event)
    cleared = _clear_saved_user_profile(auth_user.user_id)
    if not cleared:
        return create_response(500, {
            "success": False,
            "error": "Failed to clear memory",
        })
    return create_response(200, {
        "success": True,
        "user_id": auth_user.user_id,
        "cleared": True,
    })


def handle_get_access(event):
    """
    Resolve beta access for the authenticated user.

    GET /access
    """
    auth_user = _get_authenticated_user(event)

    if user_has_beta_access(auth_user.user_id, auth_user.claims):
        return create_response(
            200,
            {
                "success": True,
                "beta_access": True,
                "reason_code": "BETA_ACCESS_GRANTED",
                "source": "user_metadata_or_claim",
            },
        )

    if auto_grandfather_if_existing_user(auth_user.user_id, auth_user.email):
        return create_response(
            200,
            {
                "success": True,
                "beta_access": True,
                "reason_code": "BETA_ACCESS_GRANTED",
                "source": "grandfather_existing_sessions",
            },
        )

    return create_response(
        200,
        {
            "success": True,
            "beta_access": False,
            "reason_code": "BETA_ACCESS_REQUIRED",
            "source": "none",
        },
    )


def _invite_error(status_code: int, code: str, message: str):
    return create_response(
        status_code,
        {
            "success": False,
            "code": code,
            "error": message,
        },
    )


def handle_redeem_invite(event):
    """
    Redeem one-time invite token and grant beta access.

    POST /invites/redeem
    Body: {"token": "<raw-token>"}
    """
    auth_user = _get_authenticated_user(event)

    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return _invite_error(400, "INVITE_INVALID", "Invalid JSON body.")

    token = str((body or {}).get("token") or "").strip()
    if not token:
        return _invite_error(400, "INVITE_INVALID", "Missing invite token.")

    table = get_invites_table()
    if not table:
        return _invite_error(500, "INVITE_INVALID", "Invites table is not configured.")

    token_hash = hash_invite_token(token)
    now_epoch = int(time.time())

    try:
        existing = table.get_item(Key={"token_hash": token_hash}).get("Item") or {}
    except Exception:
        existing = {}

    if not existing:
        return _invite_error(404, "INVITE_INVALID", "Invite token is invalid.")

    invite_id = str(existing.get("invite_id") or "")
    status = str(existing.get("status") or "ACTIVE").upper()
    expires_at = int(existing.get("expires_at_epoch") or 0)
    redeemed_by = str(existing.get("redeemed_by_uid") or "").strip()

    if expires_at and expires_at <= now_epoch:
        try:
            table.update_item(
                Key={"token_hash": token_hash},
                UpdateExpression="SET #status = :expired",
                ExpressionAttributeNames={"#status": "status"},
                ExpressionAttributeValues={":expired": "EXPIRED"},
            )
        except Exception:
            pass
        return _invite_error(410, "INVITE_EXPIRED", "Invite token has expired.")

    if status == "REDEEMED":
        if redeemed_by == auth_user.user_id:
            grant_beta_access(
                user_id=auth_user.user_id,
                email=auth_user.email,
                reason="invite_redeem",
                invite_id=invite_id,
            )
            return create_response(
                200,
                {
                    "success": True,
                    "beta_access": True,
                    "redeemed": True,
                    "invite_id": invite_id,
                    "reason_code": "INVITE_ALREADY_REDEEMED_BY_USER",
                },
            )
        return _invite_error(409, "INVITE_ALREADY_USED", "Invite token has already been used.")

    if status in {"REVOKED", "EXPIRED"}:
        code = "INVITE_EXPIRED" if status == "EXPIRED" else "INVITE_INVALID"
        message = "Invite token has expired." if status == "EXPIRED" else "Invite token is not active."
        return _invite_error(410 if status == "EXPIRED" else 400, code, message)

    try:
        table.update_item(
            Key={"token_hash": token_hash},
            ConditionExpression=(
                "attribute_exists(token_hash) "
                "AND #expires_at_epoch > :now "
                "AND (attribute_not_exists(#status) OR #status = :active) "
                "AND (attribute_not_exists(#redeemed_by_uid) OR #redeemed_by_uid = :empty)"
            ),
            UpdateExpression=(
                "SET #status = :redeemed, "
                "#redeemed_at_epoch = :now, "
                "#redeemed_by_uid = :uid"
            ),
            ExpressionAttributeNames={
                "#status": "status",
                "#expires_at_epoch": "expires_at_epoch",
                "#redeemed_at_epoch": "redeemed_at_epoch",
                "#redeemed_by_uid": "redeemed_by_uid",
            },
            ExpressionAttributeValues={
                ":now": now_epoch,
                ":active": "ACTIVE",
                ":redeemed": "REDEEMED",
                ":uid": auth_user.user_id,
                ":empty": "",
            },
        )
    except ClientError as e:
        if e.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            latest = table.get_item(Key={"token_hash": token_hash}).get("Item") or {}
            latest_status = str(latest.get("status") or "").upper()
            latest_redeemed_by = str(latest.get("redeemed_by_uid") or "").strip()
            latest_expires_at = int(latest.get("expires_at_epoch") or 0)
            if latest_expires_at and latest_expires_at <= now_epoch:
                return _invite_error(410, "INVITE_EXPIRED", "Invite token has expired.")
            if latest_status == "REDEEMED" and latest_redeemed_by == auth_user.user_id:
                grant_beta_access(
                    user_id=auth_user.user_id,
                    email=auth_user.email,
                    reason="invite_redeem",
                    invite_id=str(latest.get("invite_id") or invite_id),
                )
                return create_response(
                    200,
                    {
                        "success": True,
                        "beta_access": True,
                        "redeemed": True,
                        "invite_id": str(latest.get("invite_id") or invite_id),
                        "reason_code": "INVITE_ALREADY_REDEEMED_BY_USER",
                    },
                )
            return _invite_error(409, "INVITE_ALREADY_USED", "Invite token has already been used.")
        return _invite_error(500, "INVITE_INVALID", f"Failed to redeem invite: {e}")
    except Exception as e:
        return _invite_error(500, "INVITE_INVALID", f"Failed to redeem invite: {e}")

    grant_beta_access(
        user_id=auth_user.user_id,
        email=auth_user.email,
        reason="invite_redeem",
        invite_id=invite_id,
    )
    return create_response(
        200,
        {
            "success": True,
            "beta_access": True,
            "redeemed": True,
            "invite_id": invite_id,
            "reason_code": "INVITE_REDEEMED",
        },
    )


def regenerate_video_urls_in_blocks(blocks):
    """
    Recursively scan blocks and regenerate presigned URLs for any videos.
    
    Looks for tool_results with s3_key and s3_bucket in metadata,
    and generates fresh presigned URLs.
    """
    from math_anim import regenerate_presigned_url
    
    for block in blocks:
        # Check tool_results in metadata
        tool_results = block.get("metadata", {}).get("tool_results", [])
        for result in tool_results:
            s3_key = result.get("s3_key")
            s3_bucket = result.get("s3_bucket")
            if s3_key and s3_bucket:
                # Regenerate fresh presigned URL
                result["video_url"] = regenerate_presigned_url(s3_bucket, s3_key)
        
        # Recursively process subblocks
        if block.get("subblocks"):
            regenerate_video_urls_in_blocks(block["subblocks"])
    
    return blocks


def handle_search_images(event):
    """
    Handle image search requests.
    
    GET /images?query=...&limit=3
    POST /images  Body: {"query": "...", "limit": 3}
    """
    method = event.get("httpMethod")
    if method == "GET":
        params = event.get("queryStringParameters") or {}
        query = params.get("query", "")
        raw_limit = params.get("limit", 3)
    elif method == "POST":
        try:
            body = json.loads(event.get("body", "{}"))
        except json.JSONDecodeError:
            return create_response(400, {"error": "Invalid JSON body"})
        query = body.get("query", "")
        raw_limit = body.get("limit", 3)
    else:
        return create_response(405, {"error": f"Method not allowed: {method}"})

    try:
        limit = int(raw_limit)
    except (TypeError, ValueError):
        return create_response(400, {"error": "Invalid 'limit' parameter; must be an integer"})
    
    if not query:
        return create_response(400, {"error": "Missing 'query' parameter"})
    
    result = execute_tool("search_wiki_images", {"query": query, "limit": limit})
    
    if result.get("success"):
        return create_response(200, result)
    elif str(result.get("error", "")).startswith("No valid images found"):
        return create_response(404, result)
    else:
        return create_response(502, result)


def handle_tools(event):
    """
    Get available tools.
    
    GET /tools
    """
    return create_response(200, {
        "tools": TOOLS,
    })


def handle_health(event):
    """
    Health check endpoint.
    
    GET /health
    """
    return create_response(200, {
        "status": "healthy",
        "version": "1.1.0-async",
    })


def create_async_job(
    session_id,
    user_message,
    model,
    action,
    parent_block_id=None,
    files=None,
    highlight_context=None,
    web_search=False,
    owner_user_id="",
):
    """Create a job record and trigger async processing."""
    job_id = str(uuid.uuid4())
    expiration = int(time.time()) + 3600  # 1 hour TTL
    
    table = get_jobs_table()
    
    # 1. Create Job Record
    if table:
        table.put_item(Item={
            "id": job_id,
            "session_id": session_id,
            "owner_user_id": owner_user_id or "",
            "status": "PENDING",
            "created_at": datetime.utcnow().isoformat(),
            "expiration_time": expiration
        })
    _emit_trace_event(
        "job_queued",
        job_id=job_id,
        session_id=session_id,
        owner_user_id=owner_user_id or "",
        action=action,
        model=model,
        has_files=bool(files),
        web_search=bool(web_search),
        status="PENDING",
    )
    
    # 2. Invoke Lambda Asynchronously
    payload = {
        "async_job": True,
        "job_id": job_id,
        "session_id": session_id,
        "user_message": user_message,
        "model": model,
        "action": action,
        "parent_block_id": parent_block_id,
        "owner_user_id": owner_user_id or "",
    }
    if files:
        payload["files"] = files
    if highlight_context:
        payload["highlight_context"] = highlight_context
    payload["web_search"] = bool(web_search)
    
    try:
        get_lambda_client().invoke(
            FunctionName=os.environ.get("AWS_LAMBDA_FUNCTION_NAME", "fpai-backend"),
            InvocationType="Event",  # Async
            Payload=json.dumps(payload)
        )
    except Exception as e:
        print(f"Failed to invoke async worker: {e}")
        # Improve: Update job status to FAILED
        if table:
            table.update_item(
                Key={"id": job_id},
                UpdateExpression="SET #s = :s, #e = :e",
                ExpressionAttributeNames={"#s": "status", "#e": "error"},
                ExpressionAttributeValues={":s": "FAILED", ":e": str(e)}
            )
        # In test environment, we might not want to crash
        if os.getenv("AWS_SAM_LOCAL") or not os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
            print("Skipping real invocation in local/test environment")
        else:
            raise e
        
    return job_id


def process_async_job(event):
    """
    Worker logic to execute the agent.
    """
    job_id = event.get("job_id")
    session_id = event.get("session_id")
    user_message = event.get("user_message")
    model = event.get("model")
    parent_block_id = event.get("parent_block_id")
    action = event.get("action")
    files = event.get("files")  # Optional: [{name, type, content: base64}]
    highlight_context = event.get("highlight_context")  # Text user highlighted
    web_search = bool(event.get("web_search"))
    
    started_at = time.time()
    print(f"Processing job {job_id} for session {session_id}")
    _emit_trace_event(
        "async_job_started",
        job_id=job_id,
        session_id=session_id,
        owner_user_id=owner_user_id,
        action=action,
        model=model,
        status="PROCESSING",
    )
    
    # Enhance user_message with text-file content and forward image files for multimodal input.
    image_files = []
    if files and isinstance(files, list):
        parts = [user_message]
        for f in files[:_MAX_ATTACHMENTS_PER_REQUEST]:
            if not isinstance(f, dict):
                continue
            name = f.get("name") or "file"
            ftype = str(f.get("type") or "").lower()
            content_b64 = f.get("content")
            if content_b64 and _is_text_attachment(name, ftype):
                try:
                    decoded = base64.b64decode(content_b64).decode("utf-8", errors="replace")
                    parts.append(f"\n\n[Attached file: {name}]\n{decoded[:15000]}{'...' if len(decoded) > 15000 else ''}")
                except Exception:
                    parts.append(f"\n\n[Attached file: {name} (could not decode)]")
            elif content_b64 and _is_image_attachment(name, ftype):
                image_files.append(
                    {
                        "name": str(name),
                        "type": _infer_image_mime_type(name, ftype),
                        "content": str(content_b64).strip(),
                    }
                )
                parts.append(f"\n\n[Attached image: {name}]")
            else:
                parts.append(f"\n\n[Attached file: {name}]")
        user_message = "".join(parts)
    
    table = get_jobs_table()
    job_expiration = int(time.time()) + 3600
    stream_writer = StreamEventWriter(str(job_id or ""), expiration_time=job_expiration)

    job_created_at = None
    # Idempotency: if this job already wrote its session event, don't rerun the agent.
    try:
        if table and job_id:
            job_item = table.get_item(Key={"id": job_id}).get("Item") or {}
            job_created_at = job_item.get("created_at")
            try:
                job_expiration = int(job_item.get("expiration_time"))
                stream_writer.expiration_time = job_expiration
            except Exception:
                pass
            if job_item.get("status") == "COMPLETED":
                print(f"Job {job_id} already COMPLETED; skipping.")
                return

            # If the session event already exists (previous attempt wrote it), complete the job now.
            if getattr(session_store, "items_table", None) and session_id and job_created_at:
                event_ms = session_store._iso_to_epoch_ms(job_created_at)
                event_sk = session_store._make_event_sk(event_ms, job_id)
                existing = session_store.items_table.get_item(Key={"session_id": session_id, "sk": event_sk}).get("Item")
                if existing and existing.get("block_json"):
                    try:
                        block_dict = json.loads(existing.get("block_json") or "{}")
                    except Exception:
                        block_dict = {}

                    # Load user_profile from session metadata (avoid rehydrating whole session).
                    user_profile = {}
                    try:
                        meta = session_store.table.get_item(Key={"id": session_id}).get("Item") if session_store.table else None
                        if meta and meta.get("user_profile"):
                            user_profile = json.loads(meta.get("user_profile") or "{}")
                    except Exception:
                        user_profile = {}

                    result_data = {
                        "success": True,
                        "session_id": session_id,
                        "block": block_dict,
                    }
                    if existing.get("parent_block_id"):
                        result_data["parent_block_id"] = existing.get("parent_block_id")
                    if user_profile:
                        result_data["user_profile"] = user_profile

                    table.update_item(
                        Key={"id": job_id},
                        UpdateExpression="SET #s = :s, #r = :r, #u = :u",
                        ExpressionAttributeNames={"#s": "status", "#r": "result", "#u": "updated_at"},
                        ExpressionAttributeValues={
                            ":s": "COMPLETED",
                            ":r": json.dumps(result_data),
                            ":u": datetime.utcnow().isoformat(),
                        },
                    )
                    stream_writer.emit("done")
                    print(f"Job {job_id} completed via existing session event.")
                    return
    except Exception as e:
        # Non-fatal; proceed with normal processing.
        print(f"Idempotency check failed: {e}")
    
    # Update status to PROCESSING
    if table:
        table.update_item(
            Key={"id": job_id},
            UpdateExpression="SET #s = :s",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":s": "PROCESSING"}
        )
    
    try:
        session = session_store.get(session_id)
        if not session:
            raise ValueError(f"Session {session_id} not found")

        base_message_count = len(session.messages)

        extra_system_message = None
        if parent_block_id:
            # When drilling down into a parent block, give the model a small amount of
            # non-persistent context so it answers directly (no calibration templates).
            parent_block = find_block_by_id(session.blocks, parent_block_id)
            if parent_block:
                parent_topic = parent_block.metadata.get("topic_name", "")
                if not parent_topic:
                    content_preview = (parent_block.content or "")[:100].strip()
                    parent_topic = content_preview if content_preview else "the current topic"

                # Keep excerpt small to avoid bloating context.
                parent_excerpt = (parent_block.content or "").strip()
                if len(parent_excerpt) > 800:
                    parent_excerpt = parent_excerpt[:800].rsplit(" ", 1)[0] + "..."

                extra_system_message = (
                    "SUB-BLOCK CONTEXT:\n"
                    f"- Parent block topic: {parent_topic}\n"
                    "- Answer the user's question directly.\n"
                    "- Do NOT ask onboarding/calibration questions.\n"
                    "- If something is unclear, ask at most one clarifying question.\n"
                    "\n"
                    f"Parent block excerpt (for context):\n{parent_excerpt}"
                )
        
        # Run Agent
        stream_text_callback = None
        stream_reasoning_callback = None
        if stream_writer.enabled:
            stream_text_callback = lambda delta: stream_writer.emit("answer_delta", delta)
            stream_reasoning_callback = lambda delta: stream_writer.emit("reasoning_delta", delta)

        block = run_agent_with_session(
            session=session,
            user_message=user_message,
            model=model,
            files=image_files,
            web_search=web_search,
            verbose=True,
            extra_system_message=extra_system_message,
            block_id=job_id,
            stream_text_callback=stream_text_callback,
            stream_reasoning_callback=stream_reasoning_callback,
            # When drilling down, the new block should live only under the parent (tree),
            # not duplicated as a new root-level block.
            persist_block=not bool(parent_block_id),
        )
        
        # Handle subblock attachment metadata after agent response
        if parent_block_id:
            block.metadata["parent_block_id"] = parent_block_id
        if highlight_context:
            block.metadata["highlight_context"] = highlight_context

        # Persist the new content as an append-only event.
        new_messages = session.messages[base_message_count:]
        session_store.append_event(
            session_id=session.id,
            job_id=job_id,
            event_created_at=job_created_at,
            messages=new_messages,
            block=block,
            parent_block_id=parent_block_id,
            action=action,
            model=model,
        )

        # Save session metadata (updated_at, user_profile, system_prompt).
        session_store.save(session)
        owner_user_id = event.get("owner_user_id")
        if not isinstance(owner_user_id, str) or not owner_user_id.strip():
            owner_user_id = str(getattr(session, "user_id", "") or "").strip()
        _persist_user_profile(owner_user_id, session.user_profile)
        
        # Prepare result
        result_data = {
            "success": True,
            "session_id": session.id,
            "block": block.to_dict(),
        }
        if parent_block_id:
            result_data["parent_block_id"] = parent_block_id
        if session.user_profile:
            result_data["user_profile"] = session.user_profile
            
        # Update Job to COMPLETED
        if table:
            table.update_item(
                Key={"id": job_id},
                UpdateExpression="SET #s = :s, #r = :r, #u = :u",
                ExpressionAttributeNames={"#s": "status", "#r": "result", "#u": "updated_at"},
                ExpressionAttributeValues={
                    ":s": "COMPLETED",
                    ":r": json.dumps(result_data), # Store result as JSON string
                    ":u": datetime.utcnow().isoformat()
                }
            )
        generation_usage = block.metadata.get("generation_usage", {})
        tool_results = block.metadata.get("tool_results", [])
        tool_names = []
        if isinstance(tool_results, list):
            for tr in tool_results:
                if isinstance(tr, dict) and tr.get("tool_name"):
                    tool_names.append(str(tr.get("tool_name")))
        _emit_trace_event(
            "async_job_completed",
            job_id=job_id,
            session_id=session.id,
            owner_user_id=owner_user_id,
            status="COMPLETED",
            action=action,
            model=str(block.metadata.get("model") or model or ""),
            duration_ms=int((time.time() - started_at) * 1000),
            response_kind=str(block.metadata.get("response_kind") or ""),
            content_chars=len(str(block.content or "")),
            generation_llm_calls=int(block.metadata.get("generation_llm_calls", 0) or 0),
            generation_usage=generation_usage if isinstance(generation_usage, dict) else {},
            tool_names=tool_names,
        )
        stream_writer.emit("done")
            
    except Exception as e:
        traceback.print_exc()
        error_msg = str(e)
        _emit_trace_event(
            "async_job_failed",
            job_id=job_id,
            session_id=session_id,
            owner_user_id=owner_user_id,
            status="FAILED",
            action=action,
            model=model,
            duration_ms=int((time.time() - started_at) * 1000),
            error=error_msg,
        )
        stream_writer.emit("error", error_msg)
        if table:
            table.update_item(
                Key={"id": job_id},
                UpdateExpression="SET #s = :s, #e = :e, #u = :u",
                ExpressionAttributeNames={"#s": "status", "#e": "error", "#u": "updated_at"},
                ExpressionAttributeValues={
                    ":s": "FAILED",
                    ":e": error_msg,
                    ':u': datetime.utcnow().isoformat()
                }
            )


def _load_authorized_job_item(job_id: str, auth_user: AuthenticatedUser):
    if not job_id:
        return None, create_response(400, {"error": "Missing job_id"})

    table = get_jobs_table()
    if not table:
        return None, create_response(500, {"error": "Jobs table not configured"})

    try:
        item = table.get_item(Key={"id": job_id}).get("Item")
    except Exception as e:
        return None, create_response(500, {"error": str(e)})

    if not item:
        return None, create_response(404, {"error": "Job not found"})

    owner_user_id = str(item.get("owner_user_id") or "").strip()
    if owner_user_id and owner_user_id != auth_user.user_id:
        return None, create_response(403, {"error": "Forbidden: Job does not belong to user"})

    # Backward compatibility with older rows that predate owner_user_id.
    if not owner_user_id:
        session_id = str(item.get("session_id") or "").strip()
        if session_id:
            session = session_store.get(session_id)
            if not session:
                return None, create_response(404, {"error": "Session not found for job"})
            ownership_error = _enforce_session_owner(session, auth_user)
            if ownership_error:
                return None, ownership_error

    return item, None


def _query_job_events(job_id: str, after: str | None, limit: int):
    events_table = get_job_events_table()
    if not events_table:
        return []
    if Key is None:
        # CI route-validation may monkeypatch boto3 with a bare module; in that context
        # this endpoint is not exercised, so safely return no events.
        return []

    key_expr = Key("job_id").eq(job_id)
    normalized_after = str(after or "").strip()
    if normalized_after:
        key_expr = key_expr & Key("event_id").gt(normalized_after)

    response = events_table.query(
        KeyConditionExpression=key_expr,
        ScanIndexForward=True,
        Limit=limit,
    )
    items = response.get("Items") or []
    if isinstance(items, list):
        return items
    return []


def handle_get_job(event):
    """
    Get job status and result.
    GET /jobs/{job_id}
    """
    path_params = event.get("pathParameters") or {}
    job_id = path_params.get("job_id")
    auth_user = _get_authenticated_user(event)
    item, error_response = _load_authorized_job_item(job_id, auth_user)
    if error_response:
        return error_response

    # Parse result if it's a string
    result = item.get("result")
    if result and isinstance(result, str):
        try:
            result = json.loads(result)
        except Exception:
            pass

    return create_response(200, {
        "job_id": job_id,
        "status": item.get("status"),
        "created_at": item.get("created_at"),
        "updated_at": item.get("updated_at"),
        "result": result,
        "error": item.get("error")
    })


def handle_get_job_events(event):
    """
    Incremental event stream endpoint for async jobs.

    GET /jobs/{job_id}/events?after=<cursor>&limit=100&wait_ms=25000
    """
    if not _is_job_event_streaming_enabled():
        return create_response(503, {"error": "Job event streaming is disabled"})

    if not get_job_events_table():
        return create_response(503, {"error": "Job events table not configured"})

    path_params = event.get("pathParameters") or {}
    job_id = path_params.get("job_id")
    auth_user = _get_authenticated_user(event)
    job_item, error_response = _load_authorized_job_item(job_id, auth_user)
    if error_response:
        return error_response

    params = event.get("queryStringParameters") or {}
    after = str(params.get("after") or "").strip() or None
    limit = _parse_bounded_int(
        params.get("limit"),
        default=_DEFAULT_JOB_EVENT_LIMIT,
        minimum=1,
        maximum=_MAX_JOB_EVENT_LIMIT,
    )
    wait_ms = _parse_bounded_int(
        params.get("wait_ms"),
        default=_DEFAULT_JOB_EVENT_WAIT_MS,
        minimum=0,
        maximum=_MAX_JOB_EVENT_WAIT_MS,
    )

    started = time.time()
    events = []
    status = str(job_item.get("status") or "")

    while True:
        events = _query_job_events(job_id, after, limit)
        if events:
            break

        status = str(job_item.get("status") or "")
        if status.upper() in {"COMPLETED", "FAILED"}:
            break

        elapsed_ms = int((time.time() - started) * 1000)
        if elapsed_ms >= wait_ms:
            break

        sleep_seconds = min(
            _JOB_EVENT_POLL_SLEEP_SECONDS,
            max(0.01, (wait_ms - elapsed_ms) / 1000.0),
        )
        time.sleep(sleep_seconds)

        refreshed_item, error_response = _load_authorized_job_item(job_id, auth_user)
        if error_response:
            return error_response
        job_item = refreshed_item

    # Refresh status once more so "done" reflects final job state even with no events.
    refreshed_item, error_response = _load_authorized_job_item(job_id, auth_user)
    if error_response:
        return error_response
    job_item = refreshed_item
    status = str(job_item.get("status") or "")

    normalized_events = []
    next_cursor = after
    done_by_event = False
    for item in events:
        event_id = str(item.get("event_id") or "")
        event_type = str(item.get("type") or "")
        entry = {
            "id": event_id,
            "type": event_type,
            "created_at": item.get("created_at"),
        }
        if isinstance(item.get("delta"), str):
            entry["delta"] = item.get("delta")
        normalized_events.append(entry)
        if event_id:
            next_cursor = event_id
        if event_type in {"done", "error"}:
            done_by_event = True

    done = status.upper() in {"COMPLETED", "FAILED"} or done_by_event

    return create_response(200, {
        "success": True,
        "job_id": job_id,
        "events": normalized_events,
        "next_cursor": next_cursor,
        "done": done,
        "status": status,
    })


def handle_feedback(event):
    """POST /feedback — save thumbs up/down feedback for a response."""
    try:
        auth_user = _get_authenticated_user(event)
        body = json.loads(event.get("body") or "{}")

        session_id = body.get("session_id", "").strip()
        block_id = body.get("block_id", "").strip()
        message_id = body.get("message_id", "").strip()
        vote = body.get("vote", "").strip()
        content_snippet = body.get("content_snippet", "")[:200]

        if vote not in ("up", "down"):
            return create_response(400, {"error": "vote must be 'up' or 'down'"})
        if not session_id and not block_id and not message_id:
            return create_response(400, {"error": "At least one of session_id, block_id, or message_id is required"})

        table = get_feedback_table()
        if not table:
            return create_response(500, {"error": "Feedback storage not configured"})

        feedback_id = str(uuid.uuid4())
        now = datetime.utcnow().isoformat()

        item = {
            "id": feedback_id,
            "user_id": auth_user.user_id,
            "vote": vote,
            "created_at": now,
        }
        if session_id:
            item["session_id"] = session_id
        if block_id:
            item["block_id"] = block_id
        if message_id:
            item["message_id"] = message_id
        if content_snippet:
            item["content_snippet"] = content_snippet

        table.put_item(Item=item)

        return create_response(200, {"success": True, "feedback_id": feedback_id})
    except Exception as e:
        logger.exception("Failed to save feedback")
        return create_response(500, {"error": str(e)})


def handler(event, context):
    """
    Main Lambda handler - routes requests to appropriate handlers.
    """
    # Check for Async Job Payload (Self-Invocation)
    if event.get("async_job"):
        print("Received async job event")
        process_async_job(event)
        return
        
    # Handle CORS preflight
    if event.get("httpMethod") == "OPTIONS":
        return create_response(200, "")

    path = event.get("path", "/")
    method = event.get("httpMethod", "GET")
    resource = event.get("resource", path)

    # Public route used by marketing/landing pages.
    if path == "/waitlist" and method == "POST":
        return handle_waitlist_signup(event)

    # Public share link read supports unauthenticated preview and authenticated full access.
    if resource == "/session/shares/{token}" and method == "GET":
        return handle_get_session_share(event)

    auth_user, auth_error = authenticate_request(event)
    if auth_error:
        return auth_error
    event["_auth_user"] = auth_user

    beta_error = _enforce_beta_access(event)
    if beta_error:
        return beta_error

    # Route requests
    if path == "/health" or path == "/":
        return handle_health(event)
    elif path == "/chat" and method == "POST":
        return handle_chat(event)
    elif path == "/continue" and method == "POST":
        return handle_continue(event)
    elif resource == "/jobs/{job_id}/events" and method == "GET":
        return handle_get_job_events(event)
    elif resource == "/jobs/{job_id}" and method == "GET":
        return handle_get_job(event)
    elif path == "/sessions" and method == "GET":
        return handle_list_sessions(event)
    elif path == "/session" and method == "GET":
        return handle_session(event)
    elif path == "/session" and method == "PUT":
        return handle_update_session(event)
    elif path == "/session" and method == "DELETE":
        return handle_delete_session(event)
    elif path == "/session/shares" and method == "POST":
        return handle_create_session_share(event)
    elif path == "/session/shares" and method == "GET":
        return handle_list_session_shares(event)
    elif resource == "/session/shares/{token}" and method == "DELETE":
        return handle_delete_session_share(event)
    elif path == "/memory" and method == "GET":
        return handle_get_memory(event)
    elif path == "/memory" and method == "DELETE":
        return handle_clear_memory(event)
    elif path == "/feedback" and method == "POST":
        return handle_feedback(event)
    elif path == "/access" and method == "GET":
        return handle_get_access(event)
    elif path == "/invites/redeem" and method == "POST":
        return handle_redeem_invite(event)
    elif path == "/images":
        return handle_search_images(event)
    elif path == "/tools" and method == "GET":
        return handle_tools(event)
    else:
        return create_response(404, {
            "error": f"Not found: {method} {path}",
        })


# For local testing
if __name__ == "__main__":
    print("Testing /chat endpoint...")
    chat_event = {
        "httpMethod": "POST",
        "path": "/chat",
        "body": json.dumps({
            "question": "Find me images of pandas"
        })
    }
    result = handler(chat_event, None)
    response_body = json.loads(result["body"])
    print(json.dumps(response_body, indent=2))
    
    if response_body.get("success"):
        session_id = response_body.get("session_id")
        print(f"\nTesting /continue endpoint with session: {session_id}...")
        continue_event = {
            "httpMethod": "POST",
            "path": "/continue",
            "body": json.dumps({
                "session_id": session_id,
                "question": "Show me more images of red pandas"
            })
        }
        result = handler(continue_event, None)
        print(json.dumps(json.loads(result["body"]), indent=2))
