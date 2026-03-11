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
- PUT /memory - Save persisted user memory/profile fields
- DELETE /memory - Clear persisted user memory/profile
- GET /health - Health check
- GET /tools - List available tools
- GET/POST /images - Search for images
"""

import base64
import hashlib
import html
import io
import json
import logging
import math
import mimetypes
import os
import re
import time
import traceback
import uuid
import zipfile
import zlib
from dataclasses import dataclass, field
from decimal import Decimal
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import unquote, urlparse

from botocore.exceptions import ClientError

class _Boto3CompatStub:
    """Minimal boto3-compatible stub used only when boto3 is unavailable."""

    def client(self, *_args, **_kwargs):
        raise ImportError("boto3 is required for AWS client operations")

    def resource(self, *_args, **_kwargs):
        raise ImportError("boto3 is required for AWS resource operations")


try:
    import boto3
    from boto3.dynamodb.conditions import Key
except ImportError:
    boto3 = _Boto3CompatStub()
    # fallback for mocked boto3 in CI route checks
    Key = None

from agent import run_agent_with_session, execute_tool, TOOLS  # noqa: E402
from llm_client import (  # noqa: E402
    LLMError,
    llm_chat,
    openai_add_files_to_vector_store,
    openai_chat,
    openai_create_vector_store,
    openai_upload_file,
    openai_wait_for_vector_store_files,
)
from models import session_store, user_store  # noqa: E402
from math_anim import wait_for_background_animations  # noqa: E402

from tutor_prompts import (  # noqa: E402
    get_component_edit_system_prompt,
    get_system_prompt_from_profile,
    get_subblock_system_prompt,
    get_threaded_response_system_prompt,
    validate_profile,
)
from aws_clients import get_aws_client, get_aws_resource  # noqa: E402

logger = logging.getLogger(__name__)

def _now_us_eastern():
    try:
        import zoneinfo
        return datetime.now(zoneinfo.ZoneInfo("America/New_York"))
    except Exception:
        # Fallback to simple fixed offset if tzdata is missing or zoneinfo fails
        return datetime.now(timezone(timedelta(hours=-5)))

# Internal globals for lazy initialization
_lambda_client = None
_jobs_table = None
_job_events_table = None
_firebase_app = None
_invites_table = None
_waitlist_table = None
_session_shares_table = None
_upload_prep_table = None
_frontend_events_table = None
_users_table = None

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

_DEFAULT_ALLOWED_ORIGINS = {
    "http://localhost:3000",
    "http://localhost:5173",
    "https://d3qsqv0u3opa26.cloudfront.net",
    "https://fpai.reunifylabs.com",
}

_DEFAULT_ALLOWED_ORIGIN_SUFFIXES = (
    ".reunifylabs.com",
    ".amplifyapp.com",
    ".vercel.app",
)

# Allowed LLM models that users may select
ALLOWED_MODELS = {"gpt-5.4", "gemini-3.1-pro-preview"}
_ALLOWED_MODEL_PREFIXES = ("gemini-",)


def _is_allowed_model(model_name: str) -> bool:
    normalized = str(model_name or "").strip()
    if not normalized:
        return False
    if normalized in ALLOWED_MODELS:
        return True
    lowered = normalized.lower()
    return any(lowered.startswith(prefix) for prefix in _ALLOWED_MODEL_PREFIXES)


def _allowed_model_hints() -> List[str]:
    hints = sorted(ALLOWED_MODELS)
    hints.extend([f"{prefix}*" for prefix in _ALLOWED_MODEL_PREFIXES])
    return hints

# Maximum length of the question/message field (characters)
_MAX_QUESTION_CHARS = 100000
_MAX_COMPONENT_EDIT_INSTRUCTION_CHARS = 2000
_MAX_COMPONENT_EDIT_FIELD_CHARS = 160
_MAX_COMPONENT_EDIT_DATA_CHARS = 12000
_MAX_COMPONENT_EDIT_SELECTION_TEXT_CHARS = 8000
_MAX_COMPONENT_EDIT_FULL_BLOCK_CONTENT_CHARS = 16000
_MAX_COMPONENT_EDIT_FULL_BLOCK_STRUCTURED_CHARS = 12000
_MAX_COMPONENT_EDIT_LOCAL_CONTEXT_CHARS = 600
_MAX_COMPONENT_ANALYSIS_INSTRUCTION_CHARS = 2000
_MAX_COMPONENT_ANALYSIS_DATA_CHARS = 12000
_MAX_ITEM_CHANGE_RECORDS = 1000

# Module-level CORS origin for the current request (safe: Lambda = 1 request per instance)
_current_cors_origin = ""

_TEXT_ATTACHMENT_EXTENSIONS = {
    "txt",
    "md",
    "json",
    "js",
    "ts",
    "jsx",
    "tsx",
    "py",
    "python",
    "html",
    "css",
    "java",
    "c",
    "cpp",
    "h",
    "hpp",
    "xml",
    "yaml",
    "yml",
    "toml",
    "csv",
    "sql",
    "sh",
}

_TEXT_ATTACHMENT_MIME_TYPES = {
    "text/plain",
    "text/markdown",
    "application/json",
    "text/javascript",
    "text/html",
    "text/css",
    "text/x-python",
    "text/x-java-source",
    "text/x-c",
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
_MAX_IMAGE_BYTES = 50 * 1024 * 1024
_MAX_FILE_BYTES = 500 * 1024 * 1024
_DEFAULT_MAX_USER_STORAGE_BYTES = 5 * 1024 * 1024 * 1024
_DOC_PREVIEW_MAX_CHARS = 1200
_DOC_PREVIEW_DOWNLOAD_BYTES = 2 * 1024 * 1024
_MAX_DOCUMENTS_LIST_LIMIT = 200
_MAX_DOCUMENTS_SESSION_SCAN = 500
_SUBBLOCK_CONTEXT_SUMMARY_INPUT_MAX_CHARS = 8000
_SUBBLOCK_CONTEXT_SUMMARY_OUTPUT_MAX_CHARS = 1200
_SUBBLOCK_CONTEXT_FALLBACK_MAX_CHARS = 800
_SUBBLOCK_CONTEXT_TABLE_ANALYSIS_MAX_CHARS = 6000  # Raw content for "Analyze table" (preserves structure)
_SUBBLOCK_CONTEXT_SUMMARY_MODEL = "gpt-5-mini"
_UPLOAD_PREP_TTL_SECONDS = 24 * 60 * 60
_UPLOAD_PREP_MAX_FILES = 12
_UPLOAD_PREP_CLEANUP_BATCH_LIMIT = 100
_STORAGE_RESERVATION_STATUS_RESERVED = "reserved"
_STORAGE_RESERVATION_STATUS_COMMITTED = "committed"
_STORAGE_RESERVATION_STATUS_RELEASED = "released"
_DOCUMENT_TOMBSTONE_KIND = "document_tombstone"
_DOCUMENT_TOMBSTONE_STATUS_DELETING = "deleting"
_DOCUMENT_TOMBSTONE_STATUS_DELETED = "deleted"
_DOCUMENT_TOMBSTONE_STATUS_DELETE_FAILED = "delete_failed"
_FRONTEND_EVENTS_MAX_BATCH = 50
_FRONTEND_EVENTS_MAX_BODY_BYTES = 256 * 1024
_FRONTEND_EVENTS_RETENTION_SECONDS = 30 * 24 * 60 * 60
_FRONTEND_EVENTS_MAX_PAGE_PATH = 300
_FRONTEND_EVENTS_MAX_SURFACE = 64
_FRONTEND_EVENTS_MAX_SESSION_ID = 96
_FRONTEND_EVENTS_MAX_JOB_ID = 96
_FRONTEND_EVENTS_MAX_OUTCOME = 24
_FRONTEND_EVENTS_MAX_MODEL = 80
_FRONTEND_EVENTS_MAX_PROPS = 24
_FRONTEND_EVENTS_MAX_PROP_KEY_LEN = 64
_FRONTEND_EVENTS_MAX_PROP_STR_VALUE_LEN = 400
_FRONTEND_EVENTS_ALLOWED_NAMES = {
    "navigation.page_view",
    "chat.send_started",
    "chat.send_succeeded",
    "chat.send_failed",
    "upload.presign_requested",
    "upload.put_succeeded",
    "upload.put_failed",
    "session.created",
    "session.renamed",
    "session.deleted",
    "session.share_link_created",
    "session.share_link_copied",
    "feedback.submitted",
    "auth.session_expired",
}

def get_lambda_client():
    global _lambda_client
    if _lambda_client is None:
        _lambda_client = get_aws_client("lambda")
    return _lambda_client

def get_jobs_table():
    global _jobs_table
    if _jobs_table is None:
        table_name = os.getenv("JOBS_TABLE")
        if table_name:
            try:
                _dynamodb = get_aws_resource("dynamodb")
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
                _dynamodb = get_aws_resource("dynamodb")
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
_SHARE_READ_RATE_LIMIT_MAX_TRACKED_KEYS = 2000
_SHARE_READ_RATE_LIMIT_TARGET_KEYS = 1500
_share_read_access_log: Dict[str, List[float]] = {}


def _normalize_origin(value: str) -> str:
    candidate = str(value or "").strip()
    if not candidate:
        return ""
    try:
        parsed = urlparse(candidate)
        scheme = (parsed.scheme or "").lower()
        host = (parsed.hostname or "").lower()
        if scheme not in {"http", "https"} or not host:
            return ""
        if parsed.path not in {"", "/"} or parsed.params or parsed.query or parsed.fragment:
            return ""
        port = parsed.port
    except Exception:
        return ""

    if port is None:
        return f"{scheme}://{host}"
    if (scheme == "http" and port == 80) or (scheme == "https" and port == 443):
        return f"{scheme}://{host}"
    return f"{scheme}://{host}:{port}"


def _parse_origin_values(raw: str) -> List[str]:
    value = str(raw or "").strip()
    if not value:
        return []
    try:
        parsed = json.loads(value)
        if isinstance(parsed, list):
            candidates = [str(item or "").strip() for item in parsed]
        elif isinstance(parsed, str):
            candidates = [chunk.strip() for chunk in parsed.split(",")]
        else:
            candidates = []
    except Exception:
        candidates = [chunk.strip() for chunk in value.split(",")]

    normalized: List[str] = []
    for candidate in candidates:
        origin = _normalize_origin(candidate)
        if origin and origin not in normalized:
            normalized.append(origin)
    return normalized


def _load_allowed_origins() -> set[str]:
    configured = _parse_origin_values(os.getenv("ALLOWED_ORIGINS", ""))
    if configured:
        return set(configured)
    return set(_DEFAULT_ALLOWED_ORIGINS)


def _load_allowed_origin_suffixes() -> Tuple[str, ...]:
    raw = str(os.getenv("ALLOWED_ORIGIN_SUFFIXES") or "").strip()
    if not raw:
        return _DEFAULT_ALLOWED_ORIGIN_SUFFIXES
    suffixes = [chunk.strip().lower() for chunk in raw.split(",") if chunk.strip()]
    normalized = []
    for suffix in suffixes:
        value = suffix if suffix.startswith(".") else f".{suffix}"
        if value not in normalized:
            normalized.append(value)
    return tuple(normalized) if normalized else _DEFAULT_ALLOWED_ORIGIN_SUFFIXES


def _normalize_public_base_url(value: str) -> str:
    candidate = str(value or "").strip()
    if not candidate:
        return ""
    try:
        parsed = urlparse(candidate)
        scheme = (parsed.scheme or "").lower()
        host = (parsed.hostname or "").lower()
        if scheme not in {"http", "https"} or not host:
            return ""
        port = parsed.port
        path = str(parsed.path or "").strip().rstrip("/")
    except Exception:
        return ""

    if port is None:
        netloc = host
    elif (scheme == "http" and port == 80) or (scheme == "https" and port == 443):
        netloc = host
    else:
        netloc = f"{host}:{port}"
    return f"{scheme}://{netloc}{path}"


ALLOWED_ORIGINS = _load_allowed_origins()
_ALLOWED_ORIGIN_SUFFIXES = _load_allowed_origin_suffixes()
SHARE_PUBLIC_BASE_URL = _normalize_public_base_url(
    os.getenv("SHARE_PUBLIC_BASE_URL") or os.getenv("APP_PUBLIC_BASE_URL") or ""
)

def get_feedback_table():
    global _feedback_table
    if _feedback_table is None:
        table_name = os.getenv("FEEDBACK_TABLE")
        if table_name:
            try:
                _dynamodb = get_aws_resource("dynamodb")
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
                _dynamodb = get_aws_resource("dynamodb")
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
                _dynamodb = get_aws_resource("dynamodb")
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
                _dynamodb = get_aws_resource("dynamodb")
                _session_shares_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize session shares table: {e}")
    return _session_shares_table


def get_upload_prep_table():
    global _upload_prep_table
    if _upload_prep_table is None:
        table_name = os.getenv("UPLOAD_PREP_TABLE")
        if table_name:
            try:
                _dynamodb = get_aws_resource("dynamodb")
                _upload_prep_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize upload prep table: {e}")
    return _upload_prep_table


def get_frontend_events_table():
    global _frontend_events_table
    if _frontend_events_table is None:
        table_name = os.getenv("FRONTEND_EVENTS_TABLE")
        if table_name:
            try:
                _dynamodb = get_aws_resource("dynamodb")
                _frontend_events_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize frontend events table: {e}")
    return _frontend_events_table


def get_users_table():
    global _users_table
    if _users_table is None:
        table_name = os.getenv("USERS_TABLE")
        if table_name:
            try:
                _dynamodb = get_aws_resource("dynamodb")
                _users_table = _dynamodb.Table(table_name)
            except Exception as e:
                print(f"Warning: Failed to initialize users table: {e}")
    return _users_table


@dataclass
class AuthenticatedUser:
    user_id: str
    email: str = ""
    claims: Dict[str, Any] = field(default_factory=dict)


def _auth_required() -> bool:
    # Defaults to secure behavior. Tests can disable via AUTH_REQUIRED=false.
    return str(os.getenv("AUTH_REQUIRED", "true")).strip().lower() not in _FALSEY_ENV_VALUES


def _local_dev_mode_enabled() -> bool:
    return str(os.getenv("LOCAL_DEV_MODE", "false")).strip().lower() not in _FALSEY_ENV_VALUES


def _local_sync_jobs_enabled() -> bool:
    if not _local_dev_mode_enabled():
        return False
    return str(os.getenv("LOCAL_SYNC_JOBS", "false")).strip().lower() not in _FALSEY_ENV_VALUES


def _beta_gate_enabled() -> bool:
    # Beta access requirements are disabled globally.
    return False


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
    # Beta gate is intentionally disabled; authenticated users can access all routes.
    return None


def _check_and_reset_token_usage(user) -> int:
    # Helper to calculate and optionally reset the daily token tally
    now_est = _now_us_eastern()
    current_date_str = now_est.strftime("%Y-%m-%d")
    
    if getattr(user, "metadata", None) is None:
        user.metadata = {}
        
    last_reset_date = user.metadata.get("token_reset_date", "")
    tokens_used = int(user.metadata.get("total_tokens_used", 0))
    
    # If the day has changed (it's a new 12am EST cycle), reset
    if last_reset_date != current_date_str:
        tokens_used = 0
        user.metadata["total_tokens_used"] = 0
        user.metadata["token_reset_date"] = current_date_str
        # Note: the caller should save `user` if they want the reset to persist immediately
        
    return tokens_used


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except Exception:
        return int(default)


def _storage_limit_bytes() -> int:
    raw = os.environ.get("MAX_USER_STORAGE_BYTES", str(_DEFAULT_MAX_USER_STORAGE_BYTES))
    limit = _safe_int(raw, _DEFAULT_MAX_USER_STORAGE_BYTES)
    return max(0, limit)


def _storage_usage_payload(*, used_bytes: int, reserved_bytes: int, limit_bytes: int) -> Dict[str, int]:
    used = max(0, _safe_int(used_bytes, 0))
    reserved = max(0, _safe_int(reserved_bytes, 0))
    limit = max(0, _safe_int(limit_bytes, 0))
    available = max(0, limit - used - reserved) if limit > 0 else 0
    return {
        "used_bytes": used,
        "reserved_bytes": reserved,
        "limit_bytes": limit,
        "available_bytes": available,
    }


def _storage_reservation_upload_id(user_id: str, *, s3_bucket: str, s3_key: str) -> str:
    raw = "|".join(
        [
            str(user_id or "").strip(),
            str(s3_bucket or "").strip(),
            str(s3_key or "").strip(),
        ]
    )
    return "resv_" + hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _document_tombstone_upload_id(user_id: str, *, s3_bucket: str, s3_key: str) -> str:
    raw = "|".join(
        [
            str(user_id or "").strip(),
            str(s3_bucket or "").strip(),
            str(s3_key or "").strip(),
        ]
    )
    return "docdel_" + hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _get_document_tombstone(user_id: str, *, s3_bucket: str, s3_key: str) -> Dict[str, Any]:
    normalized_user = str(user_id or "").strip()
    normalized_bucket = str(s3_bucket or "").strip()
    normalized_key = str(s3_key or "").strip()
    if not normalized_user or not normalized_bucket or not normalized_key:
        return {}

    table = get_upload_prep_table()
    if not table:
        return {}

    upload_id = _document_tombstone_upload_id(
        normalized_user,
        s3_bucket=normalized_bucket,
        s3_key=normalized_key,
    )
    try:
        item = table.get_item(Key={"upload_id": upload_id}).get("Item") or {}
    except Exception:
        return {}
    if not isinstance(item, dict) or not item:
        return {}
    if str(item.get("kind") or "").strip().lower() != _DOCUMENT_TOMBSTONE_KIND:
        return {}
    if str(item.get("owner_user_id") or "").strip() != normalized_user:
        return {}
    return item


def _is_document_tombstoned(user_id: str, *, s3_bucket: str, s3_key: str) -> bool:
    item = _get_document_tombstone(user_id, s3_bucket=s3_bucket, s3_key=s3_key)
    status = str(item.get("status") or "").strip().lower()
    return status == _DOCUMENT_TOMBSTONE_STATUS_DELETED


def _sum_user_upload_bytes(user_id: str) -> int:
    bucket_name = os.getenv("ASSETS_BUCKET")
    normalized_user = str(user_id or "").strip()
    if not bucket_name or not normalized_user:
        return 0

    prefix = f"uploads/{normalized_user}/"
    s3_client = get_aws_client("s3")
    continuation_token = None
    total_bytes = 0

    while True:
        kwargs: Dict[str, Any] = {
            "Bucket": bucket_name,
            "Prefix": prefix,
            "MaxKeys": 1000,
        }
        if continuation_token:
            kwargs["ContinuationToken"] = continuation_token
        try:
            response = s3_client.list_objects_v2(**kwargs)
        except Exception:
            break
        if not isinstance(response, dict):
            break

        contents = response.get("Contents")
        if isinstance(contents, list):
            for item in contents:
                if isinstance(item, dict):
                    total_bytes += max(0, _safe_int(item.get("Size"), 0))

        if not response.get("IsTruncated"):
            break
        continuation_token = response.get("NextContinuationToken")
        if not continuation_token:
            break

    return max(0, total_bytes)


def _load_user_storage_snapshot(user_id: str) -> Dict[str, int]:
    normalized_user = str(user_id or "").strip()
    if not normalized_user:
        return _storage_usage_payload(used_bytes=0, reserved_bytes=0, limit_bytes=_storage_limit_bytes())

    try:
        user = user_store.get(normalized_user)
    except Exception:
        user = None
    used = _safe_int(getattr(user, "storage_bytes_used", 0), 0) if user else 0
    reserved = _safe_int(getattr(user, "storage_bytes_reserved", 0), 0) if user else 0
    return _storage_usage_payload(
        used_bytes=used,
        reserved_bytes=reserved,
        limit_bytes=_storage_limit_bytes(),
    )


def _ensure_user_storage_backfilled(user_id: str) -> Dict[str, int]:
    normalized_user = str(user_id or "").strip()
    if not normalized_user:
        return _storage_usage_payload(used_bytes=0, reserved_bytes=0, limit_bytes=_storage_limit_bytes())

    now_iso = datetime.utcnow().isoformat()

    try:
        existing_user = user_store.get(normalized_user)
    except Exception:
        existing_user = None

    if not existing_user:
        try:
            existing_user = user_store.create(user_id=normalized_user, metadata={})
        except Exception:
            existing_user = None

    if existing_user and str(getattr(existing_user, "storage_backfilled_at", "") or "").strip():
        return _load_user_storage_snapshot(normalized_user)

    scanned_bytes = _sum_user_upload_bytes(normalized_user)

    users_table = get_users_table()
    if users_table:
        try:
            users_table.update_item(
                Key={"id": normalized_user},
                UpdateExpression=(
                    "SET #used = :used, "
                    "#reserved = if_not_exists(#reserved, :zero), "
                    "#backfilled = :backfilled, "
                    "#updated = :updated"
                ),
                ConditionExpression="attribute_not_exists(#backfilled)",
                ExpressionAttributeNames={
                    "#used": "storage_bytes_used",
                    "#reserved": "storage_bytes_reserved",
                    "#backfilled": "storage_backfilled_at",
                    "#updated": "updated_at",
                },
                ExpressionAttributeValues={
                    ":used": scanned_bytes,
                    ":zero": 0,
                    ":backfilled": now_iso,
                    ":updated": now_iso,
                },
            )
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code") or "")
            if code != "ConditionalCheckFailedException":
                logger.warning("Storage backfill update failed for user %s: %s", normalized_user, exc)
    elif existing_user:
        existing_user.storage_bytes_used = scanned_bytes
        existing_user.storage_bytes_reserved = max(0, _safe_int(getattr(existing_user, "storage_bytes_reserved", 0), 0))
        existing_user.storage_backfilled_at = now_iso
        try:
            user_store.save(existing_user)
        except Exception:
            pass

    return _load_user_storage_snapshot(normalized_user)


def _reserve_storage_quota_atomic(
    user_id: str,
    *,
    requested_bytes: int,
    _retry_init: bool = True,
) -> Tuple[bool, Dict[str, int]]:
    normalized_user = str(user_id or "").strip()
    reserve_bytes = max(0, _safe_int(requested_bytes, 0))
    if not normalized_user or reserve_bytes <= 0:
        snapshot = _load_user_storage_snapshot(normalized_user)
        return False, snapshot

    _ensure_user_storage_backfilled(normalized_user)
    limit = _storage_limit_bytes()
    users_table = get_users_table()
    now_iso = datetime.utcnow().isoformat()

    if users_table:
        try:
            users_table.update_item(
                Key={"id": normalized_user},
                UpdateExpression=(
                    "SET #reserved = #reserved + :reserve, "
                    "#updated = :updated"
                ),
                ConditionExpression="#used + #reserved + :reserve <= :limit",
                ExpressionAttributeNames={
                    "#used": "storage_bytes_used",
                    "#reserved": "storage_bytes_reserved",
                    "#updated": "updated_at",
                },
                ExpressionAttributeValues={
                    ":reserve": reserve_bytes,
                    ":limit": limit,
                    ":updated": now_iso,
                },
            )
            return True, _load_user_storage_snapshot(normalized_user)
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code") or "")
            if code == "ValidationException" and _retry_init:
                try:
                    users_table.update_item(
                        Key={"id": normalized_user},
                        UpdateExpression=(
                            "SET #used = if_not_exists(#used, :zero), "
                            "#reserved = if_not_exists(#reserved, :zero), "
                            "#updated = :updated"
                        ),
                        ExpressionAttributeNames={
                            "#used": "storage_bytes_used",
                            "#reserved": "storage_bytes_reserved",
                            "#updated": "updated_at",
                        },
                        ExpressionAttributeValues={
                            ":zero": 0,
                            ":updated": now_iso,
                        },
                    )
                except Exception:
                    pass
                return _reserve_storage_quota_atomic(
                    normalized_user,
                    requested_bytes=reserve_bytes,
                    _retry_init=False,
                )
            if code == "ConditionalCheckFailedException":
                return False, _load_user_storage_snapshot(normalized_user)
            logger.warning("Storage reserve failed for user %s: %s", normalized_user, exc)
            return False, _load_user_storage_snapshot(normalized_user)
        except Exception:
            return False, _load_user_storage_snapshot(normalized_user)

    try:
        user = user_store.get(normalized_user)
        if not user:
            user = user_store.create(user_id=normalized_user, metadata={})
        used = max(0, _safe_int(getattr(user, "storage_bytes_used", 0), 0))
        reserved = max(0, _safe_int(getattr(user, "storage_bytes_reserved", 0), 0))
        if used + reserved + reserve_bytes > limit:
            return False, _load_user_storage_snapshot(normalized_user)
        user.storage_bytes_reserved = reserved + reserve_bytes
        user.storage_backfilled_at = str(getattr(user, "storage_backfilled_at", "") or "").strip() or now_iso
        user_store.save(user)
        return True, _load_user_storage_snapshot(normalized_user)
    except Exception:
        return False, _load_user_storage_snapshot(normalized_user)


def _record_storage_reservation(
    user_id: str,
    *,
    s3_bucket: str,
    s3_key: str,
    reserved_bytes: int,
) -> str:
    normalized_user = str(user_id or "").strip()
    if not normalized_user or not s3_bucket or not s3_key:
        return ""

    reservation_id = _storage_reservation_upload_id(
        normalized_user,
        s3_bucket=s3_bucket,
        s3_key=s3_key,
    )
    table = get_upload_prep_table()
    if not table:
        return reservation_id

    now_iso = datetime.utcnow().isoformat()
    expires_at = int(time.time()) + _UPLOAD_PREP_TTL_SECONDS
    item = {
        "upload_id": reservation_id,
        "kind": "storage_reservation",
        "owner_user_id": normalized_user,
        "s3_bucket": str(s3_bucket).strip(),
        "s3_key": str(s3_key).strip(),
        "status": _STORAGE_RESERVATION_STATUS_RESERVED,
        "reserved_size_bytes": max(0, _safe_int(reserved_bytes, 0)),
        "committed_size_bytes": 0,
        "created_at": now_iso,
        "updated_at": now_iso,
        "expires_at": expires_at,
    }
    try:
        table.put_item(Item=item)
    except Exception:
        pass
    return reservation_id


def _commit_reserved_storage_to_used(
    user_id: str,
    *,
    reservation_id: str,
    actual_size_bytes: int,
) -> bool:
    normalized_user = str(user_id or "").strip()
    normalized_reservation = str(reservation_id or "").strip()
    if not normalized_user or not normalized_reservation:
        return False

    table = get_upload_prep_table()
    if not table:
        return False

    row = table.get_item(Key={"upload_id": normalized_reservation}).get("Item") or {}
    status = str(row.get("status") or "").strip().lower()
    if status == _STORAGE_RESERVATION_STATUS_COMMITTED:
        return True
    if status != _STORAGE_RESERVATION_STATUS_RESERVED:
        return False

    reserved_bytes = max(0, _safe_int(row.get("reserved_size_bytes") or row.get("size_bytes"), 0))
    commit_bytes = max(0, _safe_int(actual_size_bytes, 0))
    if reserved_bytes <= 0:
        return False

    now_iso = datetime.utcnow().isoformat()
    expires_at = int(time.time()) + _UPLOAD_PREP_TTL_SECONDS

    try:
        table.update_item(
            Key={"upload_id": normalized_reservation},
            UpdateExpression="SET #status = :committing, #updated_at = :updated",
            ConditionExpression="#status = :reserved",
            ExpressionAttributeNames={
                "#status": "status",
                "#updated_at": "updated_at",
            },
            ExpressionAttributeValues={
                ":reserved": _STORAGE_RESERVATION_STATUS_RESERVED,
                ":committing": "committing",
                ":updated": now_iso,
            },
        )
    except ClientError as exc:
        code = str(exc.response.get("Error", {}).get("Code") or "")
        if code == "ConditionalCheckFailedException":
            current = table.get_item(Key={"upload_id": normalized_reservation}).get("Item") or {}
            return str(current.get("status") or "").strip().lower() == _STORAGE_RESERVATION_STATUS_COMMITTED
        return False

    users_table = get_users_table()
    try:
        if users_table:
            users_table.update_item(
                Key={"id": normalized_user},
                UpdateExpression=(
                    "SET #used = #used + :used_inc, "
                    "#reserved = #reserved - :reserved_dec, "
                    "#updated = :updated"
                ),
                ConditionExpression="#reserved >= :reserved_dec",
                ExpressionAttributeNames={
                    "#used": "storage_bytes_used",
                    "#reserved": "storage_bytes_reserved",
                    "#updated": "updated_at",
                },
                ExpressionAttributeValues={
                    ":used_inc": commit_bytes,
                    ":reserved_dec": reserved_bytes,
                    ":updated": now_iso,
                },
            )
        else:
            user = user_store.get(normalized_user)
            if user:
                current_used = max(0, _safe_int(getattr(user, "storage_bytes_used", 0), 0))
                current_reserved = max(0, _safe_int(getattr(user, "storage_bytes_reserved", 0), 0))
                user.storage_bytes_used = current_used + commit_bytes
                user.storage_bytes_reserved = max(0, current_reserved - reserved_bytes)
                user_store.save(user)
    except Exception:
        try:
            table.update_item(
                Key={"upload_id": normalized_reservation},
                UpdateExpression="SET #status = :reserved, #updated_at = :updated",
                ExpressionAttributeNames={"#status": "status", "#updated_at": "updated_at"},
                ExpressionAttributeValues={":reserved": _STORAGE_RESERVATION_STATUS_RESERVED, ":updated": now_iso},
            )
        except Exception:
            pass
        return False

    try:
        table.update_item(
            Key={"upload_id": normalized_reservation},
            UpdateExpression=(
                "SET #status = :committed_status, "
                "#committed = :committed, "
                "#updated_at = :updated, "
                "#expires_at = :expires"
            ),
            ExpressionAttributeNames={
                "#status": "status",
                "#committed": "committed_size_bytes",
                "#updated_at": "updated_at",
                "#expires_at": "expires_at",
            },
            ExpressionAttributeValues={
                ":committed_status": _STORAGE_RESERVATION_STATUS_COMMITTED,
                ":committed": commit_bytes,
                ":updated": now_iso,
                ":expires": expires_at,
            },
        )
    except Exception:
        # Counters are already updated; best effort to finalize reservation state.
        pass
    return True


def _release_reserved_storage(
    user_id: str,
    *,
    reservation_id: str,
    reserved_size_bytes: int,
) -> bool:
    normalized_user = str(user_id or "").strip()
    normalized_reservation = str(reservation_id or "").strip()
    release_bytes = max(0, _safe_int(reserved_size_bytes, 0))
    if not normalized_user or not normalized_reservation or release_bytes <= 0:
        return False

    table = get_upload_prep_table()
    if not table:
        return False

    now_iso = datetime.utcnow().isoformat()
    try:
        table.update_item(
            Key={"upload_id": normalized_reservation},
            UpdateExpression="SET #status = :releasing, #updated_at = :updated",
            ConditionExpression="#status = :reserved",
            ExpressionAttributeNames={"#status": "status", "#updated_at": "updated_at"},
            ExpressionAttributeValues={
                ":reserved": _STORAGE_RESERVATION_STATUS_RESERVED,
                ":releasing": "releasing",
                ":updated": now_iso,
            },
        )
    except ClientError as exc:
        code = str(exc.response.get("Error", {}).get("Code") or "")
        if code == "ConditionalCheckFailedException":
            return False
        return False

    users_table = get_users_table()
    try:
        if users_table:
            users_table.update_item(
                Key={"id": normalized_user},
                UpdateExpression="SET #reserved = #reserved - :release, #updated = :updated",
                ConditionExpression="#reserved >= :release",
                ExpressionAttributeNames={
                    "#reserved": "storage_bytes_reserved",
                    "#updated": "updated_at",
                },
                ExpressionAttributeValues={
                    ":release": release_bytes,
                    ":updated": now_iso,
                },
            )
        else:
            user = user_store.get(normalized_user)
            if user:
                current_reserved = max(0, _safe_int(getattr(user, "storage_bytes_reserved", 0), 0))
                user.storage_bytes_reserved = max(0, current_reserved - release_bytes)
                user_store.save(user)
    except Exception:
        try:
            table.update_item(
                Key={"upload_id": normalized_reservation},
                UpdateExpression="SET #status = :reserved, #updated_at = :updated",
                ExpressionAttributeNames={"#status": "status", "#updated_at": "updated_at"},
                ExpressionAttributeValues={":reserved": _STORAGE_RESERVATION_STATUS_RESERVED, ":updated": now_iso},
            )
        except Exception:
            pass
        return False

    try:
        table.update_item(
            Key={"upload_id": normalized_reservation},
            UpdateExpression="SET #status = :released, #updated_at = :updated",
            ExpressionAttributeNames={"#status": "status", "#updated_at": "updated_at"},
            ExpressionAttributeValues={
                ":released": _STORAGE_RESERVATION_STATUS_RELEASED,
                ":updated": now_iso,
            },
        )
    except Exception:
        pass
    return True


def _decrement_used_storage(user_id: str, *, used_size_bytes: int) -> bool:
    normalized_user = str(user_id or "").strip()
    decrement_bytes = max(0, _safe_int(used_size_bytes, 0))
    if not normalized_user or decrement_bytes <= 0:
        return False

    now_iso = datetime.utcnow().isoformat()
    users_table = get_users_table()
    if users_table:
        try:
            users_table.update_item(
                Key={"id": normalized_user},
                UpdateExpression="SET #used = #used - :dec, #updated = :updated",
                ConditionExpression="#used >= :dec",
                ExpressionAttributeNames={
                    "#used": "storage_bytes_used",
                    "#updated": "updated_at",
                },
                ExpressionAttributeValues={
                    ":dec": decrement_bytes,
                    ":updated": now_iso,
                },
            )
            return True
        except Exception:
            return False

    try:
        user = user_store.get(normalized_user)
        if not user:
            return False
        current_used = max(0, _safe_int(getattr(user, "storage_bytes_used", 0), 0))
        user.storage_bytes_used = max(0, current_used - decrement_bytes)
        user_store.save(user)
        return True
    except Exception:
        return False


def _enforce_token_quota(event: Dict[str, Any], auth_user: AuthenticatedUser):
    path = event.get("path", "/")
    method = event.get("httpMethod", "GET")
    
    # Only check quota on generation endpoints
    if path not in {"/chat", "/continue"} or method != "POST":
        return None
        
    try:
        user = user_store.get(auth_user.user_id)
    except Exception:
        return None
        
    if not user:
        return None
    
    tokens_used = _check_and_reset_token_usage(user)
    limit = int(os.environ.get("MAX_USER_TOKENS", "5000000"))
    
    # If a reset just happened but isn't saved yet, it'll get saved next time they successfully generate
    
    if limit > 0 and tokens_used >= limit:
        return create_response(429, {
            "success": False,
            "error": "Usage limit exceeded", 
            "message": "You have reached your token quota for this period. Please try again later.",
            "usage": {
                "total_tokens_used": tokens_used,
                "limit": limit,
                "reset_date": user.metadata.get("token_reset_date", "")
            }
        })
    return None


def _resolve_cors_origin(event: Dict[str, Any]) -> str:
    """Validate the request Origin header against the allowlist."""
    origin = _normalize_origin(_get_header(event, "Origin"))
    if not origin:
        return ""
    if origin in ALLOWED_ORIGINS:
        return origin
    host = (urlparse(origin).hostname or "").lower()
    for suffix in _ALLOWED_ORIGIN_SUFFIXES:
        if host == suffix.lstrip(".") or host.endswith(suffix):
            return origin
    return ""


def _enforce_single_active_job(event: Dict[str, Any], auth_user: AuthenticatedUser):
    """Reject request if the user already has a PENDING/PROCESSING job."""
    path = event.get("path", "/")
    method = event.get("httpMethod", "GET")
    if path not in {"/chat", "/continue"} or method != "POST":
        return None

    table = get_jobs_table()
    if not table:
        return None

    try:
        user = user_store.get(auth_user.user_id)
        if not user:
            return None

        active_job_id = str((getattr(user, "metadata", None) or {}).get("active_job_id", "")).strip()
        if not active_job_id:
            return None

        job_item = table.get_item(Key={"id": active_job_id}).get("Item")
        if job_item and str(job_item.get("status", "")).upper() in {"PENDING", "PROCESSING"}:
            return create_response(429, {
                "success": False,
                "error": "You already have a request being processed. Please wait for it to complete.",
                "active_job_id": active_job_id,
            })
        # Job is finished or missing — clear the stale reference
        _clear_active_job(auth_user.user_id)
    except Exception as e:
        logger.warning("Concurrency check failed for user %s: %s", auth_user.user_id, e)
    return None


def _set_active_job(user_id: str, job_id: str):
    """Record the currently active job for a user."""
    if not user_id or not job_id:
        return
    try:
        user = user_store.get(user_id)
        if not user:
            user = user_store.create(user_id=user_id)
        if not isinstance(getattr(user, "metadata", None), dict):
            user.metadata = {}
        user.metadata["active_job_id"] = job_id
        user_store.save(user)
    except Exception as e:
        logger.warning("Failed to set active job for user %s: %s", user_id, e)


def _clear_active_job(user_id: str):
    """Clear the active job reference for a user."""
    if not user_id:
        return
    try:
        user = user_store.get(user_id)
        if user and isinstance(getattr(user, "metadata", None), dict):
            user.metadata.pop("active_job_id", None)
            user_store.save(user)
    except Exception as e:
        logger.warning("Failed to clear active job for user %s: %s", user_id, e)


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


def _file_extension(name: str) -> str:
    value = str(name or "").strip().lower()
    if "." not in value:
        return ""
    return value.rsplit(".", 1)[-1]


def _is_pdf_attachment(name, mime):
    return _file_extension(name) == "pdf" or str(mime or "").strip().lower() == "application/pdf"


def _is_docx_attachment(name, mime):
    normalized_mime = str(mime or "").strip().lower()
    if _file_extension(name) == "docx":
        return True
    return normalized_mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _looks_binary(content_bytes: bytes) -> bool:
    sample = bytes(content_bytes[:4096])
    if not sample:
        return False
    if b"\x00" in sample:
        return True
    text_chars = set(b"\n\r\t\f\b") | set(range(32, 127))
    non_text = sum(1 for byte in sample if byte not in text_chars)
    return (non_text / len(sample)) > 0.30


def _clean_preview_text(value: str, max_chars: int = _DOC_PREVIEW_MAX_CHARS) -> str:
    normalized = re.sub(r"\s+", " ", str(value or "")).strip()
    if len(normalized) <= max_chars:
        return normalized
    clipped = normalized[:max_chars]
    if " " in clipped:
        clipped = clipped.rsplit(" ", 1)[0]
    return clipped.rstrip() + "..."


def _extract_pdf_preview(content_bytes: bytes) -> str:
    snippets: List[str] = []

    def collect(pdf_blob: bytes):
        try:
            decoded = pdf_blob.decode("latin-1", errors="ignore")
        except Exception:
            return
        matches = re.findall(r"\(([^()]*)\)\s*T[Jj]", decoded)
        for raw in matches[:400]:
            cleaned = (
                raw.replace("\\n", " ")
                .replace("\\r", " ")
                .replace("\\t", " ")
            )
            cleaned = re.sub(r"\\([()\\])", r"\1", cleaned)
            cleaned = cleaned.strip()
            if cleaned:
                snippets.append(cleaned)

    collect(content_bytes)
    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", content_bytes, flags=re.DOTALL):
        stream_bytes = match.group(1)
        collect(stream_bytes)
        for wbits in (zlib.MAX_WBITS, -zlib.MAX_WBITS):
            try:
                inflated = zlib.decompress(stream_bytes, wbits)
            except Exception:
                continue
            collect(inflated)
            break
        if len(" ".join(snippets)) >= (_DOC_PREVIEW_MAX_CHARS * 2):
            break

    if snippets:
        return _clean_preview_text(" ".join(snippets))

    # Fallback parser for PDFs where text operators are not discoverable
    # via lightweight regex scanning (common with modern/optimized PDFs).
    try:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(content_bytes))
        page_text: List[str] = []
        for page in list(reader.pages)[:5]:
            try:
                text = str(page.extract_text() or "").strip()
            except Exception:
                continue
            if text:
                page_text.append(text)
            if len(" ".join(page_text)) >= (_DOC_PREVIEW_MAX_CHARS * 2):
                break
        if page_text:
            return _clean_preview_text(" ".join(page_text))
    except Exception:
        pass

    return ""


def _extract_docx_preview(content_bytes: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(content_bytes)) as archive:
            xml_payload = archive.read("word/document.xml")
    except Exception:
        return ""

    xml_text = xml_payload.decode("utf-8", errors="ignore")
    xml_text = re.sub(r"</w:p>", "\n", xml_text)
    xml_text = re.sub(r"<[^>]+>", " ", xml_text)
    xml_text = html.unescape(xml_text)
    return _clean_preview_text(xml_text)


def _extract_document_preview(name, mime, content_bytes: bytes) -> str:
    if not isinstance(content_bytes, (bytes, bytearray)):
        return ""

    payload = bytes(content_bytes)
    if not payload:
        return ""

    if _is_pdf_attachment(name, mime):
        return _extract_pdf_preview(payload)

    if _is_docx_attachment(name, mime):
        return _extract_docx_preview(payload)

    if _looks_binary(payload) and not _is_text_attachment(name, mime):
        return ""

    decoded = payload.decode("utf-8", errors="replace")
    return _clean_preview_text(decoded)


def _download_s3_preview_bytes(s3_client, bucket: str, key: str) -> bytes:
    if not s3_client or not bucket or not key:
        return b""
    try:
        response = s3_client.get_object(
            Bucket=bucket,
            Key=key,
            Range=f"bytes=0-{_DOC_PREVIEW_DOWNLOAD_BYTES - 1}",
        )
        return response["Body"].read()
    except Exception:
        try:
            response = s3_client.get_object(Bucket=bucket, Key=key)
            return response["Body"].read(_DOC_PREVIEW_DOWNLOAD_BYTES)
        except Exception:
            return b""


def _sanitize_filename_for_key(filename: str) -> str:
    """
    Keep S3 key segments safe and bounded.
    """
    value = str(filename or "").strip()
    if not value:
        return "file"
    value = value.replace("\\", "/").split("/")[-1]
    value = re.sub(r"[^A-Za-z0-9._-]+", "_", value).strip("._")
    if not value:
        value = "file"
    return value[:180]


def _prepare_upload_id(
    owner_user_id: str,
    *,
    s3_bucket: str,
    s3_key: str,
    session_id: str = "",
    bundle_id: str = "",
) -> str:
    raw = "|".join(
        [
            str(owner_user_id or "").strip(),
            str(s3_bucket or "").strip(),
            str(s3_key or "").strip(),
            str(session_id or "").strip(),
            str(bundle_id or "").strip(),
        ]
    )
    return "up_" + hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _normalize_bundle_id(raw_bundle_id: Any) -> str:
    value = str(raw_bundle_id or "").strip()
    if not value:
        return str(uuid.uuid4())
    value = re.sub(r"[^A-Za-z0-9_-]+", "-", value).strip("-")
    return value[:80] if value else str(uuid.uuid4())


def _upload_key_belongs_to_user(user_id: str, s3_key: str) -> bool:
    normalized_user = str(user_id or "").strip()
    normalized_key = str(s3_key or "").strip()
    if not normalized_user or not normalized_key:
        return False
    return normalized_key.startswith(f"uploads/{normalized_user}/")


def _coerce_prepare_upload(payload: Any) -> Dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError("Each upload entry must be an object")

    name = str(payload.get("name") or "").strip()
    file_type = str(payload.get("type") or "").strip().lower()
    s3_key = str(payload.get("s3_key") or "").strip()
    s3_bucket = str(payload.get("s3_bucket") or "").strip()
    raw_size = payload.get("size_bytes")

    if not name or not file_type or not s3_key or not s3_bucket:
        raise ValueError("upload entries require name, type, s3_key, and s3_bucket")

    try:
        size_bytes = int(raw_size)
    except (TypeError, ValueError):
        raise ValueError("size_bytes must be an integer") from None
    if size_bytes <= 0:
        raise ValueError("size_bytes must be greater than 0")

    return {
        "name": name[:240],
        "type": file_type[:120],
        "s3_key": s3_key[:512],
        "s3_bucket": s3_bucket[:128],
        "size_bytes": size_bytes,
    }


def _to_prepared_upload_response(item: Dict[str, Any]) -> Dict[str, Any]:
    payload = {
        "upload_id": str(item.get("upload_id") or "").strip(),
        "name": str(item.get("name") or "").strip(),
        "type": str(item.get("type") or "").strip(),
        "s3_key": str(item.get("s3_key") or "").strip(),
        "s3_bucket": str(item.get("s3_bucket") or "").strip(),
        "size_bytes": int(item.get("size_bytes") or 0),
        "status": "ready" if str(item.get("status") or "").lower() in {"ready", "consumed"} else "failed",
    }
    file_id = str(item.get("file_search_file_id") or item.get("openai_file_id") or "").strip()
    if file_id:
        payload["file_search_file_id"] = file_id
    index_error = str(item.get("index_error") or "").strip()
    if index_error:
        payload["index_error"] = index_error
    return payload


def _find_bundle_vector_store_id(table, owner_user_id: str, bundle_id: str) -> str:
    if not table or not owner_user_id or not bundle_id:
        return ""

    if Key is not None:
        try:
            response = table.query(
                IndexName="owner_user_id-created_at-index",
                KeyConditionExpression=Key("owner_user_id").eq(owner_user_id),
                ScanIndexForward=False,
                Limit=100,
            )
            items = response.get("Items") or []
            for item in items:
                if str(item.get("bundle_id") or "").strip() != bundle_id:
                    continue
                if str(item.get("status") or "").strip().lower() not in {"ready", "consumed", "preparing"}:
                    continue
                vector_store_id = str(item.get("vector_store_id") or "").strip()
                if vector_store_id:
                    return vector_store_id
        except Exception:
            pass

    # Fallback for local/test environments where GSIs may not exist.
    try:
        response = table.scan(
            FilterExpression="#owner = :owner AND #bundle = :bundle",
            ExpressionAttributeNames={
                "#owner": "owner_user_id",
                "#bundle": "bundle_id",
            },
            ExpressionAttributeValues={
                ":owner": owner_user_id,
                ":bundle": bundle_id,
            },
            Limit=100,
        )
        for item in response.get("Items") or []:
            vector_store_id = str(item.get("vector_store_id") or "").strip()
            if vector_store_id:
                return vector_store_id
    except Exception:
        pass
    return ""


def _download_upload_from_s3(s3_client, *, s3_bucket: str, s3_key: str) -> bytes:
    response = s3_client.get_object(Bucket=s3_bucket, Key=s3_key)
    body = response.get("Body")
    if body is None:
        raise RuntimeError("Missing S3 object body")
    return body.read()


def _set_s3_orphan_tag(s3_client, *, s3_bucket: str, s3_key: str, is_orphan: bool) -> None:
    if not s3_bucket or not s3_key:
        return
    try:
        s3_client.put_object_tagging(
            Bucket=s3_bucket,
            Key=s3_key,
            Tagging={"TagSet": [{"Key": "orphan", "Value": "true" if is_orphan else "false"}]},
        )
    except Exception:
        # Best effort only.
        pass


def _delete_openai_file(file_id: str) -> None:
    normalized = str(file_id or "").strip()
    if not normalized:
        return
    try:
        from openai import OpenAI
    except Exception as exc:
        raise RuntimeError(f"OpenAI SDK import failed: {exc}") from exc

    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("Missing OPENAI_API_KEY")
    client = OpenAI(api_key=api_key)
    client.files.delete(normalized)


def _delete_openai_vector_store(vector_store_id: str) -> None:
    normalized = str(vector_store_id or "").strip()
    if not normalized:
        return
    try:
        from openai import OpenAI
    except Exception as exc:
        raise RuntimeError(f"OpenAI SDK import failed: {exc}") from exc

    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("Missing OPENAI_API_KEY")
    client = OpenAI(api_key=api_key)
    client.vector_stores.delete(normalized)


def _vector_store_is_safe_to_delete(table, vector_store_id: str, skip_upload_id: str) -> bool:
    if not table or not vector_store_id:
        return False
    try:
        response = table.scan(
            FilterExpression="#vs = :vs",
            ExpressionAttributeNames={"#vs": "vector_store_id"},
            ExpressionAttributeValues={":vs": vector_store_id},
            ProjectionExpression="upload_id,#status,expires_at",
        )
    except Exception:
        return False

    now_epoch = int(time.time())
    for row in response.get("Items") or []:
        if str(row.get("upload_id") or "") == str(skip_upload_id or ""):
            continue
        status = str(row.get("status") or "").strip().lower()
        if status == "consumed":
            return False
        expires_at = int(row.get("expires_at") or 0)
        if status in {"ready", "preparing"} and (not expires_at or expires_at > now_epoch):
            return False
    return True


def _cleanup_stale_upload_preps(event: Dict[str, Any]) -> Dict[str, Any]:
    table = get_upload_prep_table()
    if not table:
        return {"success": True, "scanned": 0, "deleted": 0, "message": "UPLOAD_PREP_TABLE not configured"}

    now_epoch = int(time.time())
    cutoff_iso = datetime.utcfromtimestamp(now_epoch - _UPLOAD_PREP_TTL_SECONDS).isoformat()
    stale_items: List[Dict[str, Any]] = []

    if Key is not None:
        for status in ("preparing", "ready", "failed", "reserved", "committed", "released", "releasing", "committing"):
            try:
                response = table.query(
                    IndexName="status-created_at-index",
                    KeyConditionExpression=Key("status").eq(status) & Key("created_at").lt(cutoff_iso),
                    Limit=_UPLOAD_PREP_CLEANUP_BATCH_LIMIT,
                )
                stale_items.extend(response.get("Items") or [])
            except Exception:
                continue

    if not stale_items:
        try:
            response = table.scan(
                FilterExpression="#status <> :consumed AND #created_at < :cutoff",
                ExpressionAttributeNames={"#status": "status", "#created_at": "created_at"},
                ExpressionAttributeValues={":consumed": "consumed", ":cutoff": cutoff_iso},
                Limit=_UPLOAD_PREP_CLEANUP_BATCH_LIMIT,
            )
            stale_items = response.get("Items") or []
        except Exception:
            stale_items = []

    s3_client = get_aws_client("s3")
    scanned = len(stale_items)
    deleted = 0
    for item in stale_items:
        status = str(item.get("status") or "").strip().lower()
        item_kind = str(item.get("kind") or "prepared_upload").strip().lower()
        upload_id = str(item.get("upload_id") or "").strip()
        owner_user_id = str(item.get("owner_user_id") or "").strip()
        s3_bucket = str(item.get("s3_bucket") or "").strip()
        s3_key = str(item.get("s3_key") or "").strip()

        if item_kind == _DOCUMENT_TOMBSTONE_KIND:
            continue

        if item_kind == "storage_reservation":
            if status in {"committing", "releasing"}:
                continue
            reserved_size_bytes = max(0, _safe_int(item.get("reserved_size_bytes"), 0))
            if status == _STORAGE_RESERVATION_STATUS_RESERVED:
                released = _release_reserved_storage(
                    owner_user_id,
                    reservation_id=upload_id,
                    reserved_size_bytes=reserved_size_bytes,
                )
                if not released:
                    continue
            if s3_bucket and s3_key and status in {_STORAGE_RESERVATION_STATUS_RESERVED, "releasing"}:
                try:
                    s3_client.delete_object(Bucket=s3_bucket, Key=s3_key)
                except Exception:
                    pass
            if upload_id:
                try:
                    table.delete_item(Key={"upload_id": upload_id})
                    deleted += 1
                except Exception:
                    pass
            continue

        if status == "consumed":
            continue

        storage_committed = bool(item.get("storage_committed"))
        storage_committed_bytes = max(
            0,
            _safe_int(item.get("storage_committed_bytes") or item.get("size_bytes"), 0),
        )
        if storage_committed and owner_user_id and storage_committed_bytes > 0 and upload_id:
            should_decrement = False
            try:
                table.update_item(
                    Key={"upload_id": upload_id},
                    UpdateExpression="SET storage_released_at = :released_at",
                    ConditionExpression="attribute_not_exists(storage_released_at)",
                    ExpressionAttributeValues={":released_at": datetime.utcnow().isoformat()},
                )
                should_decrement = True
            except Exception:
                should_decrement = False
            if should_decrement:
                _decrement_used_storage(owner_user_id, used_size_bytes=storage_committed_bytes)

        openai_file_id = str(item.get("openai_file_id") or "").strip()
        vector_store_id = str(item.get("vector_store_id") or "").strip()

        if openai_file_id:
            try:
                _delete_openai_file(openai_file_id)
            except Exception:
                pass

        if vector_store_id and _vector_store_is_safe_to_delete(table, vector_store_id, upload_id):
            try:
                _delete_openai_vector_store(vector_store_id)
            except Exception:
                pass

        if s3_bucket and s3_key:
            try:
                s3_client.delete_object(Bucket=s3_bucket, Key=s3_key)
            except Exception:
                pass

        if upload_id:
            try:
                table.delete_item(Key={"upload_id": upload_id})
                deleted += 1
            except Exception:
                pass

    return {
        "success": True,
        "scanned": scanned,
        "deleted": deleted,
        "trigger": str(event.get("source") or "manual"),
    }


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


def _trim_to_word_boundary(text: str, max_len: int) -> str:
    value = (text or "").strip()
    if len(value) <= max_len:
        return value
    clipped = value[:max_len]
    if " " in clipped:
        clipped = clipped.rsplit(" ", 1)[0]
    return clipped.rstrip() + "..."


def _build_parent_context_fallback(parent_content: str) -> str:
    return _trim_to_word_boundary(parent_content or "", _SUBBLOCK_CONTEXT_FALLBACK_MAX_CHARS)


def _summarize_parent_block_context(parent_topic: str, parent_content: str) -> Tuple[str, int]:
    content = (parent_content or "").strip()
    if not content:
        return "", 0

    fallback = _build_parent_context_fallback(content)
    summary_model = str(
        os.getenv("SUBBLOCK_CONTEXT_SUMMARY_MODEL", _SUBBLOCK_CONTEXT_SUMMARY_MODEL)
    ).strip() or _SUBBLOCK_CONTEXT_SUMMARY_MODEL

    # Keep summarization context bounded in case parent blocks are very large.
    content_for_summary = content[:_SUBBLOCK_CONTEXT_SUMMARY_INPUT_MAX_CHARS]

    messages = [
        {
            "role": "system",
            "content": (
                "You summarize parent learning material for downstream tutoring context.\n"
                "Return plain text only.\n"
                "Focus on core ideas, assumptions, and unresolved points that matter for answering follow-up questions.\n"
                "Keep it concise."
            ),
        },
        {
            "role": "user",
            "content": (
                f"Parent topic: {parent_topic or 'Unknown topic'}\n\n"
                "Parent block content:\n"
                f"{content_for_summary}\n\n"
                "Write a concise context summary (max 6 bullet points)."
            ),
        },
    ]

    try:
        response = openai_chat(
            messages,
            model=summary_model,
            temperature=None,
            max_tokens=350,
            include_reasoning=False,
        )
        summary = str((response or {}).get("content") or "").strip()
        usage_dict = (response or {}).get("usage") or {}
        tokens = int(usage_dict.get("total_tokens", 0))

        if summary:
            return _trim_to_word_boundary(summary, _SUBBLOCK_CONTEXT_SUMMARY_OUTPUT_MAX_CHARS), tokens
    except Exception as e:
        logger.warning("Parent context summarization failed, falling back to excerpt: %s", e)

    return fallback, 0


def _json_default(value: Any):
    if isinstance(value, Decimal):
        if value % 1 == 0:
            return int(value)
        return float(value)
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc).isoformat()
        return value.isoformat()
    return str(value)


def create_response(status_code, body, cors=True):
    """Create an API Gateway response with proper headers."""
    headers = {
        "Content-Type": "application/json",
    }
    if cors:
        origin = _current_cors_origin
        if origin:
            headers["Access-Control-Allow-Origin"] = origin
            headers["Vary"] = "Origin"
        headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
        headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    return {
        "statusCode": status_code,
        "headers": headers,
        "body": json.dumps(body, default=_json_default) if isinstance(body, (dict, list)) else body,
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


def _serialize_component_edit_data(raw_data: Any) -> str:
    if raw_data is None:
        return ""
    try:
        serialized = json.dumps(raw_data, ensure_ascii=False, separators=(",", ":"))
    except TypeError:
        serialized = str(raw_data)
    if len(serialized) <= _MAX_COMPONENT_EDIT_DATA_CHARS:
        return serialized
    return _trim_to_word_boundary(serialized, _MAX_COMPONENT_EDIT_DATA_CHARS)


def _normalize_component_edit_selection(raw_selection: Any) -> Dict[str, Any]:
    if not isinstance(raw_selection, dict):
        return {}

    mode = _normalize_text(raw_selection.get("mode") or raw_selection.get("type"), 40).lower()
    path = _normalize_text(
        raw_selection.get("path")
        or raw_selection.get("target_path")
        or raw_selection.get("node_path"),
        _MAX_COMPONENT_EDIT_FIELD_CHARS,
    )

    selected_text_raw = raw_selection.get("selected_text")
    selected_text = ""
    if selected_text_raw is not None:
        selected_text = str(selected_text_raw)
    if len(selected_text) > _MAX_COMPONENT_EDIT_SELECTION_TEXT_CHARS:
        selected_text = selected_text[:_MAX_COMPONENT_EDIT_SELECTION_TEXT_CHARS]

    start = raw_selection.get("start")
    if start is None:
        start = raw_selection.get("start_offset")
    end = raw_selection.get("end")
    if end is None:
        end = raw_selection.get("end_offset")
    try:
        start_int = int(start) if start is not None else None
    except (TypeError, ValueError):
        start_int = None
    try:
        end_int = int(end) if end is not None else None
    except (TypeError, ValueError):
        end_int = None

    occurrence = _parse_bounded_int(
        raw_selection.get("occurrence"),
        default=0,
        minimum=0,
        maximum=100,
    )

    mode_aliases = {
        "range": "text_range",
        "offset_range": "text_range",
        "text": "text_match",
        "match": "text_match",
        "path": "path",
        "json_path": "path",
        "node_path": "path",
    }
    mode = mode_aliases.get(mode, mode)

    if not mode:
        if isinstance(start_int, int) and isinstance(end_int, int):
            mode = "text_range"
        elif path:
            mode = "path"
        elif selected_text:
            mode = "text_match"

    normalized: Dict[str, Any] = {}
    if mode == "text_range":
        if not isinstance(start_int, int) or not isinstance(end_int, int):
            return {}
        if start_int < 0 or end_int <= start_int:
            return {}
        normalized = {"mode": "text_range", "start": start_int, "end": end_int}
        if selected_text:
            normalized["selected_text"] = selected_text
        return normalized

    if mode == "text_match":
        if not selected_text:
            return {}
        normalized = {"mode": "text_match", "selected_text": selected_text, "occurrence": occurrence}
        return normalized

    if mode == "path":
        if not path:
            return {}
        normalized = {"mode": "path", "path": path}
        if selected_text:
            normalized["selected_text"] = selected_text
        return normalized

    return {}


def _normalize_component_edit_request(raw_component_edit: Any) -> Dict[str, Any]:
    if not isinstance(raw_component_edit, dict):
        return {}

    component_type = _normalize_text(
        raw_component_edit.get("component_type") or raw_component_edit.get("type"),
        _MAX_COMPONENT_EDIT_FIELD_CHARS,
    ).lower()
    instruction = _normalize_text(
        raw_component_edit.get("instruction") or raw_component_edit.get("prompt"),
        _MAX_COMPONENT_EDIT_INSTRUCTION_CHARS,
    )
    operation = _normalize_text(
        raw_component_edit.get("operation") or raw_component_edit.get("mode") or "update",
        40,
    ).lower()
    target_graph_type = _normalize_text(
        raw_component_edit.get("target_graph_type")
        or raw_component_edit.get("target_chart_type")
        or raw_component_edit.get("target_type"),
        40,
    ).lower()
    target_path = _normalize_text(
        raw_component_edit.get("target_path")
        or raw_component_edit.get("target")
        or raw_component_edit.get("node_id"),
        _MAX_COMPONENT_EDIT_FIELD_CHARS,
    )
    source_block_id = _normalize_text(
        raw_component_edit.get("source_block_id") or raw_component_edit.get("block_id"),
        _MAX_COMPONENT_EDIT_FIELD_CHARS,
    )
    selection = _normalize_component_edit_selection(raw_component_edit.get("selection"))
    existing_component_data = _serialize_component_edit_data(raw_component_edit.get("existing_data"))

    normalized = {}
    if component_type:
        normalized["component_type"] = component_type
    if instruction:
        normalized["instruction"] = instruction
    if operation:
        normalized["operation"] = operation
    if target_graph_type:
        normalized["target_graph_type"] = target_graph_type
    if target_path:
        normalized["target_path"] = target_path
    if source_block_id:
        normalized["source_block_id"] = source_block_id
    if selection:
        normalized["selection"] = selection
    if existing_component_data:
        normalized["existing_component_data"] = existing_component_data

    if not normalized:
        return {}
    if not normalized.get("component_type") and not normalized.get("instruction"):
        return {}
    return normalized


def _get_client_ip(event: Dict[str, Any]) -> str:
    request_context = event.get("requestContext") or {}
    identity = request_context.get("identity") or {}
    ip = str(identity.get("sourceIp") or "").strip()
    if ip:
        return ip[:128]
    return "0.0.0.0"


def handle_get_presigned_url(event):
    """
    Generate a presigned URL for uploading a file to S3.
    POST /uploads/presigned
    Body: { "filename": "example.pdf", "file_type": "application/pdf", "size_bytes": 12345 }
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return create_response(400, {"error": "Invalid JSON body"})

    filename = str(body.get("filename") or "").strip()
    file_type = str(body.get("file_type") or "").strip().lower()
    raw_size_bytes = body.get("size_bytes")

    if not filename or not file_type:
        return create_response(400, {"error": "filename and file_type are required"})

    try:
        size_bytes = int(raw_size_bytes)
    except (TypeError, ValueError):
        return create_response(400, {"error": "size_bytes must be an integer"})
    if size_bytes <= 0:
        return create_response(400, {"error": "size_bytes must be greater than 0"})

    is_image = _is_image_attachment(filename, file_type)
    max_allowed = _MAX_IMAGE_BYTES if is_image else _MAX_FILE_BYTES
    if size_bytes > max_allowed:
        limit_mb = int(max_allowed / (1024 * 1024))
        label = "images" if is_image else "files"
        return create_response(400, {"error": f"{label} max size is {limit_mb}MB"})

    bucket_name = os.getenv("ASSETS_BUCKET")
    if not bucket_name:
        return create_response(500, {"error": "ASSETS_BUCKET not configured"})

    auth_user = _get_authenticated_user(event)
    user_id = auth_user.user_id

    # Create a unique key for the file
    file_id = str(uuid.uuid4())
    safe_filename = _sanitize_filename_for_key(filename)
    s3_key = f"uploads/{user_id}/{file_id}/{safe_filename}"

    _ensure_user_storage_backfilled(user_id)
    reserved_ok, storage_snapshot = _reserve_storage_quota_atomic(
        user_id,
        requested_bytes=size_bytes,
    )
    if not reserved_ok:
        return create_response(
            413,
            {
                "success": False,
                "error": "Storage limit exceeded",
                "message": "You have reached your storage quota for uploads.",
                "storage": storage_snapshot,
            },
        )

    reservation_id = _record_storage_reservation(
        user_id,
        s3_bucket=bucket_name,
        s3_key=s3_key,
        reserved_bytes=size_bytes,
    )

    s3 = get_aws_client("s3")
    try:
        presigned_url = s3.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": bucket_name,
                "Key": s3_key,
                "ContentType": file_type,
                "Tagging": "orphan=true",
            },
            ExpiresIn=3600,  # 1 hour
        )
        return create_response(200, {
            "success": True,
            "upload_url": presigned_url,
            "s3_key": s3_key,
            "s3_bucket": bucket_name,
        })
    except Exception as e:
        if reservation_id:
            _release_reserved_storage(
                user_id,
                reservation_id=reservation_id,
                reserved_size_bytes=size_bytes,
            )
            table = get_upload_prep_table()
            if table:
                try:
                    table.delete_item(Key={"upload_id": reservation_id})
                except Exception:
                    pass
        logger.error(f"Error generating presigned URL: {e}")
        return create_response(500, {"error": str(e)})


def _prepared_attachment_from_row(item: Dict[str, Any]) -> Dict[str, Any]:
    attachment = {
        "name": str(item.get("name") or "").strip(),
        "type": str(item.get("type") or "").strip() or "application/octet-stream",
        "s3_key": str(item.get("s3_key") or "").strip(),
        "s3_bucket": str(item.get("s3_bucket") or "").strip(),
        "size_bytes": int(item.get("size_bytes") or 0),
        "prepared": True,
    }
    file_id = str(item.get("file_search_file_id") or item.get("openai_file_id") or "").strip()
    if file_id:
        attachment["file_search_file_id"] = file_id
        attachment["index_status"] = "indexed"
    elif _is_image_attachment(attachment["name"], attachment["type"]):
        attachment["index_status"] = "ready"
    else:
        attachment["index_status"] = "failed"
        attachment["index_error"] = "Prepared upload metadata missing file id."
    return attachment


def _load_prepared_upload_rows_for_send(
    auth_user: AuthenticatedUser,
    prepared_upload_ids: List[Any],
    *,
    session_id: str = "",
    bundle_id: str = "",
) -> Tuple[List[Dict[str, Any]], Optional[Dict[str, Any]]]:
    if not prepared_upload_ids:
        return [], None
    table = get_upload_prep_table()
    if not table:
        return [], create_response(500, {"error": "UPLOAD_PREP_TABLE not configured"})

    seen: set[str] = set()
    rows: List[Dict[str, Any]] = []
    for raw_id in prepared_upload_ids[:_UPLOAD_PREP_MAX_FILES]:
        upload_id = str(raw_id or "").strip()
        if not upload_id or upload_id in seen:
            continue
        seen.add(upload_id)

        item = table.get_item(Key={"upload_id": upload_id}).get("Item") or {}
        if not item:
            return [], create_response(404, {"error": f"Prepared upload not found: {upload_id}"})

        owner_user_id = str(item.get("owner_user_id") or "").strip()
        if owner_user_id != auth_user.user_id:
            return [], create_response(403, {"error": "Forbidden: prepared upload does not belong to user"})

        status = str(item.get("status") or "").strip().lower()
        if status not in {"ready", "consumed"}:
            return [], create_response(400, {"error": f"Prepared upload is not ready: {upload_id}"})

        row_session_id = str(item.get("session_id") or "").strip()
        if session_id and row_session_id and row_session_id != session_id:
            return [], create_response(400, {"error": f"Prepared upload does not belong to session: {upload_id}"})

        row_bundle_id = str(item.get("bundle_id") or "").strip()
        if bundle_id and row_bundle_id and row_bundle_id != bundle_id:
            return [], create_response(400, {"error": f"Prepared upload does not belong to bundle: {upload_id}"})

        rows.append(item)

    if not rows:
        return [], create_response(400, {"error": "No valid prepared upload ids were provided"})
    return rows, None


def _consume_prepared_upload_rows(rows: List[Dict[str, Any]]) -> None:
    if not rows:
        return
    table = get_upload_prep_table()
    if not table:
        return

    now_iso = datetime.utcnow().isoformat()
    s3_client = get_aws_client("s3")
    for row in rows:
        upload_id = str(row.get("upload_id") or "").strip()
        if not upload_id:
            continue
        try:
            table.update_item(
                Key={"upload_id": upload_id},
                UpdateExpression="SET #status = :status, consumed_at = :consumed_at",
                ExpressionAttributeNames={"#status": "status"},
                ExpressionAttributeValues={
                    ":status": "consumed",
                    ":consumed_at": now_iso,
                },
            )
        except Exception:
            pass

        s3_bucket = str(row.get("s3_bucket") or "").strip()
        s3_key = str(row.get("s3_key") or "").strip()
        if s3_bucket and s3_key:
            _set_s3_orphan_tag(s3_client, s3_bucket=s3_bucket, s3_key=s3_key, is_orphan=False)


def handle_prepare_uploads(event):
    """
    Prepare uploaded files before send by indexing them into a vector store.
    POST /uploads/prepare
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except json.JSONDecodeError:
        return create_response(400, {"error": "Invalid JSON body"})

    auth_user = _get_authenticated_user(event)
    table = get_upload_prep_table()
    if not table:
        return create_response(500, {"error": "UPLOAD_PREP_TABLE not configured"})

    uploads_payload = body.get("uploads")
    if not isinstance(uploads_payload, list) or not uploads_payload:
        return create_response(400, {"error": "uploads must be a non-empty array"})
    if len(uploads_payload) > _UPLOAD_PREP_MAX_FILES:
        return create_response(400, {"error": f"Maximum {_UPLOAD_PREP_MAX_FILES} uploads per request"})

    session_id = str(body.get("session_id") or "").strip()
    bundle_id = str(body.get("bundle_id") or "").strip()
    if session_id and bundle_id:
        return create_response(400, {"error": "Provide either session_id or bundle_id, not both"})
    if not session_id:
        bundle_id = _normalize_bundle_id(bundle_id)

    session = None
    vector_store_id = ""
    if session_id:
        session = session_store.get(session_id)
        if not session or getattr(session, "is_hidden", False):
            return create_response(404, {"error": f"Session not found: {session_id}"})
        ownership_error = _enforce_session_owner(session, auth_user)
        if ownership_error:
            return ownership_error
        vector_store_id = str(getattr(session, "openai_vector_store_id", "") or "").strip()
    else:
        vector_store_id = _find_bundle_vector_store_id(table, auth_user.user_id, bundle_id)

    now_iso = datetime.utcnow().isoformat()
    expires_at = int(time.time()) + _UPLOAD_PREP_TTL_SECONDS
    s3_client = get_aws_client("s3")
    prepared_rows: List[Dict[str, Any]] = []

    for raw_upload in uploads_payload:
        try:
            upload = _coerce_prepare_upload(raw_upload)
        except ValueError as exc:
            return create_response(400, {"error": str(exc)})

        if not _upload_key_belongs_to_user(auth_user.user_id, upload["s3_key"]):
            return create_response(403, {"error": f"Forbidden: s3_key does not belong to user ({upload['name']})"})

        upload_id = _prepare_upload_id(
            auth_user.user_id,
            s3_bucket=upload["s3_bucket"],
            s3_key=upload["s3_key"],
            session_id=session_id,
            bundle_id=bundle_id,
        )

        existing = table.get_item(Key={"upload_id": upload_id}).get("Item") or {}
        existing_status = str(existing.get("status") or "").strip().lower()
        if existing and existing_status in {"ready", "consumed"}:
            if not vector_store_id:
                vector_store_id = str(existing.get("vector_store_id") or "").strip() or vector_store_id
            prepared_rows.append(existing)
            continue

        file_type = upload["type"]
        name = upload["name"]
        s3_key = upload["s3_key"]
        s3_bucket = upload["s3_bucket"]
        size_bytes = upload["size_bytes"]
        is_image = _is_image_attachment(name, file_type)
        storage_reservation_id = _storage_reservation_upload_id(
            auth_user.user_id,
            s3_bucket=s3_bucket,
            s3_key=s3_key,
        )

        openai_file_id = ""
        file_search_file_id = ""
        status = "ready"
        index_error = ""
        storage_committed = False
        storage_committed_bytes = 0

        preparing_item = {
            "upload_id": upload_id,
            "kind": "prepared_upload",
            "owner_user_id": auth_user.user_id,
            "bundle_id": bundle_id,
            "session_id": session_id,
            "name": name,
            "type": file_type,
            "s3_key": s3_key,
            "s3_bucket": s3_bucket,
            "size_bytes": size_bytes,
            "status": "preparing",
            "created_at": now_iso,
            "expires_at": expires_at,
            "vector_store_id": vector_store_id,
            "index_error": "",
            "storage_reservation_id": storage_reservation_id,
            "storage_committed": False,
            "storage_committed_bytes": 0,
        }
        table.put_item(Item=preparing_item)

        try:
            content_bytes = b""
            if is_image:
                # Validate object exists and keep image as ready for multimodal use at send time.
                content_bytes = _download_upload_from_s3(s3_client, s3_bucket=s3_bucket, s3_key=s3_key)
            else:
                content_bytes = _download_upload_from_s3(s3_client, s3_bucket=s3_bucket, s3_key=s3_key)

            actual_size_bytes = len(content_bytes)
            if actual_size_bytes > 0:
                size_bytes = actual_size_bytes
                storage_committed = _commit_reserved_storage_to_used(
                    auth_user.user_id,
                    reservation_id=storage_reservation_id,
                    actual_size_bytes=actual_size_bytes,
                )
                storage_committed_bytes = actual_size_bytes if storage_committed else 0

            if not is_image:
                openai_file_id = openai_upload_file(content_bytes, filename=name)
                if not openai_file_id:
                    raise LLMError("Missing OpenAI file id after upload")
                file_search_file_id = openai_file_id

                if not vector_store_id:
                    vector_store_id = openai_create_vector_store(
                        f"SessionPrep {auth_user.user_id[:8]}",
                        file_ids=[openai_file_id],
                    )
                    results = openai_wait_for_vector_store_files(vector_store_id, [openai_file_id])
                else:
                    results = openai_add_files_to_vector_store(vector_store_id, [openai_file_id])

                result_payload = results.get(openai_file_id) if isinstance(results, dict) else None
                indexing_status = str((result_payload or {}).get("status") or "").strip().lower()
                if indexing_status != "indexed":
                    status = "failed"
                    index_error = str((result_payload or {}).get("error") or "").strip() or "File indexing failed."
        except Exception as exc:
            status = "failed"
            index_error = str(exc)

        final_item = {
            **preparing_item,
            "status": status,
            "vector_store_id": vector_store_id,
            "openai_file_id": openai_file_id,
            "file_search_file_id": file_search_file_id,
            "index_error": index_error,
            "created_at": existing.get("created_at") or now_iso,
            "expires_at": expires_at,
            "storage_reservation_id": storage_reservation_id,
            "storage_committed": bool(storage_committed),
            "storage_committed_bytes": int(storage_committed_bytes or 0),
        }
        table.put_item(Item=final_item)
        prepared_rows.append(final_item)

    if session and vector_store_id and getattr(session, "openai_vector_store_id", None) != vector_store_id:
        session.openai_vector_store_id = vector_store_id
        session.updated_at = datetime.utcnow().isoformat()
        session_store.save(session)

    return create_response(
        200,
        {
            "success": True,
            "bundle_id": bundle_id if not session_id else "",
            "vector_store_id": vector_store_id,
            "prepared_uploads": [_to_prepared_upload_response(row) for row in prepared_rows],
        },
    )


def handle_waitlist_signup(event):
    """
    Deprecated waitlist endpoint.
    """
    return create_response(
        410,
        {
            "success": False,
            "code": "WAITLIST_CLOSED",
            "error": "Waitlist signup is no longer available.",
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
    requested_content_types = body.get("requested_content_types") or []
    has_files = bool(body.get("files") or body.get("prepared_upload_ids") or body.get("attachments"))
    if not question and not requested_content_types and not has_files:
        return create_response(400, {"error": "Missing 'question' field"})
    if isinstance(question, str) and len(question) > _MAX_QUESTION_CHARS:
        return create_response(400, {"error": f"Question too long (max {_MAX_QUESTION_CHARS} characters)"})
    attachments = _normalize_text_attachments(body.get("attachments"))
    
    system_prompt = body.get("system_prompt")
    model = body.get("model") or os.getenv(
        "OPENAI_MODEL", "gpt-5.4"
    )
    if not _is_allowed_model(model):
        return create_response(400, {
            "error": f"Model '{model}' is not allowed",
            "allowed_models": _allowed_model_hints(),
        })
    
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
    
    files = body.get("files")  # Optional: [{name, type, s3_key, s3_bucket, size_bytes}] (legacy content still accepted)
    prepared_upload_ids = body.get("prepared_upload_ids") or []
    prepared_bundle_id = str(body.get("prepared_bundle_id") or "").strip()

    prepared_rows: List[Dict[str, Any]] = []
    prepared_attachments: List[Dict[str, Any]] = []
    if prepared_upload_ids:
        if not isinstance(prepared_upload_ids, list):
            return create_response(400, {"error": "prepared_upload_ids must be an array"})
        prepared_rows, prepared_error = _load_prepared_upload_rows_for_send(
            auth_user,
            prepared_upload_ids,
            bundle_id=prepared_bundle_id,
        )
        if prepared_error:
            return prepared_error
        prepared_attachments = [_prepared_attachment_from_row(row) for row in prepared_rows]
        adopted_vector_store_id = ""
        for row in prepared_rows:
            candidate_vs = str(row.get("vector_store_id") or "").strip()
            if candidate_vs:
                adopted_vector_store_id = candidate_vs
                break
        if adopted_vector_store_id:
            session.openai_vector_store_id = adopted_vector_store_id
            session.updated_at = datetime.utcnow().isoformat()
            session_store.save(session)
        _consume_prepared_upload_rows(prepared_rows)
    
    web_search = bool(body.get("web_search"))
    requested_content_types = body.get("requested_content_types") or []
    if not isinstance(requested_content_types, list):
        requested_content_types = []
    requested_content_types = [str(t).strip() for t in requested_content_types[:20] if isinstance(t, str) and str(t).strip()]

    # Start async job
    job_id = create_async_job(
        session_id=session.id,
        user_message=question_with_attachments,
        model=model,
        action="chat",
        files=files,
        prepared_uploads=prepared_attachments,
        prepared_bundle_id=prepared_bundle_id,
        web_search=web_search,
        owner_user_id=auth_user.user_id,
        topic_name=topic_name,
        requested_content_types=requested_content_types,
    )
    _set_active_job(auth_user.user_id, job_id)
    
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
        has_attachments=bool(attachments or files or prepared_attachments),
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
        "context_block_id": "optional block_id for threaded context",
        "highlight_context": "optional highlighted text from the source block",
        "component_edit": {
            "component_type": "quiz|table|chart|key_terms|references|...",
            "instruction": "user requested edit",
            "operation": "update|replace|extend (optional)",
            "target_path": "optional path/id of component in block metadata",
            "selection": { // Optional strict patch target (preserves non-selected content)
                "mode": "text_range|text_match|path",
                "start": 120,        // required for text_range
                "end": 180,          // required for text_range
                "selected_text": "...", // required for text_match, optional guard for text_range
                "occurrence": 0,     // optional for text_match
                "path": "content_nodes[3]" // required for path
            },
            "existing_data": {...}  // Optional existing component payload
        },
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

    parent_block_id = body.get("parent_block_id")  # For drilling down
    context_block_id = body.get("context_block_id")  # For threaded: block whose context to use (parent_block_id = tree attach)
    highlight_context = body.get("highlight_context")  # Text user highlighted for subblock

    raw_component_edit = body.get("component_edit")
    component_edit = _normalize_component_edit_request(raw_component_edit)
    if raw_component_edit is not None and not component_edit:
        return create_response(400, {"error": "Invalid 'component_edit' payload"})
    if component_edit and not (parent_block_id or context_block_id):
        return create_response(400, {"error": "component_edit requires 'parent_block_id' or 'context_block_id'"})

    question = body.get("question")
    if not question and component_edit.get("instruction"):
        question = component_edit.get("instruction")
    
    requested_content_types = body.get("requested_content_types") or []
    has_files = bool(body.get("files") or body.get("prepared_upload_ids") or body.get("attachments"))
    if not question and not requested_content_types and not has_files:
        return create_response(400, {"error": "Missing 'question' field"})
    
    if isinstance(question, str) and len(question) > _MAX_QUESTION_CHARS:
        return create_response(400, {"error": f"Question too long (max {_MAX_QUESTION_CHARS} characters)"})
    attachments = _normalize_text_attachments(body.get("attachments"))
    
    model = body.get("model") or os.getenv(
        "OPENAI_MODEL", "gpt-5.4"
    )
    if not _is_allowed_model(model):
        return create_response(400, {
            "error": f"Model '{model}' is not allowed",
            "allowed_models": _allowed_model_hints(),
        })
    topic_name = body.get("topic_name")
    update_profile = body.get("update_profile")
    user_profile_update = body.get("user_profile")
    
    # Retrieve the session
    session = session_store.get(session_id)
    if not session or session.is_hidden:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error
    
    # Update user profile if requested.
    # Accept both legacy `update_profile` and `user_profile` payloads.
    merged_profile_update = {}
    if isinstance(user_profile_update, dict):
        merged_profile_update.update(user_profile_update)
    if isinstance(update_profile, dict):
        merged_profile_update.update(update_profile)

    if merged_profile_update:
        # Merge with existing profile
        current_profile = session.user_profile or {}
        merged_profile = {**current_profile, **merged_profile_update}
        session.user_profile = validate_profile(merged_profile)
        # Rebuild the adaptive tutor prompt so depth/profile changes apply immediately.
        refreshed_prompt = get_system_prompt_from_profile(session.user_profile or {})
        session.system_prompt = refreshed_prompt
        if session.messages and isinstance(session.messages[0], dict) and session.messages[0].get("role") == "system":
            session.messages[0]["content"] = refreshed_prompt
        else:
            session.messages.insert(0, {"role": "system", "content": refreshed_prompt})
        session.updated_at = datetime.utcnow().isoformat()
        # Persist profile updates immediately (metadata-only write).
        session_store.save(session)
        _persist_user_profile(auth_user.user_id, session.user_profile, email=auth_user.email)
    
    question_with_attachments = _merge_question_with_attachments(question, attachments)
    
    files = body.get("files")  # Optional: [{name, type, s3_key, s3_bucket, size_bytes}] (legacy content still accepted)
    prepared_upload_ids = body.get("prepared_upload_ids") or []

    web_search = bool(body.get("web_search"))

    prepared_rows: List[Dict[str, Any]] = []
    prepared_attachments: List[Dict[str, Any]] = []
    if prepared_upload_ids:
        if not isinstance(prepared_upload_ids, list):
            return create_response(400, {"error": "prepared_upload_ids must be an array"})
        prepared_rows, prepared_error = _load_prepared_upload_rows_for_send(
            auth_user,
            prepared_upload_ids,
            session_id=session.id,
        )
        if prepared_error:
            return prepared_error
        prepared_attachments = [_prepared_attachment_from_row(row) for row in prepared_rows]
        session_vector_store_id = str(getattr(session, "openai_vector_store_id", "") or "").strip()
        for row in prepared_rows:
            row_vector_store_id = str(row.get("vector_store_id") or "").strip()
            if not row_vector_store_id:
                continue
            if session_vector_store_id and row_vector_store_id != session_vector_store_id:
                return create_response(400, {"error": "Prepared uploads are not indexed in this session's vector store"})
            if not session_vector_store_id:
                session.openai_vector_store_id = row_vector_store_id
                session.updated_at = datetime.utcnow().isoformat()
                session_store.save(session)
                session_vector_store_id = row_vector_store_id
        _consume_prepared_upload_rows(prepared_rows)

    requested_content_types = body.get("requested_content_types") or []
    if not isinstance(requested_content_types, list):
        requested_content_types = []
    requested_content_types = [str(t).strip() for t in requested_content_types[:20] if isinstance(t, str) and str(t).strip()]

    # Start async job
    job_id = create_async_job(
        session_id=session.id,
        user_message=question_with_attachments,
        model=model,
        action="continue",
        parent_block_id=parent_block_id,
        context_block_id=context_block_id,
        files=files,
        prepared_uploads=prepared_attachments,
        highlight_context=highlight_context,
        component_edit=component_edit or None,
        web_search=web_search,
        owner_user_id=auth_user.user_id,
        topic_name=topic_name,
        requested_content_types=requested_content_types,
    )
    _set_active_job(auth_user.user_id, job_id)
    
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
        component_edit_type=str(component_edit.get("component_type") or ""),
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


def find_parent_block_id(blocks, block_id, parent_id=None):
    """
    Recursively find parent block id for a given block id.
    Returns None for root blocks or if target is not found.
    """
    for block in blocks:
        if block.id == block_id:
            return parent_id
        found = find_parent_block_id(block.subblocks, block_id, block.id)
        if found is not None:
            return found
    return None


def _resolve_component_edit_target_block_id(
    component_edit: Dict[str, Any],
    *,
    parent_block_id: Any,
    context_block_id: Any,
) -> str:
    if not isinstance(component_edit, dict) or not component_edit:
        return ""
    source_block_id = str(component_edit.get("source_block_id") or "").strip()
    if source_block_id:
        return source_block_id
    context_id = str(context_block_id or "").strip()
    if context_id:
        return context_id
    return str(parent_block_id or "").strip()


_COMPONENT_PATH_TOKEN_RE = re.compile(r"([A-Za-z_][A-Za-z0-9_]*)|\[(\d+)\]")


def _parse_component_path_tokens(path: str) -> List[Any]:
    normalized_path = str(path or "").strip()
    if not normalized_path:
        return []

    tokens: List[Any] = []
    for segment in normalized_path.split("."):
        if not segment:
            return []
        pos = 0
        for match in _COMPONENT_PATH_TOKEN_RE.finditer(segment):
            if match.start() != pos:
                return []
            key = match.group(1)
            index = match.group(2)
            if key is not None:
                tokens.append(key)
            elif index is not None:
                tokens.append(int(index))
            pos = match.end()
        if pos != len(segment):
            return []

    if not tokens:
        return []
    if tokens[0] == "content_nodes":
        return ["metadata", "content_nodes", *tokens[1:]]
    if tokens[0] not in {"content", "metadata"}:
        return []
    return tokens


def _resolve_component_path_container(root: Any, tokens: List[Any]) -> Tuple[Any, Any]:
    if not tokens:
        raise ValueError("Empty component path tokens")

    current = root
    for token in tokens[:-1]:
        if isinstance(token, int):
            if not isinstance(current, list) or token < 0 or token >= len(current):
                raise ValueError("Invalid list index in component path")
            current = current[token]
            continue
        if not isinstance(current, dict) or token not in current:
            raise ValueError("Invalid object key in component path")
        current = current[token]

    return current, tokens[-1]


def _strip_markdown_code_fence(text: str) -> str:
    candidate = str(text or "").strip()
    if not candidate.startswith("```"):
        return candidate
    candidate = re.sub(r"^```[A-Za-z0-9_-]*\s*", "", candidate, count=1)
    if candidate.endswith("```"):
        candidate = candidate[:-3]
    return candidate.strip()


def _extract_json_payload(text: str) -> Any:
    candidate = _strip_markdown_code_fence(text)
    if not candidate:
        raise ValueError("Empty JSON payload")
    try:
        return json.loads(candidate)
    except Exception:
        pass

    first_object = candidate.find("{")
    last_object = candidate.rfind("}")
    if first_object != -1 and last_object > first_object:
        try:
            return json.loads(candidate[first_object:last_object + 1])
        except Exception:
            pass

    first_array = candidate.find("[")
    last_array = candidate.rfind("]")
    if first_array != -1 and last_array > first_array:
        return json.loads(candidate[first_array:last_array + 1])

    raise ValueError("Could not parse JSON payload")


def _replace_selected_text_segment(
    source_text: str,
    selection: Dict[str, Any],
    replacement_text: str,
) -> Tuple[str, Dict[str, Any]]:
    mode = str(selection.get("mode") or "")
    source = str(source_text or "")

    if mode == "text_range":
        start = int(selection.get("start"))
        end = int(selection.get("end"))
        if start < 0 or end <= start or end > len(source):
            raise ValueError("Invalid text range selection")
        current = source[start:end]
        expected = selection.get("selected_text")
        if isinstance(expected, str) and expected and expected != current:
            raise ValueError("Selected text does not match current content at range")
        return (
            f"{source[:start]}{replacement_text}{source[end:]}",
            {"mode": "text_range", "start": start, "end": end, "original_text": current},
        )

    if mode == "text_match":
        selected_text = str(selection.get("selected_text") or "")
        if not selected_text:
            raise ValueError("text_match selection requires selected_text")
        occurrence = int(selection.get("occurrence") or 0)
        if occurrence < 0:
            raise ValueError("text_match occurrence must be non-negative")
        start_idx = -1
        cursor = 0
        for _ in range(occurrence + 1):
            start_idx = source.find(selected_text, cursor)
            if start_idx == -1:
                break
            cursor = start_idx + len(selected_text)
        if start_idx < 0:
            raise ValueError("Selected text was not found in block content")
        end_idx = start_idx + len(selected_text)
        return (
            f"{source[:start_idx]}{replacement_text}{source[end_idx:]}",
            {
                "mode": "text_match",
                "start": start_idx,
                "end": end_idx,
                "occurrence": occurrence,
                "original_text": selected_text,
            },
        )

    raise ValueError("Unsupported text selection mode")


def _extract_target_chart_type(component_edit: Dict[str, Any]) -> str:
    explicit = _normalize_text(
        component_edit.get("target_graph_type")
        or component_edit.get("target_chart_type")
        or component_edit.get("target_type"),
        40,
    ).lower()
    if explicit in {"bar", "line", "pie", "donut"}:
        return explicit

    instruction = str(component_edit.get("instruction") or "").lower()
    match = re.search(r"\b(bar|line|pie|donut)\b", instruction)
    return match.group(1) if match else ""


def _extract_chart_title(markdown_snippet: str) -> str:
    for line in str(markdown_snippet or "").splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        match = re.match(r'^title\s+"?(.*?)"?$', stripped, re.IGNORECASE)
        if match:
            return match.group(1).strip()
    return ""


def _format_chart_number(value: Any) -> str:
    try:
        numeric = float(value)
    except Exception:
        return str(value)
    if numeric.is_integer():
        return str(int(numeric))
    return format(numeric, "g")


def _build_deterministic_chart_replacement(component_edit: Dict[str, Any]) -> str:
    target_type = _extract_target_chart_type(component_edit)
    if target_type not in {"bar", "line", "pie", "donut"}:
        return ""

    existing_component_data = str(component_edit.get("existing_component_data") or "")
    if not existing_component_data:
        return ""

    try:
        existing_data = _extract_json_payload(existing_component_data)
    except Exception:
        return ""

    if not isinstance(existing_data, dict):
        return ""

    chart = existing_data.get("chart")
    if not isinstance(chart, dict):
        return ""

    labels = chart.get("labels")
    series = chart.get("series")
    if not isinstance(labels, list) or not labels:
        return ""
    if not isinstance(series, list) or len(series) != 1:
        return ""

    first_series = series[0] if isinstance(series[0], dict) else None
    values = first_series.get("values") if isinstance(first_series, dict) else None
    if not isinstance(values, list) or len(values) != len(labels):
        return ""

    title = _extract_chart_title(str(existing_data.get("markdownSnippet") or ""))
    lines = [target_type]
    if title:
        lines.append(f'title "{title}"')

    for label, value in zip(labels, values):
        safe_label = str(label).replace('"', '\\"')
        lines.append(f'"{safe_label}" : {_format_chart_number(value)}')

    return "\n".join(lines)


def _apply_component_edit_selection_patch(
    *,
    source_block: Any,
    component_edit: Dict[str, Any],
    user_message: str,
    model: str,
) -> Tuple[Any, Dict[str, Any], Dict[str, Any]]:
    selection = component_edit.get("selection")
    if not isinstance(selection, dict) or not selection:
        raise ValueError("component_edit.selection is required for selection patch mode")

    source_payload = source_block.to_dict()
    mode = str(selection.get("mode") or "")
    selected_value: Any = None
    current_snapshot = ""
    patch_meta: Dict[str, Any] = {"mode": mode}
    local_before_context = ""
    local_after_context = ""

    if mode in {"text_range", "text_match"}:
        _, text_meta = _replace_selected_text_segment(
            str(source_payload.get("content") or ""),
            selection,
            replacement_text="__COMPONENT_EDIT_REPLACEMENT_PLACEHOLDER__",
        )
        # Track the exact segment currently selected for the LLM prompt.
        segment_start = int(text_meta.get("start", 0))
        segment_end = int(text_meta.get("end", 0))
        full_content = str(source_payload.get("content") or "")
        selected_value = full_content[segment_start:segment_end]
        current_snapshot = selected_value
        local_before_context = full_content[max(0, segment_start - _MAX_COMPONENT_EDIT_LOCAL_CONTEXT_CHARS):segment_start]
        local_after_context = full_content[segment_end:segment_end + _MAX_COMPONENT_EDIT_LOCAL_CONTEXT_CHARS]
    elif mode == "path":
        path = str(selection.get("path") or "").strip()
        tokens = _parse_component_path_tokens(path)
        if not tokens:
            raise ValueError("Invalid component_edit.selection.path")
        container, final_token = _resolve_component_path_container(source_payload, tokens)
        if isinstance(final_token, int):
            if not isinstance(container, list) or final_token < 0 or final_token >= len(container):
                raise ValueError("Path index is out of bounds")
            selected_value = container[final_token]
        else:
            if not isinstance(container, dict) or final_token not in container:
                raise ValueError("Path key does not exist")
            selected_value = container[final_token]
        current_snapshot = json.dumps(selected_value, ensure_ascii=False, indent=2)
        patch_meta["path"] = path
    else:
        raise ValueError(f"Unsupported component_edit selection mode: {mode}")

    wants_json = not isinstance(selected_value, str)
    output_contract = (
        "Return ONLY valid JSON for the replacement value. No prose."
        if wants_json
        else "Return ONLY the replacement text for the selected part. No prose."
    )
    existing_component_data = str(component_edit.get("existing_component_data") or "")
    selected_snapshot_bounded = current_snapshot[:8000]
    full_block_content = _trim_to_word_boundary(
        str(source_payload.get("content") or ""),
        _MAX_COMPONENT_EDIT_FULL_BLOCK_CONTENT_CHARS,
    )
    full_block_structured_context = _trim_to_word_boundary(
        _serialize_component_edit_data(
            {
                "block_type": source_payload.get("block_type"),
                "metadata": source_payload.get("metadata"),
            }
        ),
        _MAX_COMPONENT_EDIT_FULL_BLOCK_STRUCTURED_CHARS,
    )
    replacement_value: Any
    usage: Dict[str, Any] = {}

    deterministic_replacement = ""
    if not wants_json and str(component_edit.get("component_type") or "").lower() == "chart":
        deterministic_replacement = _build_deterministic_chart_replacement(component_edit)

    if deterministic_replacement:
        replacement_value = deterministic_replacement
        patch_meta["strategy"] = "deterministic_chart_conversion"
    else:
        prompt_messages = [
            {
                "role": "system",
                "content": (
                    "You are a precise editor. Edit only the selected fragment and preserve the intent/format."
                ),
            },
            {
                "role": "user",
                "content": "\n".join(
                    [
                        f"Component type: {component_edit.get('component_type') or 'component'}",
                        f"Operation: {component_edit.get('operation') or 'update'}",
                        f"User instruction: {component_edit.get('instruction') or user_message}",
                        f"Selection mode: {mode}",
                        "Selected fragment:",
                        selected_snapshot_bounded,
                        (
                            f"Local context before selection:\n{local_before_context}"
                            if local_before_context
                            else ""
                        ),
                        (
                            f"Local context after selection:\n{local_after_context}"
                            if local_after_context
                            else ""
                        ),
                        (
                            f"Full block content context:\n{full_block_content}"
                            if full_block_content
                            else ""
                        ),
                        (
                            f"Full block structured context:\n{full_block_structured_context}"
                            if full_block_structured_context
                            else ""
                        ),
                        (
                            f"Existing component data:\n{existing_component_data[:8000]}"
                            if existing_component_data
                            else ""
                        ),
                        output_contract,
                    ]
                ).strip(),
            },
        ]
        replacement_response = llm_chat(
            messages=prompt_messages,
            model=model,
            temperature=0.2,
            max_tokens=4000,
            include_reasoning=False,
            timeout=45,
        )
        usage = replacement_response.get("usage") or {}
        raw_replacement = str(replacement_response.get("content") or "")

        if wants_json:
            replacement_value = _extract_json_payload(raw_replacement)
        else:
            replacement_value = _strip_markdown_code_fence(raw_replacement)

    if mode in {"text_range", "text_match"}:
        updated_content, text_meta = _replace_selected_text_segment(
            str(source_payload.get("content") or ""),
            selection,
            replacement_text=str(replacement_value),
        )
        source_payload["content"] = updated_content
        patch_meta.update(text_meta)
        patch_meta["replacement_text"] = str(replacement_value)
    else:
        path_tokens = _parse_component_path_tokens(str(selection.get("path") or ""))
        container, final_token = _resolve_component_path_container(source_payload, path_tokens)
        if isinstance(final_token, int):
            container[final_token] = replacement_value
        else:
            container[final_token] = replacement_value
        patch_meta["replacement_type"] = type(replacement_value).__name__

    patched_block = type(source_block).from_dict(source_payload)
    return patched_block, usage, patch_meta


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


def handle_list_documents(event):
    """
    List non-image document attachments uploaded by the authenticated user.

    GET /documents?limit=100&include_preview=true
    """
    auth_user = _get_authenticated_user(event)
    params = event.get("queryStringParameters") or {}

    limit = _parse_bounded_int(
        params.get("limit"),
        default=100,
        minimum=1,
        maximum=_MAX_DOCUMENTS_LIST_LIMIT,
    )
    include_preview = str(params.get("include_preview", "true")).strip().lower() not in _FALSEY_ENV_VALUES

    seen_keys = set()
    documents: List[Dict[str, Any]] = []
    cursor = params.get("cursor") or None
    scanned_sessions = 0
    s3_client = get_aws_client("s3") if include_preview else None
    partial_failures = 0

    while len(documents) < limit and scanned_sessions < _MAX_DOCUMENTS_SESSION_SCAN:
        page_size = min(100, max(limit * 2, 20))
        try:
            page = session_store.list_by_user(auth_user.user_id, limit=page_size, cursor=cursor)
        except ValueError as e:
            return create_response(400, {"success": False, "error": str(e)})
        except Exception as e:
            logger.error(
                "handle_list_documents: page query failed for user_id=%s cursor=%s: %s",
                auth_user.user_id,
                cursor,
                e,
                exc_info=True,
            )
            if not documents:
                return create_response(500, {
                    "success": False,
                    "error": "Failed to retrieve documents. Please try again.",
                })
            partial_failures += 1
            break

        sessions = page.get("sessions") if isinstance(page, dict) else []
        if not isinstance(sessions, list) or not sessions:
            break

        for session_meta in sessions:
            if len(documents) >= limit or scanned_sessions >= _MAX_DOCUMENTS_SESSION_SCAN:
                break

            session_id = str((session_meta or {}).get("id") or "").strip()
            if not session_id:
                continue
            scanned_sessions += 1

            try:
                session = session_store.get(session_id)
            except Exception as e:
                partial_failures += 1
                logger.error(
                    "handle_list_documents: failed to load session_id=%s for user_id=%s: %s",
                    session_id,
                    auth_user.user_id,
                    e,
                    exc_info=True,
                )
                continue

            if not session or getattr(session, "is_hidden", False):
                continue

            session_title = str(getattr(session, "title", "") or "").strip()
            session_updated_at = str(getattr(session, "updated_at", "") or "").strip()
            messages = getattr(session, "messages", [])
            if not isinstance(messages, list):
                continue

            for msg in messages:
                if not isinstance(msg, dict) or msg.get("role") != "user":
                    continue
                attachments = msg.get("attachments")
                if not isinstance(attachments, list):
                    continue

                for attachment in attachments:
                    if len(documents) >= limit:
                        break
                    if not isinstance(attachment, dict):
                        continue

                    try:
                        name = str(attachment.get("name") or "").strip()
                        mime = str(attachment.get("type") or "").strip().lower()
                        if not name:
                            continue
                        if _is_image_attachment(name, mime):
                            continue

                        s3_key = str(attachment.get("s3_key") or "").strip()
                        s3_bucket = str(attachment.get("s3_bucket") or "").strip()
                        if s3_key and s3_bucket and _is_document_tombstoned(
                            auth_user.user_id,
                            s3_bucket=s3_bucket,
                            s3_key=s3_key,
                        ):
                            continue
                        if s3_key and s3_bucket:
                            dedupe_key = f"s3::{s3_bucket}/{s3_key}"
                        else:
                            dedupe_key = f"local::{name.lower()}::{mime}::{attachment.get('size_bytes')}"
                        if dedupe_key in seen_keys:
                            continue
                        seen_keys.add(dedupe_key)

                        size_value = attachment.get("size_bytes")
                        try:
                            size_bytes = int(size_value) if size_value is not None else None
                        except (TypeError, ValueError):
                            size_bytes = None

                        preview_text = str(attachment.get("preview_text") or "").strip()
                        if include_preview and not preview_text:
                            inline_content = attachment.get("content")
                            if isinstance(inline_content, str) and inline_content.strip():
                                preview_text = _clean_preview_text(inline_content)
                            elif s3_bucket and s3_key:
                                preview_bytes = _download_s3_preview_bytes(s3_client, s3_bucket, s3_key)
                                if preview_bytes:
                                    preview_text = _extract_document_preview(name, mime, preview_bytes)

                        document = {
                            "name": name,
                            "type": mime or "application/octet-stream",
                            "size_bytes": size_bytes,
                            "session_id": session_id,
                            "session_title": session_title,
                            "updated_at": session_updated_at,
                            "s3_key": s3_key or None,
                            "s3_bucket": s3_bucket or None,
                            "index_status": attachment.get("index_status"),
                            "index_error": attachment.get("index_error"),
                            "file_search_file_id": attachment.get("file_search_file_id"),
                        }
                        if preview_text:
                            document["preview_text"] = preview_text
                        documents.append(document)
                    except Exception as e:
                        partial_failures += 1
                        logger.error(
                            "handle_list_documents: failed to process attachment in session_id=%s user_id=%s: %s",
                            session_id,
                            auth_user.user_id,
                            e,
                            exc_info=True,
                        )

        cursor = page.get("next_cursor") if isinstance(page, dict) else None
        if not cursor:
            break

    payload = {
        "success": True,
        "documents": documents,
    }
    if partial_failures:
        payload["partial_data"] = True
        payload["partial_failures"] = partial_failures
    return create_response(200, payload)


def _safe_content_disposition_filename(value: str) -> str:
    name = str(value or "").strip()
    if not name:
        return "document"
    # Keep filename header safe and compact.
    name = name.replace("\\", "_").replace('"', "_")
    name = re.sub(r"[\r\n\t]+", " ", name).strip()
    return name[:180] or "document"


def _session_has_attachment(
    session: Any,
    *,
    s3_key: str,
    s3_bucket: str = "",
) -> bool:
    key = str(s3_key or "").strip()
    bucket = str(s3_bucket or "").strip()
    if not key:
        return False
    messages = getattr(session, "messages", [])
    if not isinstance(messages, list):
        return False
    for message in messages:
        if not isinstance(message, dict):
            continue
        attachments = message.get("attachments")
        if not isinstance(attachments, list):
            continue
        for attachment in attachments:
            if not isinstance(attachment, dict):
                continue
            att_key = str(attachment.get("s3_key") or "").strip()
            if att_key != key:
                continue
            att_bucket = str(attachment.get("s3_bucket") or "").strip()
            if not bucket or not att_bucket or bucket == att_bucket:
                return True
    return False


def _normalize_s3_location(raw_key: str, raw_bucket: str = "") -> Tuple[str, str]:
    """
    Normalize attachment/object references.

    Supports canonical keys, s3:// URLs, and common S3 HTTPS URL formats.
    Returns: (normalized_key, normalized_bucket)
    """
    key = str(raw_key or "").strip()
    bucket = str(raw_bucket or "").strip()
    if not key:
        return "", bucket

    # s3://bucket/key
    if key.startswith("s3://"):
        parsed = urlparse(key)
        parsed_bucket = str(parsed.netloc or "").strip()
        parsed_key = unquote(str(parsed.path or "").lstrip("/"))
        return parsed_key, (parsed_bucket or bucket)

    if key.startswith("http://") or key.startswith("https://"):
        parsed = urlparse(key)
        host = str(parsed.hostname or "").strip().lower()
        path = unquote(str(parsed.path or "").lstrip("/"))
        parsed_bucket = ""
        parsed_key = path

        # virtual-hosted style: <bucket>.s3.<region>.amazonaws.com/<key>
        if ".s3." in host and host.endswith(".amazonaws.com"):
            parsed_bucket = host.split(".s3.", 1)[0]
        # path style: s3.<region>.amazonaws.com/<bucket>/<key>
        elif host.startswith("s3.") and host.endswith(".amazonaws.com"):
            first_sep = path.find("/")
            if first_sep > 0:
                parsed_bucket = path[:first_sep]
                parsed_key = path[first_sep + 1 :]

        return parsed_key, (parsed_bucket or bucket)

    return key, bucket


def _find_attachment_location(session: Any, requested_key: str) -> Tuple[str, str]:
    """
    Find exact attachment location (key, bucket) inside a session.
    """
    req_key_norm, _ = _normalize_s3_location(requested_key, "")
    req_key_raw = str(requested_key or "").strip()
    if not req_key_norm and not req_key_raw:
        return "", ""

    messages = getattr(session, "messages", [])
    if not isinstance(messages, list):
        return "", ""

    for message in messages:
        if not isinstance(message, dict):
            continue
        attachments = message.get("attachments")
        if not isinstance(attachments, list):
            continue
        for attachment in attachments:
            if not isinstance(attachment, dict):
                continue
            att_key_raw = str(attachment.get("s3_key") or "").strip()
            if not att_key_raw:
                continue
            att_bucket_raw = str(attachment.get("s3_bucket") or "").strip()
            att_key_norm, att_bucket_norm = _normalize_s3_location(att_key_raw, att_bucket_raw)

            if att_key_raw == req_key_raw or (att_key_norm and att_key_norm == req_key_norm):
                return att_key_norm or att_key_raw, att_bucket_norm or att_bucket_raw

    return "", ""


def handle_delete_document(event):
    """
    Delete a user's uploaded document and mark it tombstoned.

    DELETE /documents?s3_key=...&s3_bucket=...&session_id=...
    """
    params = event.get("queryStringParameters") or {}
    s3_key = str(params.get("s3_key") or "").strip()
    s3_bucket = str(params.get("s3_bucket") or "").strip()
    session_id = str(params.get("session_id") or "").strip()
    s3_key, s3_bucket = _normalize_s3_location(s3_key, s3_bucket)

    auth_user = _get_authenticated_user(event)
    user_id = auth_user.user_id

    if not s3_key:
        return create_response(400, {"success": False, "error": "Missing s3_key"})
    env_assets_bucket = str(os.getenv("ASSETS_BUCKET") or "").strip()
    if not s3_bucket:
        s3_bucket = env_assets_bucket

    # Primary ownership check: modern uploads namespace
    key_owned = _upload_key_belongs_to_user(user_id, s3_key)
    key_in_owned_session = False

    # Legacy ownership fallback: allow delete when the key is attached to an owned session.
    if session_id:
        session = session_store.get(session_id)
        if not session:
            return create_response(404, {"success": False, "error": f"Session not found: {session_id}"})
        ownership_error = _enforce_session_owner(session, auth_user)
        if ownership_error:
            return ownership_error
        matched_key, matched_bucket = _find_attachment_location(session, s3_key)
        if matched_key:
            key_in_owned_session = True
            s3_key = matched_key
            if matched_bucket:
                s3_bucket = matched_bucket
        elif not key_owned:
            return create_response(403, {"success": False, "error": "Forbidden: attachment not found in session"})
    elif not key_owned:
        return create_response(403, {"success": False, "error": "Forbidden: s3_key does not belong to user"})

    if not key_owned and not key_in_owned_session:
        return create_response(403, {"success": False, "error": "Forbidden: s3_key does not belong to user"})
    if not s3_bucket:
        return create_response(500, {"success": False, "error": "ASSETS_BUCKET not configured"})

    _ensure_user_storage_backfilled(user_id)
    existing_tombstone = _get_document_tombstone(user_id, s3_bucket=s3_bucket, s3_key=s3_key)
    existing_status = str(existing_tombstone.get("status") or "").strip().lower()
    if existing_status in {_DOCUMENT_TOMBSTONE_STATUS_DELETED, _DOCUMENT_TOMBSTONE_STATUS_DELETING}:
        return create_response(
            200,
            {
                "success": True,
                "deleted": False,
                "storage": _load_user_storage_snapshot(user_id),
            },
        )

    table = get_upload_prep_table()
    if not table:
        return create_response(500, {"success": False, "error": "UPLOAD_PREP_TABLE not configured"})

    now_iso = datetime.utcnow().isoformat()
    tombstone_upload_id = _document_tombstone_upload_id(user_id, s3_bucket=s3_bucket, s3_key=s3_key)
    try:
        table.put_item(
            Item={
                "upload_id": tombstone_upload_id,
                "kind": _DOCUMENT_TOMBSTONE_KIND,
                "status": _DOCUMENT_TOMBSTONE_STATUS_DELETING,
                "owner_user_id": user_id,
                "s3_bucket": s3_bucket,
                "s3_key": s3_key,
                "size_bytes": max(0, _safe_int(existing_tombstone.get("size_bytes"), 0)),
                "created_at": str(existing_tombstone.get("created_at") or now_iso),
                "updated_at": now_iso,
            },
            ConditionExpression="attribute_not_exists(upload_id)",
        )
    except ClientError as exc:
        code = str(exc.response.get("Error", {}).get("Code") or "")
        if code != "ConditionalCheckFailedException":
            logger.error(
                "handle_delete_document: failed to create tombstone for user=%s key=%s bucket=%s: %s",
                user_id,
                s3_key,
                s3_bucket,
                exc,
                exc_info=True,
            )
            return create_response(500, {"success": False, "error": "Failed to delete document"})

        current = _get_document_tombstone(user_id, s3_bucket=s3_bucket, s3_key=s3_key)
        current_status = str(current.get("status") or "").strip().lower()
        if current_status in {_DOCUMENT_TOMBSTONE_STATUS_DELETED, _DOCUMENT_TOMBSTONE_STATUS_DELETING}:
            return create_response(
                200,
                {
                    "success": True,
                    "deleted": False,
                    "storage": _load_user_storage_snapshot(user_id),
                },
            )
        if current_status == _DOCUMENT_TOMBSTONE_STATUS_DELETE_FAILED:
            try:
                table.update_item(
                    Key={"upload_id": tombstone_upload_id},
                    UpdateExpression="SET #status = :deleting, #updated_at = :updated",
                    ConditionExpression="#status = :failed",
                    ExpressionAttributeNames={
                        "#status": "status",
                        "#updated_at": "updated_at",
                    },
                    ExpressionAttributeValues={
                        ":failed": _DOCUMENT_TOMBSTONE_STATUS_DELETE_FAILED,
                        ":deleting": _DOCUMENT_TOMBSTONE_STATUS_DELETING,
                        ":updated": now_iso,
                    },
                )
            except Exception:
                return create_response(500, {"success": False, "error": "Failed to delete document"})
        else:
            return create_response(500, {"success": False, "error": "Failed to delete document"})
    except Exception:
        return create_response(500, {"success": False, "error": "Failed to delete document"})

    s3 = get_aws_client("s3")
    size_bytes = 0
    try:
        try:
            head = s3.head_object(Bucket=s3_bucket, Key=s3_key)
            size_bytes = max(0, _safe_int(head.get("ContentLength"), 0))
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code") or "")
            if code not in {"404", "NoSuchKey", "NotFound"}:
                raise

        try:
            s3.delete_object(Bucket=s3_bucket, Key=s3_key)
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code") or "")
            if code not in {"404", "NoSuchKey", "NotFound"}:
                raise

        if size_bytes > 0:
            _decrement_used_storage(user_id, used_size_bytes=size_bytes)

        table.update_item(
            Key={"upload_id": tombstone_upload_id},
            UpdateExpression=(
                "SET #status = :deleted, "
                "#size = :size, "
                "#deleted_at = :deleted_at, "
                "#updated_at = :updated"
            ),
            ExpressionAttributeNames={
                "#status": "status",
                "#size": "size_bytes",
                "#deleted_at": "deleted_at",
                "#updated_at": "updated_at",
            },
            ExpressionAttributeValues={
                ":deleted": _DOCUMENT_TOMBSTONE_STATUS_DELETED,
                ":size": size_bytes,
                ":deleted_at": datetime.utcnow().isoformat(),
                ":updated": datetime.utcnow().isoformat(),
            },
        )

        return create_response(
            200,
            {
                "success": True,
                "deleted": True,
                "storage": _load_user_storage_snapshot(user_id),
            },
        )
    except Exception as exc:
        logger.error(
            "handle_delete_document: failed delete for user=%s key=%s bucket=%s: %s",
            user_id,
            s3_key,
            s3_bucket,
            exc,
            exc_info=True,
        )
        try:
            table.update_item(
                Key={"upload_id": tombstone_upload_id},
                UpdateExpression="SET #status = :failed, #updated_at = :updated",
                ExpressionAttributeNames={
                    "#status": "status",
                    "#updated_at": "updated_at",
                },
                ExpressionAttributeValues={
                    ":failed": _DOCUMENT_TOMBSTONE_STATUS_DELETE_FAILED,
                    ":updated": datetime.utcnow().isoformat(),
                },
            )
        except Exception:
            pass
        return create_response(500, {"success": False, "error": "Failed to delete document"})


def handle_get_document_download_url(event):
    """
    Generate a presigned download URL for a user's uploaded document.

    GET /documents/download?s3_key=...&s3_bucket=...&name=...&type=...&disposition=attachment|inline
    """
    params = event.get("queryStringParameters") or {}
    s3_key = str(params.get("s3_key") or "").strip()
    s3_bucket = str(params.get("s3_bucket") or "").strip()
    session_id = str(params.get("session_id") or "").strip()
    s3_key, s3_bucket = _normalize_s3_location(s3_key, s3_bucket)
    filename = _safe_content_disposition_filename(params.get("name"))
    mime = str(params.get("type") or "").strip()
    disposition = str(params.get("disposition") or "attachment").strip().lower()
    if disposition not in {"attachment", "inline"}:
        disposition = "attachment"
    guessed_mime, _ = mimetypes.guess_type(filename)
    if not mime:
        mime = guessed_mime or "application/octet-stream"
    # Older stored records can keep generic MIME values; force PDF for preview URLs.
    if disposition == "inline" and filename.lower().endswith(".pdf"):
        mime = "application/pdf"

    auth_user = _get_authenticated_user(event)

    if not s3_key:
        return create_response(400, {"success": False, "error": "Missing s3_key"})
    env_assets_bucket = str(os.getenv("ASSETS_BUCKET") or "").strip()
    if not s3_bucket:
        s3_bucket = env_assets_bucket

    # Primary ownership check: modern uploads namespace
    key_owned = _upload_key_belongs_to_user(auth_user.user_id, s3_key)
    key_in_owned_session = False

    # Legacy ownership fallback: allow access when the key is attached to a session owned by this user.
    if session_id:
        session = session_store.get(session_id)
        if not session:
            return create_response(404, {"success": False, "error": f"Session not found: {session_id}"})
        ownership_error = _enforce_session_owner(session, auth_user)
        if ownership_error:
            return ownership_error
        matched_key, matched_bucket = _find_attachment_location(session, s3_key)
        if matched_key:
            key_in_owned_session = True
            s3_key = matched_key
            if matched_bucket:
                s3_bucket = matched_bucket
        elif not key_owned:
            return create_response(403, {"success": False, "error": "Forbidden: attachment not found in session"})
    elif not key_owned:
        return create_response(403, {"success": False, "error": "Forbidden: s3_key does not belong to user"})

    if not key_owned and not key_in_owned_session:
        return create_response(403, {"success": False, "error": "Forbidden: s3_key does not belong to user"})
    if not s3_bucket:
        return create_response(500, {"success": False, "error": "ASSETS_BUCKET not configured"})
    if _is_document_tombstoned(auth_user.user_id, s3_bucket=s3_bucket, s3_key=s3_key):
        return create_response(410, {"success": False, "error": "Document has been deleted"})

    try:
        s3 = get_aws_client("s3")
        download_url = s3.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": s3_bucket,
                "Key": s3_key,
                "ResponseContentDisposition": f'{disposition}; filename="{filename}"',
                "ResponseContentType": mime,
            },
            ExpiresIn=3600,
        )
        return create_response(200, {"success": True, "download_url": download_url})
    except Exception as e:
        logger.error("handle_get_document_download_url: failed for key=%s bucket=%s: %s", s3_key, s3_bucket, e, exc_info=True)
        return create_response(500, {"success": False, "error": "Failed to generate download link"})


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
    if not session or session.is_hidden:
        return create_response(404, {
            "success": False,
            "error": f"Session not found: {session_id}",
        })

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error
    
    # Convert to dict, strip internal/system messages, and regenerate expired video URLs.
    session_dict = _sanitize_session_for_client(session.to_dict())
    session_dict["blocks"] = regenerate_video_urls_in_blocks(session_dict.get("blocks", []))
    
    return create_response(200, {
        "success": True,
        "session": session_dict,
    })


def _sanitize_session_for_client(session_dict: Dict[str, Any]) -> Dict[str, Any]:
    """Remove internal-only session fields before returning to client APIs."""
    if not isinstance(session_dict, dict):
        return {}

    sanitized = dict(session_dict)
    raw_messages = sanitized.get("messages")
    if not isinstance(raw_messages, list):
        sanitized["messages"] = []
        return sanitized

    safe_messages: List[Dict[str, Any]] = []
    for message in raw_messages:
        if not isinstance(message, dict):
            continue
        role = str(message.get("role") or "").strip().lower()
        if role not in {"user", "assistant"}:
            continue
        safe_messages.append(message)

    sanitized["messages"] = safe_messages
    return sanitized


def _generate_share_token() -> str:
    raw = os.urandom(_SHARE_TOKEN_MIN_BYTES)
    return base64.urlsafe_b64encode(raw).decode("utf-8").rstrip("=")


def _hash_share_token(token: str) -> str:
    normalized = str(token or "").strip()
    if not normalized:
        return ""
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _normalize_share_token(token: Any) -> str:
    normalized = unquote(str(token or "").strip())
    if not normalized:
        return ""
    normalized = normalized.split("?", 1)[0].split("#", 1)[0].strip().strip("/")
    return normalized


def _share_token_from_event(event: Dict[str, Any]) -> str:
    path_params = event.get("pathParameters") or {}
    if isinstance(path_params, dict):
        direct = _normalize_share_token(path_params.get("token"))
        if direct:
            return direct

        for proxy_key in ("proxy", "proxy+"):
            proxy_value = _normalize_share_token(path_params.get(proxy_key))
            if not proxy_value:
                continue
            for marker in ("session/shares/", "/session/shares/"):
                if marker in proxy_value:
                    extracted = _normalize_share_token(proxy_value.split(marker, 1)[1].split("/", 1)[0])
                    if extracted:
                        return extracted
            if "/" not in proxy_value:
                return proxy_value

    params = event.get("queryStringParameters") or {}
    if isinstance(params, dict):
        query_token = _normalize_share_token(params.get("token"))
        if query_token:
            return query_token

    marker = "/session/shares/"
    path_candidates: List[str] = []
    for candidate in (
        event.get("path"),
        event.get("rawPath"),
        ((event.get("requestContext") or {}).get("path") if isinstance(event.get("requestContext"), dict) else None),
        ((((event.get("requestContext") or {}).get("http") or {}).get("path")) if isinstance((event.get("requestContext") or {}), dict) else None),
    ):
        value = str(candidate or "").strip()
        if value:
            path_candidates.append(value)

    for path in path_candidates:
        if marker not in path:
            continue
        extracted = _normalize_share_token(path.split(marker, 1)[1].split("/", 1)[0])
        if extracted:
            return extracted
    return ""


def _is_public_share_get_request(event: Dict[str, Any], method: str, resource: str, path: str) -> bool:
    if method != "GET":
        return False
    if resource == "/session/shares/{token}":
        return True
    token = _share_token_from_event(event)
    if not token:
        return False
    params = event.get("queryStringParameters") or {}
    has_query_token = isinstance(params, dict) and bool(str(params.get("token") or "").strip())
    if has_query_token:
        return True
    return "/session/shares/" in str(path or "")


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
    if SHARE_PUBLIC_BASE_URL:
        return f"{SHARE_PUBLIC_BASE_URL}/shared?token={token}"
    origin = _resolve_cors_origin(event)
    if origin:
        return f"{origin}/shared?token={token}"
    return f"/shared?token={token}"


def _prune_share_read_access_log(cutoff: float) -> None:
    for key, history in list(_share_read_access_log.items()):
        fresh = [ts for ts in history if ts >= cutoff]
        if fresh:
            _share_read_access_log[key] = fresh
        else:
            _share_read_access_log.pop(key, None)

    if len(_share_read_access_log) <= _SHARE_READ_RATE_LIMIT_MAX_TRACKED_KEYS:
        return

    ordered = sorted(
        _share_read_access_log.items(),
        key=lambda item: item[1][-1] if item[1] else 0.0,
    )
    remove_count = len(_share_read_access_log) - _SHARE_READ_RATE_LIMIT_TARGET_KEYS
    for key, _ in ordered[:max(0, remove_count)]:
        _share_read_access_log.pop(key, None)


def _share_read_rate_limited(token_hash: str) -> bool:
    if not token_hash:
        return False
    now = time.time()
    cutoff = now - _SHARE_READ_RATE_LIMIT_WINDOW_SECONDS
    _prune_share_read_access_log(cutoff)
    history = _share_read_access_log.get(token_hash, [])
    if len(history) >= _SHARE_READ_RATE_LIMIT_MAX_REQUESTS:
        _share_read_access_log[token_hash] = history
        return True
    history.append(now)
    _share_read_access_log[token_hash] = history
    _prune_share_read_access_log(cutoff)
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


def _build_component_analysis_id(
    source_block_id: str,
    component_type: str,
    action: str,
    instruction: str,
    component_data_json: str,
) -> str:
    digest = hashlib.sha256(
        f"{source_block_id}|{component_type}|{action}|{instruction}|{component_data_json}".encode("utf-8")
    ).hexdigest()
    return f"analysis_{digest[:20]}"


def _append_item_change_record(session: Any, record: Dict[str, Any]) -> None:
    if not session or not isinstance(record, dict):
        return
    existing = getattr(session, "item_change_records", None)
    if not isinstance(existing, list):
        existing = []
    existing.append(record)
    if len(existing) > _MAX_ITEM_CHANGE_RECORDS:
        existing = existing[-_MAX_ITEM_CHANGE_RECORDS:]
    session.item_change_records = existing


def _build_item_change_record(
    *,
    event_type: str,
    action: str,
    source_block_id: str = "",
    target_block_id: str = "",
    component_type: str = "",
    update_mode: str = "",
    instruction: str = "",
    session_id: str = "",
    job_id: str = "",
    metadata: Optional[Dict[str, Any]] = None,
    changed_at: Optional[str] = None,
) -> Dict[str, Any]:
    ts = (changed_at or datetime.utcnow().isoformat()).strip() or datetime.utcnow().isoformat()
    record: Dict[str, Any] = {
        "change_id": f"change_{uuid.uuid4().hex[:20]}",
        "event_type": str(event_type or "").strip(),
        "action": str(action or "").strip(),
        "source_block_id": str(source_block_id or "").strip(),
        "target_block_id": str(target_block_id or "").strip(),
        "component_type": str(component_type or "").strip(),
        "update_mode": str(update_mode or "").strip(),
        "instruction": _trim_to_word_boundary(str(instruction or "").strip(), 600),
        "session_id": str(session_id or "").strip(),
        "job_id": str(job_id or "").strip(),
        "updated_at": ts,
    }
    if isinstance(metadata, dict) and metadata:
        record["metadata"] = metadata
    return record


def _normalize_component_analysis_payload(raw_body: Any) -> Dict[str, Any]:
    if not isinstance(raw_body, dict):
        return {}

    session_id = _normalize_text(raw_body.get("session_id"), _MAX_COMPONENT_EDIT_FIELD_CHARS)
    source_block_id = _normalize_text(raw_body.get("source_block_id"), _MAX_COMPONENT_EDIT_FIELD_CHARS)
    component_type = _normalize_text(
        raw_body.get("component_type"),
        _MAX_COMPONENT_EDIT_FIELD_CHARS,
    ).lower()
    action = _normalize_text(raw_body.get("action") or "analyze", 40).lower()
    instruction = _normalize_text(
        raw_body.get("instruction") or "Analyze this component in context.",
        _MAX_COMPONENT_ANALYSIS_INSTRUCTION_CHARS,
    )
    component_data = _serialize_component_edit_data(raw_body.get("component_data"))
    model = _normalize_text(raw_body.get("model"), 80)

    normalized = {
        "session_id": session_id,
        "source_block_id": source_block_id,
        "component_type": component_type,
        "action": action,
        "instruction": instruction,
        "component_data": component_data,
    }
    if model:
        normalized["model"] = model
    return normalized


def handle_session_component_analysis(event):
    """
    Analyze a component and persist analysis records in session metadata only.

    POST /session/analysis
    """
    try:
        body = json.loads(event.get("body", "{}"))
    except (TypeError, json.JSONDecodeError):
        return create_response(400, {"error": "Invalid JSON body"})

    payload = _normalize_component_analysis_payload(body)
    session_id = str(payload.get("session_id") or "").strip()
    source_block_id = str(payload.get("source_block_id") or "").strip()
    component_type = str(payload.get("component_type") or "").strip().lower()
    action = str(payload.get("action") or "").strip().lower()
    instruction = str(payload.get("instruction") or "").strip()
    component_data_json = str(payload.get("component_data") or "")

    if not session_id:
        return create_response(400, {"error": "Missing 'session_id'"})
    if not source_block_id:
        return create_response(400, {"error": "Missing 'source_block_id'"})
    if component_type not in {"table", "graph", "image"}:
        return create_response(400, {"error": "component_type must be one of: table, graph, image"})
    if action != "analyze":
        return create_response(400, {"error": "Only 'analyze' action is supported"})

    auth_user = _get_authenticated_user(event)
    session = session_store.get(session_id)
    if not session or session.is_hidden:
        return create_response(404, {"success": False, "error": f"Session not found: {session_id}"})

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error

    source_block = find_block_by_id(session.blocks, source_block_id)
    if not source_block:
        return create_response(404, {"success": False, "error": f"Source block not found: {source_block_id}"})

    analysis_id = _build_component_analysis_id(
        source_block_id=source_block_id,
        component_type=component_type,
        action=action,
        instruction=instruction,
        component_data_json=component_data_json[:_MAX_COMPONENT_ANALYSIS_DATA_CHARS],
    )

    existing_records = session.analysis_records if isinstance(getattr(session, "analysis_records", None), list) else []
    for record in existing_records:
        if not isinstance(record, dict):
            continue
        if str(record.get("analysis_id") or "") != analysis_id:
            continue
        return create_response(
            200,
            {
                "success": True,
                "analysis_id": analysis_id,
                "source_block_id": source_block_id,
                "component_type": component_type,
                "action": action,
                "content": str(record.get("content") or ""),
                "cached": True,
                "updated_at": str(record.get("updated_at") or ""),
            },
        )

    model = str(payload.get("model") or os.getenv("OPENAI_MODEL", "gpt-5.4")).strip()
    if not _is_allowed_model(model):
        return create_response(400, {
            "error": f"Model '{model}' is not allowed",
            "allowed_models": _allowed_model_hints(),
        })

    source_block_content = _trim_to_word_boundary(
        str(source_block.content or ""),
        _MAX_COMPONENT_EDIT_FULL_BLOCK_CONTENT_CHARS,
    )
    component_data_context = _trim_to_word_boundary(
        component_data_json,
        _MAX_COMPONENT_ANALYSIS_DATA_CHARS,
    )

    messages = [
        {
            "role": "system",
            "content": (
                "You are an analytical tutor. Explain the component clearly and concisely.\n"
                "Focus on what the learner should notice, how to interpret it, and practical caveats.\n"
                "Return plain markdown only."
            ),
        },
        {
            "role": "user",
            "content": "\n".join(
                [
                    f"Component type: {component_type}",
                    f"Requested action: {action}",
                    f"Instruction: {instruction}",
                    "",
                    "Source block content:",
                    source_block_content or "No source content available.",
                    "",
                    "Structured component data (JSON/text):",
                    component_data_context or "No structured component data provided.",
                ]
            ),
        },
    ]

    try:
        response = llm_chat(
            messages=messages,
            model=model,
            max_tokens=1200,
            include_reasoning=False,
            timeout=45,
        )
        content = str((response or {}).get("content") or "").strip() or "No analysis generated."
    except Exception as exc:
        logger.error("Component analysis failed: %s", exc)
        return create_response(500, {"success": False, "error": "Failed to generate component analysis"})

    updated_at = datetime.utcnow().isoformat()
    analysis_record = {
        "analysis_id": analysis_id,
        "source_block_id": source_block_id,
        "component_type": component_type,
        "action": action,
        "content": content,
        "updated_at": updated_at,
    }

    session.analysis_records = [r for r in existing_records if isinstance(r, dict) and str(r.get("analysis_id") or "") != analysis_id]
    session.analysis_records.append(analysis_record)
    if len(session.analysis_records) > 500:
        session.analysis_records = session.analysis_records[-500:]
    _append_item_change_record(
        session,
        _build_item_change_record(
            event_type="component_analysis",
            action=action,
            source_block_id=source_block_id,
            target_block_id=source_block_id,
            component_type=component_type,
            update_mode="upsert",
            instruction=instruction,
            session_id=session_id,
            metadata={"analysis_id": analysis_id, "cached": False},
            changed_at=updated_at,
        ),
    )
    session.updated_at = updated_at
    session_store.save(session)

    return create_response(
        200,
        {
            "success": True,
            "analysis_id": analysis_id,
            "source_block_id": source_block_id,
            "component_type": component_type,
            "action": action,
            "content": content,
            "cached": False,
            "updated_at": updated_at,
        },
    )


def handle_list_session_component_analysis(event):
    """
    List stored component analysis records from session metadata.

    GET /session/analysis?id=<session_id>&source_block_id=...&component_type=...&action=...
    """
    session_id = _resolve_session_id(event)
    if not session_id:
        return create_response(400, {"error": "Missing session id. Provide query parameter 'id' or body field 'session_id'."})

    auth_user = _get_authenticated_user(event)
    session = session_store.get(session_id)
    if not session or session.is_hidden:
        return create_response(404, {"success": False, "error": f"Session not found: {session_id}"})

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error

    params = event.get("queryStringParameters") or {}
    source_block_id = _normalize_text((params or {}).get("source_block_id"), _MAX_COMPONENT_EDIT_FIELD_CHARS)
    component_type = _normalize_text((params or {}).get("component_type"), _MAX_COMPONENT_EDIT_FIELD_CHARS).lower()
    action = _normalize_text((params or {}).get("action"), 40).lower()

    records = session.analysis_records if isinstance(getattr(session, "analysis_records", None), list) else []
    filtered: List[Dict[str, Any]] = []
    for record in records:
        if not isinstance(record, dict):
            continue
        if source_block_id and str(record.get("source_block_id") or "") != source_block_id:
            continue
        if component_type and str(record.get("component_type") or "").lower() != component_type:
            continue
        if action and str(record.get("action") or "").lower() != action:
            continue
        filtered.append(record)

    return create_response(
        200,
        {
            "success": True,
            "session_id": session_id,
            "analysis_records": filtered,
        },
    )


def handle_list_session_item_changes(event):
    """
    List stored item change records from session metadata.

    GET /session/changes?id=<session_id>&source_block_id=...&target_block_id=...&event_type=...&action=...
    """
    session_id = _resolve_session_id(event)
    if not session_id:
        return create_response(400, {"error": "Missing session id. Provide query parameter 'id' or body field 'session_id'."})

    auth_user = _get_authenticated_user(event)
    session = session_store.get(session_id)
    if not session or session.is_hidden:
        return create_response(404, {"success": False, "error": f"Session not found: {session_id}"})

    ownership_error = _enforce_session_owner(session, auth_user)
    if ownership_error:
        return ownership_error

    params = event.get("queryStringParameters") or {}
    source_block_id = _normalize_text((params or {}).get("source_block_id"), _MAX_COMPONENT_EDIT_FIELD_CHARS)
    target_block_id = _normalize_text((params or {}).get("target_block_id"), _MAX_COMPONENT_EDIT_FIELD_CHARS)
    component_type = _normalize_text((params or {}).get("component_type"), _MAX_COMPONENT_EDIT_FIELD_CHARS).lower()
    event_type = _normalize_text((params or {}).get("event_type"), 40).lower()
    action = _normalize_text((params or {}).get("action"), 40).lower()
    limit_raw = _normalize_text((params or {}).get("limit"), 10)
    try:
        limit = int(limit_raw) if limit_raw else 200
    except Exception:
        limit = 200
    limit = max(1, min(1000, limit))

    records = session.item_change_records if isinstance(getattr(session, "item_change_records", None), list) else []
    filtered: List[Dict[str, Any]] = []
    for record in records:
        if not isinstance(record, dict):
            continue
        if source_block_id and str(record.get("source_block_id") or "") != source_block_id:
            continue
        if target_block_id and str(record.get("target_block_id") or "") != target_block_id:
            continue
        if component_type and str(record.get("component_type") or "").lower() != component_type:
            continue
        if event_type and str(record.get("event_type") or "").lower() != event_type:
            continue
        if action and str(record.get("action") or "").lower() != action:
            continue
        filtered.append(record)
    if len(filtered) > limit:
        filtered = filtered[-limit:]

    return create_response(
        200,
        {
            "success": True,
            "session_id": session_id,
            "item_change_records": filtered,
        },
    )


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
    if not session or session.is_hidden:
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
    Soft-delete a session (mark as hidden).

    DELETE /session?id=uuid
    """
    session_id = _resolve_session_id(event)
    if not session_id:
        return create_response(400, {"error": "Missing session id. Provide query parameter 'id' or body field 'id'."})

    auth_user = _get_authenticated_user(event)
    session = session_store.get(session_id)
    if not session or session.is_hidden:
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


_ONBOARDING_GOAL_VALUES = {
    "curiosity",
    "personal_growth",
    "building_projects",
    "school_work",
    "career_work",
}

_ONBOARDING_DISCOVERY_SOURCE_VALUES = {
    "linkedin",
    "twitter",
    "reddit",
    "instagram",
    "tiktok",
    "search",
    "friends_family",
    "product_hunt",
    "others",
}

_ONBOARDING_ROLE_VALUES = {
    "student",
    "founder",
    "engineer",
    "mathematician",
    "scientist",
    "it_tech",
    "philosopher",
    "creative",
    "legal",
    "finance",
    "marketing",
}


def _normalize_memory_string_list(value: Any, item_max_len: int = 80) -> List[str]:
    if not isinstance(value, list):
        return []
    normalized: List[str] = []
    seen = set()
    for item in value:
        text = _normalize_text(item, item_max_len).lower()
        if not text or text in seen:
            continue
        seen.add(text)
        normalized.append(text)
    return normalized


def handle_update_memory(event):
    """
    Save persisted user memory/profile fields (patch semantics).

    Legacy body is still supported:
      {"name": "...", "dob": "YYYY-MM-DD", "interest": "..."}

    New onboarding/profile patch keys include:
      first_name, last_name, nickname, preferred_name
      onboarding_goals (list)
      discovery_source, discovery_source_other
      user_role
      background_level
      complete_onboarding (bool)
    """
    auth_user = _get_authenticated_user(event)

    try:
        body = json.loads(event.get("body", "{}"))
    except (TypeError, json.JSONDecodeError):
        return create_response(400, {"success": False, "error": "Invalid JSON body"})

    if not isinstance(body, dict):
        return create_response(400, {"success": False, "error": "Invalid JSON body"})

    fallback_payload: Dict[str, Any] = {}

    # Backward compatibility for legacy memory payloads.
    legacy_keys = {"name", "dob", "interest"}
    if legacy_keys.issubset(set(body.keys())):
        name = _normalize_text(body.get("name"), 120)
        dob = _normalize_text(body.get("dob"), 20)
        interest = _normalize_text(body.get("interest"), 400)

        if not name:
            return create_response(400, {"success": False, "error": "Missing required field: name"})
        if not dob:
            return create_response(400, {"success": False, "error": "Missing required field: dob"})
        if not interest:
            return create_response(400, {"success": False, "error": "Missing required field: interest"})

        if not re.match(r"^\d{4}-\d{2}-\d{2}$", dob):
            return create_response(400, {"success": False, "error": "Invalid dob format. Use YYYY-MM-DD."})
        try:
            datetime.strptime(dob, "%Y-%m-%d")
        except ValueError:
            return create_response(400, {"success": False, "error": "Invalid dob value. Use a real calendar date."})

        legacy_payload = {
            "name": name,
            "dob": dob,
            "interest": interest,
        }
        fallback_payload = legacy_payload
        _persist_user_profile(auth_user.user_id, legacy_payload, email=auth_user.email)
    else:
        existing_memory = _load_saved_user_profile(auth_user.user_id)
        if not isinstance(existing_memory, dict):
            existing_memory = {}
        existing_memory = {k: v for k, v in existing_memory.items() if not str(k).startswith("__")}

        payload: Dict[str, Any] = {}

        for field_name in ("first_name", "last_name", "nickname", "preferred_name"):
            if field_name in body:
                payload[field_name] = _normalize_text(body.get(field_name), 120)

        if "background_level" in body:
            payload["background_level"] = _normalize_text(body.get("background_level"), 2000)

        if "discovery_source" in body:
            discovery_source = _normalize_text(body.get("discovery_source"), 120).lower()
            if discovery_source and discovery_source not in _ONBOARDING_DISCOVERY_SOURCE_VALUES:
                return create_response(400, {"success": False, "error": f"Invalid discovery_source: {discovery_source}"})
            payload["discovery_source"] = discovery_source

        if "discovery_source_other" in body:
            payload["discovery_source_other"] = _normalize_text(body.get("discovery_source_other"), 200)

        if "user_role" in body:
            user_role = _normalize_text(body.get("user_role"), 120).lower()
            if user_role and user_role not in _ONBOARDING_ROLE_VALUES:
                return create_response(400, {"success": False, "error": f"Invalid user_role: {user_role}"})
            payload["user_role"] = user_role

        if "onboarding_goals" in body:
            if not isinstance(body.get("onboarding_goals"), list):
                return create_response(400, {"success": False, "error": "onboarding_goals must be an array"})
            goals = _normalize_memory_string_list(body.get("onboarding_goals"), 80)
            for goal in goals:
                if goal not in _ONBOARDING_GOAL_VALUES:
                    return create_response(400, {"success": False, "error": f"Invalid onboarding goal: {goal}"})
            payload["onboarding_goals"] = goals

        complete_onboarding = False
        if "complete_onboarding" in body:
            if not isinstance(body.get("complete_onboarding"), bool):
                return create_response(400, {"success": False, "error": "complete_onboarding must be a boolean"})
            complete_onboarding = bool(body.get("complete_onboarding"))

        if "first_name" in payload or "nickname" in payload:
            first_name_for_alias = _normalize_text(payload.get("first_name", existing_memory.get("first_name")), 120)
            nickname_for_alias = _normalize_text(payload.get("nickname", existing_memory.get("nickname")), 120)
            payload["preferred_name"] = nickname_for_alias or first_name_for_alias

        if complete_onboarding:
            merged = {**existing_memory, **payload}
            first_name = _normalize_text(merged.get("first_name"), 120)
            last_name = _normalize_text(merged.get("last_name"), 120)
            user_role = _normalize_text(merged.get("user_role"), 120).lower()
            discovery_source = _normalize_text(merged.get("discovery_source"), 120).lower()
            discovery_source_other = _normalize_text(merged.get("discovery_source_other"), 200)
            goals = _normalize_memory_string_list(merged.get("onboarding_goals"), 80)

            if not first_name:
                return create_response(400, {"success": False, "error": "Missing required field: first_name"})
            if not last_name:
                return create_response(400, {"success": False, "error": "Missing required field: last_name"})
            if not user_role:
                return create_response(400, {"success": False, "error": "Missing required field: user_role"})
            if user_role not in _ONBOARDING_ROLE_VALUES:
                return create_response(400, {"success": False, "error": f"Invalid user_role: {user_role}"})
            if not discovery_source:
                return create_response(400, {"success": False, "error": "Missing required field: discovery_source"})
            if discovery_source not in _ONBOARDING_DISCOVERY_SOURCE_VALUES:
                return create_response(400, {"success": False, "error": f"Invalid discovery_source: {discovery_source}"})
            if not goals:
                return create_response(400, {"success": False, "error": "Missing required field: onboarding_goals"})
            for goal in goals:
                if goal not in _ONBOARDING_GOAL_VALUES:
                    return create_response(400, {"success": False, "error": f"Invalid onboarding goal: {goal}"})
            if discovery_source == "others" and not discovery_source_other:
                return create_response(400, {"success": False, "error": "Missing required field: discovery_source_other"})

            payload["onboarding_version"] = "v1"
            payload["onboarding_completed_at"] = datetime.utcnow().isoformat()

        if payload:
            fallback_payload = payload
            _persist_user_profile(auth_user.user_id, payload, email=auth_user.email)

    memory = _load_saved_user_profile(auth_user.user_id)
    if isinstance(memory, dict):
        memory = {k: v for k, v in memory.items() if not str(k).startswith("__")}

    return create_response(
        200,
        {
            "success": True,
            "user_id": auth_user.user_id,
            "memory": memory if isinstance(memory, dict) else fallback_payload,
            "has_memory": bool(isinstance(memory, dict) and memory),
        },
    )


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
    _get_authenticated_user(event)

    return create_response(
        200,
        {
            "success": True,
            "beta_access": True,
            "reason_code": "BETA_ACCESS_DISABLED",
            "source": "global",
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

    GET /images?query=...&limit=3&source=brave|wiki|all
    POST /images  Body: {"query": "...", "limit": 3, "source": "brave"}

    source: "brave" (default), "wiki", or "all" (merge results from both)
    """
    method = event.get("httpMethod")
    if method == "GET":
        params = event.get("queryStringParameters") or {}
        query = params.get("query", "")
        raw_limit = params.get("limit", 3)
        source = params.get("source", "brave").lower()
    elif method == "POST":
        try:
            body = json.loads(event.get("body", "{}"))
        except json.JSONDecodeError:
            return create_response(400, {"error": "Invalid JSON body"})
        query = body.get("query", "")
        raw_limit = body.get("limit", 3)
        source = str(body.get("source", "brave")).lower()
    else:
        return create_response(405, {"error": f"Method not allowed: {method}"})

    try:
        limit = int(raw_limit)
    except (TypeError, ValueError):
        return create_response(400, {"error": "Invalid 'limit' parameter; must be an integer"})

    if not query:
        return create_response(400, {"error": "Missing 'query' parameter"})

    if source not in {"brave", "wiki", "all"}:
        return create_response(400, {"error": "Invalid 'source' parameter; must be 'brave', 'wiki', or 'all'"})

    if source == "all":
        # Merge results from both sources, deduplicating by URL
        brave_result = execute_tool("search_brave_images", {"query": query, "limit": limit})
        wiki_result = execute_tool("search_wiki_images", {"query": query, "limit": limit})
        merged = []
        seen = set()
        for res in [brave_result, wiki_result]:
            for img in res.get("images", []):
                url = img.get("url", "")
                if url and url not in seen:
                    seen.add(url)
                    merged.append(img)
        if merged:
            return create_response(200, {"success": True, "images": merged[:limit * 2], "source": "all"})
        return create_response(404, {"success": False, "error": f"No valid images found for '{query}'"})

    tool_name = "search_brave_images" if source == "brave" else "search_wiki_images"
    result = execute_tool(tool_name, {"query": query, "limit": limit})
    result["source"] = source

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

def handle_get_status(event):
    """
    Get user token usage status.
    
    GET /status
    """
    auth_user = _get_authenticated_user(event)
    storage = _ensure_user_storage_backfilled(auth_user.user_id)
    try:
        user = user_store.get(auth_user.user_id)
    except Exception:
        user = None
    
    limit = int(os.environ.get("MAX_USER_TOKENS", "5000000"))
    if not user:
        return create_response(200, {
            "success": True,
            "usage": {
                "total_tokens_used": 0,
                "limit": limit,
                "reset_date": _now_us_eastern().strftime("%Y-%m-%d")
            },
            "storage": storage,
        })
        
    # Apply time-based reset checks before returning the total
    tokens_used = _check_and_reset_token_usage(user)
    
    return create_response(200, {
        "success": True,
        "usage": {
            "total_tokens_used": tokens_used,
            "limit": limit,
            "reset_date": user.metadata.get("token_reset_date", "")
        },
        "storage": storage,
    })


def create_async_job(
    session_id,
    user_message,
    model,
    action,
    parent_block_id=None,
    context_block_id=None,
    files=None,
    prepared_uploads=None,
    prepared_bundle_id=None,
    highlight_context=None,
    component_edit=None,
    web_search=False,
    owner_user_id="",
    topic_name=None,
    requested_content_types=None,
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
        has_files=bool(files or prepared_uploads),
        component_edit_type=str((component_edit or {}).get("component_type") or ""),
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
        "context_block_id": context_block_id,
        "owner_user_id": owner_user_id or "",
    }
    if files:
        payload["files"] = files
    if prepared_uploads:
        payload["prepared_uploads"] = prepared_uploads
    if prepared_bundle_id:
        payload["prepared_bundle_id"] = prepared_bundle_id
    if highlight_context:
        payload["highlight_context"] = highlight_context
    if component_edit:
        payload["component_edit"] = component_edit
    payload["web_search"] = bool(web_search)
    if topic_name:
        payload["topic_name"] = topic_name
    if requested_content_types:
        payload["requested_content_types"] = requested_content_types

    if _local_sync_jobs_enabled():
        try:
            process_async_job(payload)
        except Exception as e:
            print(f"Failed to run synchronous local job worker: {e}")
            if table:
                table.update_item(
                    Key={"id": job_id},
                    UpdateExpression="SET #s = :s, #e = :e",
                    ExpressionAttributeNames={"#s": "status", "#e": "error"},
                    ExpressionAttributeValues={":s": "FAILED", ":e": str(e)},
                )
        return job_id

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
    context_block_id = event.get("context_block_id")  # For threaded: block for context (parent_block_id = tree attach)
    action = event.get("action")
    files = event.get("files")  # Optional legacy files: [{name, type, s3_key, s3_bucket, size_bytes}]
    prepared_uploads = event.get("prepared_uploads")  # Optional pre-indexed files from /uploads/prepare
    highlight_context = event.get("highlight_context")  # Text user highlighted
    component_edit = _normalize_component_edit_request(event.get("component_edit"))
    web_search = bool(event.get("web_search"))
    topic_name = event.get("topic_name")
    requested_content_types = event.get("requested_content_types") or []
    owner_user_id = str(event.get("owner_user_id") or "").strip()

    # Build content-type requests as system-only guidance (never inject into
    # user-visible/persisted user_message content).
    content_type_system_message = None
    _CONTENT_TYPE_FORMAT_HINTS = {
        "quiz": "quiz -> when you have enough context to answer, use `create_main_block` with `quiz_questions` array (multiple_choice or true_false)",
        "flashcards": "flashcards -> when you have enough context to answer, use `create_main_block` with `flashcards` array ({front, back, variant})",
        "images": "images -> when the topic is specific enough, call `search_brave_images` or `search_wiki_images` inline",
        "animation": "animation -> when the concept is specific enough, call `generate_math_animation` for math/physics/CS concepts",
        "youtube": "youtube embed -> when you have enough context to answer, use `create_main_block` with `youtube_urls` array",
        "tables": "tables -> when you have enough context to answer, include markdown tables (| col1 | col2 |) in your content",
        "graphs": "graphs/charts -> when you have enough context to answer, include a markdown table with quantitative data AND append a chart tag on the next line (<<bar>>, <<pie>>, <<line>>, <<scatter>>, <<area>>, etc.)",
        "code": "code -> when you have enough context to answer, include fenced code blocks with language tags (```python, ```javascript, etc.)",
        "equations": "equations -> when you have enough context to answer, include LaTeX math: $inline$ or $$display$$ blocks",
        "quote": "quote -> when you have enough context to answer, include blockquotes using > prefix",
        "definition": "definition -> when you have enough context to answer, use blockquote format: > **Definition: Term** — explanation",
        "translation": "translation -> when you have enough context to answer, use `create_main_block` with `translations` array ({original, translated, language})",
    }
    _CONTENT_TYPE_LABELS = {
        "quiz": "Quiz",
        "flashcards": "Flashcards",
        "images": "Images",
        "animation": "Animation Engine",
        "youtube": "YouTube Embed",
        "tables": "Tables",
        "graphs": "Graphs",
        "code": "Code",
        "equations": "Equations",
        "quote": "Quote",
        "definition": "Definition",
        "translation": "Translation",
        "social-embed": "Social Post Embed (X)",
        "diagram": "Diagram",
        "simulation": "2D/3D Simulation",
    }

    # Auto-prompt generation (moved from frontend)
    if not (user_message or "").strip() and requested_content_types and isinstance(requested_content_types, list):
        labels = []
        for t in requested_content_types:
            t_str = str(t).strip()
            if not t_str:
                continue
            
            # Handle parent:variant
            if ":" in t_str:
                parentId = t_str.split(":")[0]
                # Try to use the parent label as a reasonable fallback for variant
                label = _CONTENT_TYPE_LABELS.get(parentId, parentId.capitalize())
            else:
                label = _CONTENT_TYPE_LABELS.get(t_str, t_str.capitalize())
            
            if label:
                labels.append(label.lower())
        
        if labels:
            # Deduplicate labels (in case multiple variants of same parent are selected)
            unique_labels = []
            for l in labels:
                if l not in unique_labels:
                    unique_labels.append(l)
            
            if len(unique_labels) == 1:
                joined = unique_labels[0]
            else:
                joined = ", ".join(unique_labels[:-1]) + " and " + unique_labels[-1]
            
            if topic_name:
                user_message = f"Generate {joined} about \"{topic_name}\"."
            else:
                user_message = f"Generate {joined} based on what we've covered so far."

    if requested_content_types and isinstance(requested_content_types, list):
        hints = []
        plain_names = []
        for t in requested_content_types:
            t_str = str(t).strip()
            if not t_str:
                continue
            plain_names.append(t_str)
            hint = _CONTENT_TYPE_FORMAT_HINTS.get(t_str)
            if hint:
                hints.append(f"  - {hint}")
        types_str = ", ".join(plain_names)
        format_block = "\n".join(hints) if hints else ""
        content_type_system_message = (
            "The user has specifically requested the following content types as preferred output modes "
            f"for the eventual answer: {types_str}.\n"
            "Treat these as preferences, not as reasons to skip clarification.\n"
            "If the topic is underspecified or context is insufficient, ask one concise clarification question first "
            "and DO NOT force tool calls, images, animation, or structured content yet.\n"
            "Once you have enough context to answer well, satisfy the requested content types that are appropriate "
            "and well-supported for the topic.\n"
            "Format guidance for the eventual answer:\n"
            f"{format_block}"
        )
    
    started_at = time.time()
    print(f"Processing job {job_id} for session {session_id}")
    _emit_trace_event(
        "async_job_started",
        job_id=job_id,
        session_id=session_id,
        owner_user_id=owner_user_id,
        action=action,
        model=model,
        component_edit_type=str(component_edit.get("component_type") or ""),
        status="PROCESSING",
    )
    
    # Enhance user_message with text-file content and forward image files for multimodal input.
    image_files = []
    attachment_metadata = []
    # Documents staged for OpenAI File Search.
    searchable_files = []  # [{filename: str, content: bytes, type: str, attachment_index: int}]

    merged_files: List[Dict[str, Any]] = []
    if isinstance(prepared_uploads, list):
        for file_entry in prepared_uploads[:_MAX_ATTACHMENTS_PER_REQUEST]:
            if not isinstance(file_entry, dict):
                continue
            merged_files.append({**file_entry, "prepared": True})
    if isinstance(files, list):
        remaining_slots = max(0, _MAX_ATTACHMENTS_PER_REQUEST - len(merged_files))
        for file_entry in files[:remaining_slots]:
            if isinstance(file_entry, dict):
                merged_files.append(file_entry)

    if merged_files:
        parts = [user_message]
        s3 = get_aws_client("s3") if any(f.get("s3_key") for f in merged_files if isinstance(f, dict)) else None

        for f in merged_files:
            if not isinstance(f, dict):
                continue
            name = str(f.get("name") or "file")
            ftype = str(f.get("type") or "").lower()
            content_b64 = f.get("content")
            is_prepared = bool(f.get("prepared"))
            prepared_file_id = str(f.get("file_search_file_id") or "").strip()
            s3_key = str(f.get("s3_key") or "").strip() or None
            s3_bucket = str(f.get("s3_bucket") or "").strip() or None
            declared_size = f.get("size_bytes")
            try:
                declared_size_bytes = int(declared_size) if declared_size is not None else None
            except (TypeError, ValueError):
                declared_size_bytes = None

            attachment_entry = {
                "name": name,
                "type": ftype or "application/octet-stream",
            }
            if s3_key:
                attachment_entry["s3_key"] = s3_key
            if s3_bucket:
                attachment_entry["s3_bucket"] = s3_bucket
            if isinstance(declared_size_bytes, int) and declared_size_bytes > 0:
                attachment_entry["size_bytes"] = declared_size_bytes
            attachment_index = len(attachment_metadata)
            attachment_metadata.append(attachment_entry)

            is_text = _is_text_attachment(name, ftype)
            is_image = _is_image_attachment(name, ftype)

            if is_prepared and not is_image:
                parts.append(f"\n\n[Attached file: {name}]")
                if prepared_file_id:
                    attachment_entry["index_status"] = "indexed"
                    attachment_entry["file_search_file_id"] = prepared_file_id
                else:
                    attachment_entry["index_status"] = "failed"
                    attachment_entry["index_error"] = "Prepared upload is missing file_search_file_id."
                continue

            content_bytes = None
            if s3_key and s3_bucket:
                try:
                    content_bytes = s3.get_object(Bucket=s3_bucket, Key=s3_key)["Body"].read()
                except Exception as e:
                    print(f"Error downloading {s3_key} from {s3_bucket}: {e}")
            elif content_b64:
                try:
                    content_bytes = base64.b64decode(content_b64)
                except Exception:
                    pass

            if content_bytes is None:
                attachment_entry["index_status"] = "failed"
                attachment_entry["index_error"] = "Missing file content."
                parts.append(f"\n\n[Attached file: {name} (missing content)]")
                continue

            actual_size = len(content_bytes)
            attachment_entry["size_bytes"] = actual_size

            max_allowed = _MAX_IMAGE_BYTES if is_image else _MAX_FILE_BYTES
            if actual_size > max_allowed:
                attachment_entry["index_status"] = "skipped_oversize"
                attachment_entry["index_error"] = (
                    f"File exceeds max size of {int(max_allowed / (1024 * 1024))}MB."
                )
                parts.append(f"\n\n[Attached file: {name} (skipped: too large)]")
                continue

            if is_text:
                try:
                    decoded = content_bytes.decode("utf-8", errors="replace")
                    parts.append(f"\n\n[Attached file: {name}]\n{decoded[:15000]}{'...' if len(decoded) > 15000 else ''}")
                    # If it's a document, stage it for OpenAI File Search
                    searchable_files.append(
                        {
                            "filename": name,
                            "content": content_bytes,
                            "type": ftype,
                            "attachment_index": attachment_index,
                        }
                    )
                    attachment_entry["index_status"] = "pending"
                except Exception:
                    parts.append(f"\n\n[Attached file: {name} (could not decode)]")
                    searchable_files.append(
                        {
                            "filename": name,
                            "content": content_bytes,
                            "type": ftype,
                            "attachment_index": attachment_index,
                        }
                    )
                    attachment_entry["index_status"] = "pending"
            elif is_image:
                # If it's an image, keep it as base64 for the agent loop's multimodal input
                img_b64 = base64.b64encode(content_bytes).decode("utf-8") if content_bytes else content_b64
                image_files.append(
                    {
                        "name": str(name),
                        "type": _infer_image_mime_type(name, ftype),
                        "content": img_b64,
                    }
                )
                parts.append(f"\n\n[Attached image: {name}]")
                if is_prepared:
                    attachment_entry["index_status"] = "ready"
            else:
                # Other files (PDF, etc.) for File Search
                searchable_files.append(
                    {
                        "filename": name,
                        "content": content_bytes,
                        "type": ftype,
                        "attachment_index": attachment_index,
                    }
                )
                attachment_entry["index_status"] = "pending"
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

        component_edit_target_block_id = ""
        component_edit_tree_parent_id = None
        component_edit_original_created_at = ""
        component_edit_target_block = None
        has_component_edit_selection = bool(
            isinstance(component_edit.get("selection"), dict) and component_edit.get("selection")
        )
        if component_edit:
            requested_target_block_id = _resolve_component_edit_target_block_id(
                component_edit,
                parent_block_id=parent_block_id,
                context_block_id=context_block_id,
            )
            if requested_target_block_id:
                existing_target_block = find_block_by_id(session.blocks, requested_target_block_id)
                if existing_target_block:
                    component_edit_target_block = existing_target_block
                    component_edit_target_block_id = requested_target_block_id
                    component_edit_tree_parent_id = find_parent_block_id(
                        session.blocks,
                        component_edit_target_block_id,
                    )
                    component_edit_original_created_at = str(
                        getattr(existing_target_block, "created_at", "") or ""
                    )
                else:
                    logger.warning(
                        "Component edit target block not found; falling back to append mode",
                        extra={
                            "session_id": session_id,
                            "target_block_id": requested_target_block_id,
                            "job_id": job_id,
                        },
                    )
                    if has_component_edit_selection:
                        raise ValueError(
                            "component_edit selection target block not found in current session tree"
                        )
        is_component_edit_replace = bool(component_edit_target_block_id)

        base_message_count = len(session.messages)
        extra_system_message = None
        parent_context_summary = None
        summary_tokens = 0
        if parent_block_id or context_block_id:
            # For threaded from sub-block: context_block_id = block we're continuing from, parent_block_id = tree attach (grandparent)
            block_for_context_id = (context_block_id or parent_block_id)
            parent_block = find_block_by_id(session.blocks, block_for_context_id)
            if parent_block:
                parent_topic = parent_block.metadata.get("topic_name", "")
                if not parent_topic:
                    content_preview = (parent_block.content or "")[:100].strip()
                    parent_topic = content_preview if content_preview else "the current topic"

                has_highlight = bool((highlight_context or "").strip())
                explanation_depth = str((session.user_profile or {}).get("explanation_depth", "Medium"))

                if not has_highlight:
                    # Threaded response: use full parent context (flowchart: "use this context session")
                    raw_content = (parent_block.content or "").strip()
                    parent_context_summary = raw_content[:12000] + ("..." if len(raw_content) > 12000 else "")
                    summary_tokens = 0
                    extra_system_message = get_threaded_response_system_prompt(
                        parent_topic=parent_topic,
                        parent_content=raw_content,
                        explanation_depth=explanation_depth,
                    )
                else:
                    # Drill-down (sub-block): use highlighted + summary (flowchart: "highlighted context + summary")
                    hl = (highlight_context or "").strip().lower()
                    is_table_analysis = "table" in hl

                    if is_table_analysis:
                        raw_content = (parent_block.content or "").strip()
                        parent_summary = _trim_to_word_boundary(
                            raw_content, _SUBBLOCK_CONTEXT_TABLE_ANALYSIS_MAX_CHARS
                        ) if raw_content else "No parent content available."
                        parent_context_summary = parent_summary
                        summary_tokens = 0
                    else:
                        parent_summary, summary_tokens = _summarize_parent_block_context(
                            parent_topic=parent_topic,
                            parent_content=parent_block.content or "",
                        )
                        if not parent_summary:
                            parent_summary = "No additional parent context available."
                        parent_context_summary = parent_summary

                    extra_system_message = get_subblock_system_prompt(
                        parent_topic=parent_topic,
                        parent_summary=parent_summary,
                        highlight_context=highlight_context or "",
                        is_table_analysis=is_table_analysis,
                    )

        if component_edit:
            component_edit_prompt = get_component_edit_system_prompt(
                component_type=str(component_edit.get("component_type") or "component"),
                instruction=str(component_edit.get("instruction") or ""),
                operation=str(component_edit.get("operation") or "update"),
                target_path=str(component_edit.get("target_path") or ""),
                existing_component_data=str(component_edit.get("existing_component_data") or ""),
            )
            if extra_system_message:
                extra_system_message = f"{extra_system_message}\n\n{component_edit_prompt}"
            else:
                extra_system_message = component_edit_prompt

        if content_type_system_message:
            if extra_system_message:
                extra_system_message = f"{extra_system_message}\n\n{content_type_system_message}"
            else:
                extra_system_message = content_type_system_message
        
        # Run Agent
        stream_text_callback = None
        stream_reasoning_callback = None
        if stream_writer.enabled:
            def stream_text_callback(delta):
                stream_writer.emit("answer_delta", delta)
            def stream_reasoning_callback(delta):
                stream_writer.emit("reasoning_delta", delta)

        strict_selection_patch_applied = False
        strict_selection_patch_meta: Dict[str, Any] = {}
        if is_component_edit_replace and has_component_edit_selection and component_edit_target_block:
            persisted_attachments = attachment_metadata if attachment_metadata else None
            session.add_user_message(user_message, attachments=persisted_attachments)
            block, selection_usage, strict_selection_patch_meta = _apply_component_edit_selection_patch(
                source_block=component_edit_target_block,
                component_edit=component_edit,
                user_message=user_message,
                model=model,
            )
            if isinstance(selection_usage, dict) and selection_usage:
                block.metadata["generation_usage"] = selection_usage
            patch_ack = "Applied your edit to the selected part of the existing block."
            session.add_assistant_message(patch_ack)
            strict_selection_patch_applied = True
            if stream_writer.enabled:
                stream_writer.emit("answer_delta", patch_ack)
        else:
            block = run_agent_with_session(
                session=session,
                user_message=user_message,
                model=model,
                files=image_files,
                searchable_files=searchable_files,
                attachment_metadata=attachment_metadata,
                web_search=web_search,
                verbose=True,
                extra_system_message=extra_system_message,
                block_id=component_edit_target_block_id or job_id,
                stream_text_callback=stream_text_callback,
                stream_reasoning_callback=stream_reasoning_callback,
                # Event append is the source of truth. Avoid duplicating root/subtree blocks in-memory,
                # especially during component replacement where the block id stays constant.
                persist_block=not bool(parent_block_id or component_edit),
                topic_name=topic_name,
            )

        if is_component_edit_replace:
            block.id = component_edit_target_block_id
            if component_edit_original_created_at:
                block.created_at = component_edit_original_created_at
        
        # Generate a short chat title if this is the first message and a new session
        if action == "chat" and not parent_block_id:
            try:
                title_prompt = [
                    {"role": "system", "content": "Generate a concise, descriptive title summarizing the intent of the user's message. Respond ONLY with the title, no quotes, no conversational filler, maximum 4 words."},
                    {"role": "user", "content": user_message[:2000]}  # limit text sent for title generation
                ]
                title_response = llm_chat(
                    messages=title_prompt,
                    model=model,
                    max_tokens=15,
                    include_reasoning=False,
                    timeout=15
                )
                if title_response and title_response.get("content"):
                    new_title = title_response["content"].strip(' \n".')
                    if new_title:
                        session.title = new_title
            except Exception as e:
                logger.error("Failed to generate session title: %s", e)
        
        # Handle tree attachment metadata after agent response.
        metadata_parent_block_id = parent_block_id
        if is_component_edit_replace:
            metadata_parent_block_id = component_edit_tree_parent_id
        if metadata_parent_block_id and metadata_parent_block_id != block.id:
            block.metadata["parent_block_id"] = metadata_parent_block_id
            if parent_context_summary:
                block.metadata["parent_context_summary"] = parent_context_summary
        if highlight_context:
            block.metadata["highlight_context"] = highlight_context
        if component_edit:
            block.metadata["component_edit"] = component_edit
        if is_component_edit_replace:
            block.metadata["replaced_block_id"] = component_edit_target_block_id
        if strict_selection_patch_applied:
            block.metadata["component_edit_patch"] = strict_selection_patch_meta

        # Persist the new content as an append-only event.
        # parent_block_id = where to attach in tree. For threaded: grandparent; for drill-down: current block.
        tree_parent_id = parent_block_id
        if is_component_edit_replace:
            tree_parent_id = component_edit_tree_parent_id
        if tree_parent_id == block.id:
            tree_parent_id = None
        if component_edit:
            source_block_id = str(component_edit.get("source_block_id") or "").strip() or str(block.id)
            target_block_id = str(component_edit_target_block_id or block.id).strip()
            edit_operation = str(component_edit.get("operation") or "").strip() or (
                "replace" if is_component_edit_replace else "append"
            )
            _append_item_change_record(
                session,
                _build_item_change_record(
                    event_type="component_edit",
                    action=edit_operation,
                    source_block_id=source_block_id,
                    target_block_id=target_block_id,
                    component_type=str(component_edit.get("component_type") or "").strip(),
                    update_mode="replace" if is_component_edit_replace else "append",
                    instruction=str(component_edit.get("instruction") or user_message),
                    session_id=session.id,
                    job_id=job_id,
                    metadata={
                        "strict_selection_applied": bool(strict_selection_patch_applied),
                        "target_path": str(component_edit.get("target_path") or "").strip(),
                    },
                ),
            )
        new_messages = session.messages[base_message_count:]
        session_store.append_event(
            session_id=session.id,
            job_id=job_id,
            event_created_at=job_created_at,
            messages=new_messages,
            block=block,
            parent_block_id=tree_parent_id,
            action=action,
            model=model,
        )

        # Save session metadata (updated_at, user_profile, system_prompt).
        session_store.save(session)
        owner_user_id = event.get("owner_user_id")
        if not isinstance(owner_user_id, str) or not owner_user_id.strip():
            owner_user_id = str(getattr(session, "user_id", "") or "").strip()
        _persist_user_profile(owner_user_id, session.user_profile)
        
        # Track total tokens used by the user
        generation_usage = block.metadata.get("generation_usage", {})
        tokens_used = int(generation_usage.get("total_tokens", 0) or 0)
        tokens_used += summary_tokens
        
        if owner_user_id:
            try:
                user = user_store.get(owner_user_id)
                if user:
                    # Enforce the daily reset boundary before adding new tokens
                    current_total = _check_and_reset_token_usage(user)
                    user.metadata["total_tokens_used"] = current_total + tokens_used
                    user_store.save(user)
            except Exception as e:
                logger.error("Failed to update token usage for user %s: %s", owner_user_id, e)
                
        # Prepare result
        result_data = {
            "success": True,
            "session_id": session.id,
            "block": block.to_dict(),
        }
        if tree_parent_id:
            result_data["parent_block_id"] = tree_parent_id
        if component_edit:
            result_data["update_mode"] = "replace" if is_component_edit_replace else "append"
            result_data["target_block_id"] = component_edit_target_block_id or block.id
            result_data["strict_selection_applied"] = bool(strict_selection_patch_applied)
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
    finally:
        # Prevent lambda from freezing while manim render threads are running
        try:
            wait_for_background_animations()
        except Exception as e:
            print(f"Error waiting for background animations: {e}")
        # Release the per-user concurrency slot
        try:
            if owner_user_id:
                _clear_active_job(owner_user_id)
        except Exception:
            pass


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


def _parse_frontend_event_datetime(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value.strip():
        return None
    candidate = value.strip()
    if candidate.endswith("Z"):
        candidate = candidate[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(candidate)
    except Exception:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _normalize_frontend_event_props(value: Any) -> Dict[str, Any]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ValueError("props must be an object")
    if len(value) > _FRONTEND_EVENTS_MAX_PROPS:
        raise ValueError(f"props cannot contain more than {_FRONTEND_EVENTS_MAX_PROPS} keys")

    normalized: Dict[str, Any] = {}
    for raw_key, raw_val in value.items():
        key = _normalize_text(raw_key, _FRONTEND_EVENTS_MAX_PROP_KEY_LEN)
        if not key:
            raise ValueError("props contains an empty key")

        if isinstance(raw_val, str):
            normalized[key] = raw_val[:_FRONTEND_EVENTS_MAX_PROP_STR_VALUE_LEN]
        elif isinstance(raw_val, bool) or raw_val is None:
            normalized[key] = raw_val
        elif isinstance(raw_val, int):
            normalized[key] = raw_val
        elif isinstance(raw_val, float):
            if not math.isfinite(raw_val):
                raise ValueError(f"props.{key} must be a finite number")
            normalized[key] = raw_val
        else:
            raise ValueError(f"props.{key} must be string, number, boolean, or null")

    return normalized


def _validate_frontend_event_item(raw_item: Any, index: int) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]]]:
    if not isinstance(raw_item, dict):
        return None, {
            "index": index,
            "code": "invalid_item",
            "message": "Event item must be an object",
        }

    name = str(raw_item.get("name") or "").strip()
    if not name:
        return None, {"index": index, "code": "missing_name", "message": "Missing required field: name"}
    if name not in _FRONTEND_EVENTS_ALLOWED_NAMES:
        return None, {"index": index, "code": "unknown_event_name", "message": f"Unsupported event name: {name}"}

    occurred_raw = raw_item.get("occurred_at")
    occurred_dt = _parse_frontend_event_datetime(occurred_raw)
    if occurred_raw is not None and occurred_dt is None:
        return None, {"index": index, "code": "invalid_occurred_at", "message": "occurred_at must be an ISO-8601 timestamp"}
    if occurred_dt is None:
        occurred_dt = datetime.now(timezone.utc)

    page_path = str(raw_item.get("page_path") or "").strip()
    if page_path and len(page_path) > _FRONTEND_EVENTS_MAX_PAGE_PATH:
        return None, {
            "index": index,
            "code": "invalid_page_path",
            "message": f"page_path exceeds {_FRONTEND_EVENTS_MAX_PAGE_PATH} chars",
        }

    surface = _normalize_text(raw_item.get("surface"), _FRONTEND_EVENTS_MAX_SURFACE)
    session_id = _normalize_text(raw_item.get("session_id"), _FRONTEND_EVENTS_MAX_SESSION_ID)
    job_id = _normalize_text(raw_item.get("job_id"), _FRONTEND_EVENTS_MAX_JOB_ID)
    outcome = _normalize_text(raw_item.get("outcome"), _FRONTEND_EVENTS_MAX_OUTCOME)
    model = _normalize_text(raw_item.get("model"), _FRONTEND_EVENTS_MAX_MODEL)

    duration_ms: Optional[int] = None
    duration_raw = raw_item.get("duration_ms")
    if duration_raw is not None and str(duration_raw).strip() != "":
        try:
            duration_ms = int(duration_raw)
        except (TypeError, ValueError):
            return None, {
                "index": index,
                "code": "invalid_duration_ms",
                "message": "duration_ms must be an integer",
            }
        if duration_ms < 0 or duration_ms > 86_400_000:
            return None, {
                "index": index,
                "code": "invalid_duration_ms",
                "message": "duration_ms must be between 0 and 86400000",
            }

    try:
        props = _normalize_frontend_event_props(raw_item.get("props"))
    except ValueError as exc:
        return None, {
            "index": index,
            "code": "invalid_props",
            "message": str(exc),
        }

    return {
        "name": name,
        "occurred_dt": occurred_dt,
        "page_path": page_path,
        "surface": surface,
        "session_id": session_id,
        "job_id": job_id,
        "outcome": outcome,
        "duration_ms": duration_ms,
        "model": model,
        "props": props,
    }, None


def _frontend_event_bucket(dt: datetime) -> str:
    return f"B#{dt.strftime('%Y%m%d%H')}"


def handle_frontend_events(event):
    """POST /events/frontend — ingest explicit frontend analytics events."""
    auth_user = _get_authenticated_user(event)
    table = get_frontend_events_table()
    if not table:
        return create_response(500, {"success": False, "error": "Frontend events storage not configured"})

    raw_body = event.get("body") or ""
    if not isinstance(raw_body, str):
        raw_body = str(raw_body)
    if len(raw_body.encode("utf-8")) > _FRONTEND_EVENTS_MAX_BODY_BYTES:
        return create_response(413, {"success": False, "error": "Request body is too large"})

    try:
        body = json.loads(raw_body or "{}")
    except json.JSONDecodeError:
        return create_response(400, {"success": False, "error": "Invalid JSON body"})
    if not isinstance(body, dict):
        return create_response(400, {"success": False, "error": "Invalid JSON body"})

    events = body.get("events")
    if not isinstance(events, list) or not events:
        return create_response(400, {"success": False, "error": "events must be a non-empty array"})

    user_key = hashlib.sha256(auth_user.user_id.encode("utf-8")).hexdigest()
    accepted = 0
    rejected = 0
    errors: List[Dict[str, Any]] = []

    for idx, raw_item in enumerate(events):
        if idx >= _FRONTEND_EVENTS_MAX_BATCH:
            rejected += 1
            errors.append(
                {
                    "index": idx,
                    "code": "batch_limit_exceeded",
                    "message": f"Maximum {_FRONTEND_EVENTS_MAX_BATCH} events per request",
                }
            )
            continue

        normalized, item_error = _validate_frontend_event_item(raw_item, idx)
        if item_error:
            rejected += 1
            errors.append(item_error)
            continue

        occurred_dt = normalized["occurred_dt"]
        occurred_ms = int(occurred_dt.timestamp() * 1000)
        event_id = uuid.uuid4().hex
        item = {
            "bucket": _frontend_event_bucket(occurred_dt),
            "ts_id": f"{occurred_ms:013d}#{event_id}",
            "event_id": event_id,
            "name": normalized["name"],
            "occurred_at": occurred_dt.isoformat().replace("+00:00", "Z"),
            "occurred_at_ms": occurred_ms,
            "received_at": _utc_now_iso(),
            "expires_at": int(occurred_dt.timestamp()) + _FRONTEND_EVENTS_RETENTION_SECONDS,
            "user_key": user_key,
        }
        if normalized["page_path"]:
            item["page_path"] = normalized["page_path"]
        if normalized["surface"]:
            item["surface"] = normalized["surface"]
        if normalized["session_id"]:
            item["session_id"] = normalized["session_id"]
        if normalized["job_id"]:
            item["job_id"] = normalized["job_id"]
        if normalized["outcome"]:
            item["outcome"] = normalized["outcome"]
        if normalized["duration_ms"] is not None:
            item["duration_ms"] = int(normalized["duration_ms"])
        if normalized["model"]:
            item["model"] = normalized["model"]
        if normalized["props"]:
            item["props"] = normalized["props"]

        try:
            table.put_item(Item=item)
            accepted += 1
        except Exception as exc:
            rejected += 1
            errors.append(
                {
                    "index": idx,
                    "code": "storage_error",
                    "message": f"Failed to store event: {exc}",
                }
            )

    return create_response(
        200,
        {
            "success": rejected == 0,
            "accepted": accepted,
            "rejected": rejected,
            "errors": errors,
        },
    )


def handler(event, context):
    """
    Main Lambda handler - routes requests to appropriate handlers.
    """
    if str(event.get("source") or "").strip() == "aws.events":
        return _cleanup_stale_upload_preps(event)

    # Check for Async Job Payload (Self-Invocation)
    if event.get("async_job"):
        print("Received async job event")
        process_async_job(event)
        return
        
    # Resolve validated CORS origin for this request
    global _current_cors_origin
    _current_cors_origin = _resolve_cors_origin(event)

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
    if _is_public_share_get_request(event, method, resource, path):
        return handle_get_session_share(event)

    auth_user, auth_error = authenticate_request(event)
    if auth_error:
        return auth_error
    event["_auth_user"] = auth_user

    beta_error = _enforce_beta_access(event)
    if beta_error:
        return beta_error

    quota_error = _enforce_token_quota(event, auth_user)
    if quota_error:
        return quota_error

    concurrency_error = _enforce_single_active_job(event, auth_user)
    if concurrency_error:
        return concurrency_error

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
    elif path == "/documents" and method == "GET":
        return handle_list_documents(event)
    elif path == "/documents" and method == "DELETE":
        return handle_delete_document(event)
    elif path == "/documents/download" and method == "GET":
        return handle_get_document_download_url(event)
    elif path == "/session" and method == "GET":
        return handle_session(event)
    elif path == "/session/analysis" and method == "POST":
        return handle_session_component_analysis(event)
    elif path == "/session/analysis" and method == "GET":
        return handle_list_session_component_analysis(event)
    elif path == "/session/changes" and method == "GET":
        return handle_list_session_item_changes(event)
    elif path == "/session" and method == "PUT":
        return handle_update_session(event)
    elif path == "/session" and method == "DELETE":
        return handle_delete_session(event)
    elif path == "/session/shares" and method == "POST":
        return handle_create_session_share(event)
    elif path == "/session/shares" and method == "GET":
        return handle_list_session_shares(event)
    elif (resource == "/session/shares/{token}" or (method == "DELETE" and "/session/shares/" in str(path or "") and _share_token_from_event(event))) and method == "DELETE":
        return handle_delete_session_share(event)
    elif path == "/uploads/presigned" and method == "POST":
        return handle_get_presigned_url(event)
    elif path == "/uploads/prepare" and method == "POST":
        return handle_prepare_uploads(event)
    elif path == "/memory" and method == "GET":
        return handle_get_memory(event)
    elif path == "/memory" and method == "PUT":
        return handle_update_memory(event)
    elif path == "/memory" and method == "DELETE":
        return handle_clear_memory(event)
    elif path == "/feedback" and method == "POST":
        return handle_feedback(event)
    elif path == "/events/frontend" and method == "POST":
        return handle_frontend_events(event)
    elif path == "/access" and method == "GET":
        return handle_get_access(event)
    elif path == "/invites/redeem" and method == "POST":
        return handle_redeem_invite(event)
    elif path == "/images":
        return handle_search_images(event)
    elif path == "/tools" and method == "GET":
        return handle_tools(event)
    elif path == "/status" and method == "GET":
        return handle_get_status(event)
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
