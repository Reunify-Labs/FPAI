"""
Admin API Lambda handler for operational monitoring and chat trace inspection.

Read-only endpoints under /admin/* protected by Cognito authorizer + backend allowlists.
"""

import base64
import json
import logging
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import boto3
from botocore.exceptions import ClientError
from boto3.dynamodb.conditions import Key

logger = logging.getLogger(__name__)
if not logger.handlers:
    import sys

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(levelname)s: %(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.INFO)

_FALSEY_ENV_VALUES = {"0", "false", "no", "off"}
_WINDOW_SECONDS = {"15m": 15 * 60, "1h": 60 * 60, "24h": 24 * 60 * 60}
_MAX_LIMIT = 200
_DEFAULT_LIMIT = 50
_CACHE_TTL_SECONDS = 20

_current_cors_origin = ""
_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}

_dynamodb = None
_cloudwatch = None
_logs = None


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _iso_now() -> str:
    return _now_utc().isoformat()


def _parse_iso(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _epoch_ms(dt: datetime) -> int:
    return int(dt.timestamp() * 1000)


def _to_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except Exception:
        return default


def _to_float(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except Exception:
        return default


def _get_dynamodb():
    global _dynamodb
    if _dynamodb is None:
        _dynamodb = boto3.resource("dynamodb")
    return _dynamodb


def _get_cloudwatch_client():
    global _cloudwatch
    if _cloudwatch is None:
        _cloudwatch = boto3.client("cloudwatch")
    return _cloudwatch


def _get_logs_client():
    global _logs
    if _logs is None:
        _logs = boto3.client("logs")
    return _logs


def _get_table(name_env: str):
    table_name = str(os.getenv(name_env, "")).strip()
    if not table_name:
        return None
    return _get_dynamodb().Table(table_name)


def _get_header(event: Dict[str, Any], header_name: str) -> str:
    headers = event.get("headers") or {}
    if not isinstance(headers, dict):
        return ""
    target = header_name.lower()
    for key, value in headers.items():
        if isinstance(key, str) and key.lower() == target:
            return str(value or "")
    return ""


def _parse_csv_env(name: str) -> List[str]:
    raw = str(os.getenv(name, "")).strip()
    if not raw:
        return []
    return [p.strip() for p in raw.split(",") if p.strip()]


def _resolve_cors_origin(event: Dict[str, Any]) -> str:
    origin = _get_header(event, "Origin").strip()
    if not origin:
        return ""
    allowed = set(_parse_csv_env("ADMIN_ALLOWED_ORIGINS"))
    return origin if origin in allowed else ""


def create_response(status_code: int, body: Any, cors: bool = True) -> Dict[str, Any]:
    headers = {
        "Content-Type": "application/json",
    }
    if cors:
        if _current_cors_origin:
            headers["Access-Control-Allow-Origin"] = _current_cors_origin
            headers["Vary"] = "Origin"
        headers["Access-Control-Allow-Methods"] = "GET,OPTIONS"
        headers["Access-Control-Allow-Headers"] = "Content-Type,Authorization"
    return {
        "statusCode": status_code,
        "headers": headers,
        "body": json.dumps(body) if isinstance(body, (dict, list)) else str(body),
    }


def _extract_claims(event: Dict[str, Any]) -> Dict[str, Any]:
    request_context = event.get("requestContext") or {}
    authorizer = request_context.get("authorizer") or {}
    if not isinstance(authorizer, dict):
        return {}

    claims = authorizer.get("claims")
    if isinstance(claims, dict):
        return claims

    jwt = authorizer.get("jwt")
    if isinstance(jwt, dict) and isinstance(jwt.get("claims"), dict):
        return jwt.get("claims")

    return {}


def _extract_groups(claims: Dict[str, Any]) -> List[str]:
    raw = claims.get("cognito:groups")
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    if isinstance(raw, str):
        cleaned = raw.strip()
        if not cleaned:
            return []
        if cleaned.startswith("["):
            try:
                parsed = json.loads(cleaned)
                if isinstance(parsed, list):
                    return [str(x).strip() for x in parsed if str(x).strip()]
            except Exception:
                pass
        return [p.strip() for p in cleaned.split(",") if p.strip()]
    return []


def authenticate_admin(event: Dict[str, Any]) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]]]:
    claims = _extract_claims(event)
    if not claims:
        return None, create_response(401, {"error": "Unauthorized: Missing Cognito authorizer claims"})

    email = str(claims.get("email") or "").strip().lower()
    user_sub = str(claims.get("sub") or "").strip()
    groups = _extract_groups(claims)

    allowed_emails = {e.lower() for e in _parse_csv_env("ADMIN_EMAIL_ALLOWLIST")}
    if not allowed_emails:
        return None, create_response(500, {"error": "ADMIN_EMAIL_ALLOWLIST is not configured"})

    allowed_groups = set(_parse_csv_env("ADMIN_GROUP_ALLOWLIST"))

    email_allowed = bool(email and email in allowed_emails)
    group_allowed = bool(allowed_groups and any(g in allowed_groups for g in groups))

    if not email_allowed and not group_allowed:
        return None, create_response(403, {"error": "Forbidden: Admin allowlist check failed"})

    return {
        "email": email,
        "sub": user_sub,
        "groups": groups,
        "claims": claims,
    }, None


def _cache_key(event: Dict[str, Any], admin: Dict[str, Any]) -> str:
    path = str(event.get("path") or "")
    method = str(event.get("httpMethod") or "GET")
    params = event.get("queryStringParameters") or {}
    if not isinstance(params, dict):
        params = {}
    flat = "&".join(f"{k}={params[k]}" for k in sorted(params))
    return f"{method}|{path}|{flat}|{admin.get('email','')}"


def _cache_get(key: str) -> Optional[Dict[str, Any]]:
    now = time.time()
    entry = _cache.get(key)
    if not entry:
        return None
    exp, payload = entry
    if exp < now:
        _cache.pop(key, None)
        return None
    return payload


def _cache_set(key: str, payload: Dict[str, Any]) -> None:
    ttl = max(1, _to_int(os.getenv("ADMIN_CACHE_TTL_SECONDS", _CACHE_TTL_SECONDS), _CACHE_TTL_SECONDS))
    _cache[key] = (time.time() + ttl, payload)


def _parse_window(params: Dict[str, Any], default_window: str = "24h") -> Tuple[str, int]:
    raw = str((params or {}).get("window") or default_window).strip().lower()
    if raw not in _WINDOW_SECONDS:
        raw = default_window
    return raw, _WINDOW_SECONDS[raw]


def _parse_limit(params: Dict[str, Any], default: int = _DEFAULT_LIMIT) -> int:
    raw = (params or {}).get("limit")
    if raw is None:
        return default
    try:
        value = int(raw)
    except Exception:
        return default
    if value < 1:
        return 1
    if value > _MAX_LIMIT:
        return _MAX_LIMIT
    return value


def _decode_cursor(cursor: Optional[str]) -> int:
    if not cursor:
        return 0
    try:
        decoded = base64.b64decode(cursor).decode("utf-8")
        value = int(decoded)
        return max(0, value)
    except Exception:
        return 0


def _encode_cursor(offset: int) -> str:
    return base64.b64encode(str(max(0, offset)).encode("utf-8")).decode("utf-8")


def _json_loads_or_empty(value: Any) -> Dict[str, Any]:
    if isinstance(value, dict):
        return value
    if not isinstance(value, str):
        return {}
    try:
        parsed = json.loads(value)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _json_loads_list(value: Any) -> List[Any]:
    if isinstance(value, list):
        return value
    if not isinstance(value, str):
        return []
    try:
        parsed = json.loads(value)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _safe_snippet(value: Any, max_len: int = 220) -> str:
    text = ""
    if isinstance(value, str):
        text = value
    elif isinstance(value, list):
        text = " ".join(str(v) for v in value)
    elif value is not None:
        text = str(value)
    normalized = re.sub(r"\s+", " ", text).strip()
    if len(normalized) <= max_len:
        return normalized
    clipped = normalized[:max_len]
    if " " in clipped:
        clipped = clipped.rsplit(" ", 1)[0]
    return clipped.rstrip() + "..."


def _iter_scan(
    table,
    projection_expression: Optional[str] = None,
    expression_attribute_names: Optional[Dict[str, str]] = None,
    max_items: int = 2500,
):
    if table is None:
        return []

    items: List[Dict[str, Any]] = []
    kwargs: Dict[str, Any] = {}
    if projection_expression:
        kwargs["ProjectionExpression"] = projection_expression
    if expression_attribute_names:
        kwargs["ExpressionAttributeNames"] = expression_attribute_names

    start_key = None
    while True:
        if start_key:
            kwargs["ExclusiveStartKey"] = start_key
        resp = table.scan(**kwargs)
        batch = resp.get("Items") or []
        if isinstance(batch, list):
            items.extend(batch)
        if len(items) >= max_items:
            return items[:max_items]
        start_key = resp.get("LastEvaluatedKey")
        if not start_key:
            break
    return items


def _filter_jobs_by_window(items: List[Dict[str, Any]], window_seconds: int) -> List[Dict[str, Any]]:
    now = _now_utc()
    cutoff = now - timedelta(seconds=window_seconds)
    out: List[Dict[str, Any]] = []
    for item in items:
        created = _parse_iso(item.get("created_at"))
        if created and created >= cutoff:
            out.append(item)
    return out


def _job_duration_ms(item: Dict[str, Any]) -> Optional[int]:
    c = _parse_iso(item.get("created_at"))
    u = _parse_iso(item.get("updated_at"))
    if not c or not u:
        return None
    return max(0, int((u - c).total_seconds() * 1000))


def _percentile(values: List[int], pct: float) -> int:
    if not values:
        return 0
    sorted_vals = sorted(values)
    idx = int(round((pct / 100.0) * (len(sorted_vals) - 1)))
    idx = max(0, min(len(sorted_vals) - 1, idx))
    return sorted_vals[idx]


def _metric_sum(namespace: str, metric_name: str, dimensions: List[Dict[str, str]], window_seconds: int) -> float:
    cw = _get_cloudwatch_client()
    end_time = _now_utc()
    start_time = end_time - timedelta(seconds=window_seconds)
    period = 60 if window_seconds <= 3600 else 300

    resp = cw.get_metric_statistics(
        Namespace=namespace,
        MetricName=metric_name,
        Dimensions=dimensions,
        StartTime=start_time,
        EndTime=end_time,
        Period=period,
        Statistics=["Sum"],
    )
    datapoints = resp.get("Datapoints") or []
    return float(sum(_to_float(dp.get("Sum"), 0.0) for dp in datapoints))


def _metric_avg(namespace: str, metric_name: str, dimensions: List[Dict[str, str]], window_seconds: int) -> float:
    cw = _get_cloudwatch_client()
    end_time = _now_utc()
    start_time = end_time - timedelta(seconds=window_seconds)
    period = 60 if window_seconds <= 3600 else 300

    resp = cw.get_metric_statistics(
        Namespace=namespace,
        MetricName=metric_name,
        Dimensions=dimensions,
        StartTime=start_time,
        EndTime=end_time,
        Period=period,
        Statistics=["Average"],
    )
    datapoints = resp.get("Datapoints") or []
    if not datapoints:
        return 0.0
    return float(sum(_to_float(dp.get("Average"), 0.0) for dp in datapoints) / len(datapoints))


def _metric_p95(namespace: str, metric_name: str, dimensions: List[Dict[str, str]], window_seconds: int) -> float:
    cw = _get_cloudwatch_client()
    end_time = _now_utc()
    start_time = end_time - timedelta(seconds=window_seconds)
    period = 60 if window_seconds <= 3600 else 300

    resp = cw.get_metric_statistics(
        Namespace=namespace,
        MetricName=metric_name,
        Dimensions=dimensions,
        StartTime=start_time,
        EndTime=end_time,
        Period=period,
        ExtendedStatistics=["p95"],
    )
    datapoints = resp.get("Datapoints") or []
    if not datapoints:
        return 0.0
    latest = sorted(datapoints, key=lambda x: x.get("Timestamp"))[-1]
    ext = latest.get("ExtendedStatistics") or {}
    return _to_float(ext.get("p95"), 0.0)


def _get_log_group_name() -> str:
    configured = str(os.getenv("APP_LOG_GROUP", "")).strip()
    if configured:
        return configured
    function_name = str(os.getenv("APP_FUNCTION_NAME", "")).strip()
    if function_name:
        return f"/aws/lambda/{function_name}"
    return ""


def _extract_json_log_payload(message: str) -> Optional[Dict[str, Any]]:
    if not isinstance(message, str):
        return None
    start = message.find("{")
    if start < 0:
        return None
    candidate = message[start:].strip()
    try:
        parsed = json.loads(candidate)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        return None
    return None


def _filter_trace_logs(window_seconds: int, limit: int = 300, event_names: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    log_group = _get_log_group_name()
    if not log_group:
        return []

    logs_client = _get_logs_client()
    end_ms = _epoch_ms(_now_utc())
    start_ms = end_ms - (window_seconds * 1000)

    pattern = '"trace_event"'
    events: List[Dict[str, Any]] = []
    next_token = None
    while True:
        kwargs = {
            "logGroupName": log_group,
            "startTime": start_ms,
            "endTime": end_ms,
            "filterPattern": pattern,
            "limit": min(1000, max(1, limit * 4)),
        }
        if next_token:
            kwargs["nextToken"] = next_token
        resp = logs_client.filter_log_events(**kwargs)
        for ev in resp.get("events") or []:
            payload = _extract_json_log_payload(str(ev.get("message") or ""))
            if not payload:
                continue
            name = str(payload.get("trace_event") or "").strip()
            if event_names and name not in event_names:
                continue
            payload["_log_timestamp"] = _to_int(ev.get("timestamp"), 0)
            events.append(payload)
            if len(events) >= limit:
                return events
        next_token = resp.get("nextToken")
        if not next_token:
            break
        if len(events) >= limit:
            break
    return events


def _query_logs_insights(log_group: str, query_string: str, window_seconds: int, limit: int = 50) -> List[Dict[str, Any]]:
    if not log_group:
        return []

    logs_client = _get_logs_client()
    end_ms = _epoch_ms(_now_utc())
    start_ms = end_ms - (window_seconds * 1000)

    start_resp = logs_client.start_query(
        logGroupName=log_group,
        startTime=start_ms // 1000,
        endTime=end_ms // 1000,
        queryString=query_string,
        limit=limit,
    )
    query_id = start_resp.get("queryId")
    if not query_id:
        return []

    deadline = time.time() + 6.0
    while time.time() < deadline:
        out = logs_client.get_query_results(queryId=query_id)
        status = str(out.get("status") or "")
        if status in {"Complete", "Failed", "Cancelled", "Timeout"}:
            if status != "Complete":
                return []
            rows = []
            for row in out.get("results") or []:
                obj = {}
                for field in row:
                    key = field.get("field")
                    val = field.get("value")
                    if key:
                        obj[key] = val
                rows.append(obj)
            return rows
        time.sleep(0.25)
    return []


def _get_job_items(window_seconds: int, max_items: int = 2500) -> List[Dict[str, Any]]:
    jobs_table = _get_table("JOBS_TABLE")
    if not jobs_table:
        return []
    items = _iter_scan(
        jobs_table,
        projection_expression="id, session_id, owner_user_id, #s, created_at, updated_at, #r, #e",
        expression_attribute_names=_safe_projection_names(),
        max_items=max_items,
    )
    filtered = _filter_jobs_by_window(items, window_seconds)
    filtered.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)
    return filtered


def _safe_projection_names() -> Dict[str, str]:
    return {"#s": "status", "#r": "result", "#e": "error"}


def _result_metadata(item: Dict[str, Any]) -> Dict[str, Any]:
    result = _json_loads_or_empty(item.get("result"))
    block = result.get("block") if isinstance(result.get("block"), dict) else {}
    meta = block.get("metadata") if isinstance(block.get("metadata"), dict) else {}

    tool_results = meta.get("tool_results") if isinstance(meta.get("tool_results"), list) else []
    tool_names: List[str] = []
    for tr in tool_results:
        if isinstance(tr, dict) and isinstance(tr.get("tool_name"), str):
            tool_names.append(tr["tool_name"])

    return {
        "response_kind": str(meta.get("response_kind") or ""),
        "model": str(meta.get("model") or ""),
        "generation_llm_calls": _to_int(meta.get("generation_llm_calls"), 0),
        "generation_usage": meta.get("generation_usage") if isinstance(meta.get("generation_usage"), dict) else {},
        "content_chars": len(str(block.get("content") or "")),
        "tool_names": tool_names,
        "tool_count": len(tool_names),
    }


def _get_session_item_for_job(session_id: str, job_id: str, created_at: str) -> Dict[str, Any]:
    table = _get_table("SESSION_ITEMS_TABLE")
    if not table or not session_id or not job_id:
        return {}

    dt = _parse_iso(created_at)
    if dt:
        sk = f"EVT#{_epoch_ms(dt):013d}#{job_id}"
        try:
            item = table.get_item(Key={"session_id": session_id, "sk": sk}).get("Item")
            if item:
                return item
        except Exception:
            pass

    # Fallback lookup for older/mismatched rows.
    try:
        resp = table.query(
            KeyConditionExpression=Key("session_id").eq(session_id),
            ScanIndexForward=False,
            Limit=200,
        )
        for item in resp.get("Items") or []:
            sk = str(item.get("sk") or "")
            if sk.endswith(f"#{job_id}"):
                return item
    except Exception:
        return {}

    return {}


def _message_metadata_from_event(event_item: Dict[str, Any]) -> Dict[str, Any]:
    messages = _json_loads_list(event_item.get("messages_json"))
    role_counts: Dict[str, int] = {}
    role_sequence: List[str] = []
    snippets: List[Dict[str, str]] = []

    for msg in messages:
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role") or "unknown")
        role_counts[role] = _to_int(role_counts.get(role), 0) + 1
        if len(role_sequence) < 30:
            role_sequence.append(role)

        content = msg.get("content")
        snippet = _safe_snippet(content, max_len=220)
        if snippet:
            snippets.append({"role": role, "snippet": snippet})
        if len(snippets) >= 6:
            break

    return {
        "message_count": sum(role_counts.values()),
        "role_counts": role_counts,
        "role_sequence": role_sequence,
        "snippets": snippets,
    }


def _job_trace_row(item: Dict[str, Any], include_timeline: bool = False) -> Dict[str, Any]:
    meta = _result_metadata(item)
    session_id = str(item.get("session_id") or "")
    job_id = str(item.get("id") or "")
    created_at = str(item.get("created_at") or "")

    session_event = _get_session_item_for_job(session_id, job_id, created_at)
    msg_meta = _message_metadata_from_event(session_event)

    duration_ms = _job_duration_ms(item)

    row = {
        "job_id": job_id,
        "session_id": session_id,
        "user_id": str(item.get("owner_user_id") or ""),
        "status": str(item.get("status") or ""),
        "created_at": created_at,
        "updated_at": str(item.get("updated_at") or ""),
        "duration_ms": duration_ms,
        "response_kind": meta.get("response_kind"),
        "model": meta.get("model"),
        "generation_llm_calls": meta.get("generation_llm_calls"),
        "generation_usage": meta.get("generation_usage"),
        "content_chars": meta.get("content_chars"),
        "tool_names": meta.get("tool_names"),
        "tool_count": meta.get("tool_count"),
        "message_metadata": msg_meta,
        "error_summary": _safe_snippet(item.get("error") or "", max_len=220),
    }

    if include_timeline:
        messages = _json_loads_list(session_event.get("messages_json"))
        timeline = []
        for idx, msg in enumerate(messages):
            if not isinstance(msg, dict):
                continue
            timeline.append(
                {
                    "index": idx,
                    "role": str(msg.get("role") or "unknown"),
                    "snippet": _safe_snippet(msg.get("content"), max_len=220),
                }
            )
        row["timeline"] = timeline

        # Add streamed event summary if available.
        event_table = _get_table("JOB_EVENTS_TABLE")
        summary: Dict[str, int] = {}
        if event_table and job_id:
            try:
                resp = event_table.query(
                    KeyConditionExpression=Key("job_id").eq(job_id),
                    ScanIndexForward=True,
                    Limit=500,
                )
                for ev in resp.get("Items") or []:
                    et = str(ev.get("type") or "unknown")
                    summary[et] = _to_int(summary.get(et), 0) + 1
            except Exception:
                summary = {}
        row["job_event_types"] = summary

        log_group = _get_log_group_name()
        if log_group and job_id:
            query = (
                "fields @timestamp, @message | filter @message like /"
                + re.escape(job_id)
                + "/ | sort @timestamp asc | limit 50"
            )
            rows = _query_logs_insights(log_group, query, 24 * 60 * 60, limit=50)
            row["log_excerpts"] = [
                {
                    "timestamp": r.get("@timestamp"),
                    "message": _safe_snippet(r.get("@message"), max_len=300),
                }
                for r in rows
            ]

    return row


def handle_admin_overview(params: Dict[str, Any]) -> Dict[str, Any]:
    partial_data = False
    partial_errors: List[str] = []

    window_label, window_seconds = _parse_window(params, default_window="15m")
    items = []
    try:
        items = _get_job_items(window_seconds)
    except Exception as e:
        partial_data = True
        partial_errors.append(f"jobs_scan_failed:{e}")

    status_counts = {"PENDING": 0, "PROCESSING": 0, "COMPLETED": 0, "FAILED": 0}
    durations: List[int] = []
    for item in items:
        status = str(item.get("status") or "").upper()
        if status in status_counts:
            status_counts[status] += 1
        duration = _job_duration_ms(item)
        if duration is not None:
            durations.append(duration)

    total = len(items)
    completed = status_counts["COMPLETED"]
    failed = status_counts["FAILED"]
    completion_rate = (completed / total) if total else 0.0
    p95_end_to_end = _percentile(durations, 95.0)

    # Pull request metrics from trace logs.
    chat_requests = 0
    continue_requests = 0
    try:
        traces = _filter_trace_logs(window_seconds, limit=2000, event_names=["request_accepted"])
        for ev in traces:
            route = str(ev.get("route") or "")
            if route == "/chat":
                chat_requests += 1
            elif route == "/continue":
                continue_requests += 1
    except Exception as e:
        partial_data = True
        partial_errors.append(f"trace_request_count_failed:{e}")

    # Infra metrics.
    lambda_errors = 0.0
    lambda_throttles = 0.0
    dynamodb_throttles = 0.0
    function_name = str(os.getenv("APP_FUNCTION_NAME") or "").strip()
    if function_name:
        dims = [{"Name": "FunctionName", "Value": function_name}]
        try:
            lambda_errors = _metric_sum("AWS/Lambda", "Errors", dims, window_seconds)
            lambda_throttles = _metric_sum("AWS/Lambda", "Throttles", dims, window_seconds)
        except Exception as e:
            partial_data = True
            partial_errors.append(f"lambda_metrics_failed:{e}")

    for env_name in ["JOBS_TABLE", "JOB_EVENTS_TABLE", "SESSION_ITEMS_TABLE", "USERS_TABLE"]:
        tname = str(os.getenv(env_name) or "").strip()
        if not tname:
            continue
        try:
            dynamodb_throttles += _metric_sum(
                "AWS/DynamoDB",
                "ThrottledRequests",
                [{"Name": "TableName", "Value": tname}],
                window_seconds,
            )
        except Exception as e:
            partial_data = True
            partial_errors.append(f"dynamodb_throttles_failed:{env_name}:{e}")

    error_rate = (failed / total) if total else 0.0

    return {
        "window": window_label,
        "generated_at": _iso_now(),
        "jobs": {
            "pending": status_counts["PENDING"],
            "processing": status_counts["PROCESSING"],
            "completed": completed,
            "failed": failed,
            "completion_rate": completion_rate,
            "p95_end_to_end_ms": p95_end_to_end,
        },
        "api": {
            "chat_requests": chat_requests,
            "continue_requests": continue_requests,
            "error_rate": error_rate,
            "p95_latency_ms": p95_end_to_end,
        },
        "infrastructure": {
            "lambda_errors": lambda_errors,
            "lambda_throttles": lambda_throttles,
            "dynamodb_throttles": dynamodb_throttles,
        },
        "partial_data": partial_data,
        "partial_errors": partial_errors,
    }


def handle_admin_jobs(params: Dict[str, Any]) -> Dict[str, Any]:
    window_label, window_seconds = _parse_window(params, default_window="24h")
    limit = _parse_limit(params, default=50)
    offset = _decode_cursor(str((params or {}).get("cursor") or ""))
    status_filter = str((params or {}).get("status") or "").strip().upper()

    items = _get_job_items(window_seconds)
    if status_filter:
        items = [i for i in items if str(i.get("status") or "").upper() == status_filter]

    rows = []
    for item in items:
        meta = _result_metadata(item)
        rows.append(
            {
                "job_id": str(item.get("id") or ""),
                "session_id": str(item.get("session_id") or ""),
                "owner_user_id": str(item.get("owner_user_id") or ""),
                "status": str(item.get("status") or ""),
                "created_at": str(item.get("created_at") or ""),
                "updated_at": str(item.get("updated_at") or ""),
                "duration_ms": _job_duration_ms(item),
                "response_kind": meta.get("response_kind"),
                "model": meta.get("model"),
                "content_chars": meta.get("content_chars"),
                "tool_names": meta.get("tool_names"),
                "tool_count": meta.get("tool_count"),
                "error_summary": _safe_snippet(item.get("error"), 220),
            }
        )

    page = rows[offset : offset + limit]
    next_cursor = _encode_cursor(offset + limit) if (offset + limit) < len(rows) else None

    return {
        "window": window_label,
        "items": page,
        "next_cursor": next_cursor,
        "total": len(rows),
    }


def handle_admin_db(params: Dict[str, Any]) -> Dict[str, Any]:
    window_label, window_seconds = _parse_window(params, default_window="1h")
    partial_data = False
    partial_errors: List[str] = []

    table_envs = [
        "SESSIONS_TABLE",
        "SESSION_ITEMS_TABLE",
        "JOBS_TABLE",
        "JOB_EVENTS_TABLE",
        "USERS_TABLE",
    ]
    tables = []
    for env_name in table_envs:
        table_name = str(os.getenv(env_name) or "").strip()
        if not table_name:
            continue
        dims = [{"Name": "TableName", "Value": table_name}]
        try:
            read_units = _metric_sum("AWS/DynamoDB", "ConsumedReadCapacityUnits", dims, window_seconds)
            write_units = _metric_sum("AWS/DynamoDB", "ConsumedWriteCapacityUnits", dims, window_seconds)
            throttles = _metric_sum("AWS/DynamoDB", "ThrottledRequests", dims, window_seconds)
            p95_latency = _metric_p95("AWS/DynamoDB", "SuccessfulRequestLatency", dims, window_seconds)
        except Exception as e:
            partial_data = True
            partial_errors.append(f"db_metric_failed:{table_name}:{e}")
            read_units = 0.0
            write_units = 0.0
            throttles = 0.0
            p95_latency = 0.0

        tables.append(
            {
                "name": table_name,
                "read_units": read_units,
                "write_units": write_units,
                "throttled_requests": throttles,
                "successful_request_latency_ms_p95": p95_latency,
            }
        )

    return {
        "window": window_label,
        "tables": tables,
        "partial_data": partial_data,
        "partial_errors": partial_errors,
    }


def handle_admin_activity(params: Dict[str, Any]) -> Dict[str, Any]:
    window_label, window_seconds = _parse_window(params, default_window="24h")
    limit = _parse_limit(params, default=100)

    traces = _filter_trace_logs(window_seconds, limit=max(200, limit * 3), event_names=["request_accepted", "async_job_started", "async_job_completed", "async_job_failed"])
    traces.sort(key=lambda x: _to_int(x.get("_log_timestamp"), 0), reverse=True)

    rows = []
    for ev in traces:
        rows.append(
            {
                "timestamp": ev.get("timestamp") or "",
                "trace_event": ev.get("trace_event"),
                "user_id": ev.get("user_id") or ev.get("owner_user_id") or "",
                "email": ev.get("email") or "",
                "session_id": ev.get("session_id") or "",
                "job_id": ev.get("job_id") or "",
                "endpoint": ev.get("route") or "",
                "status": ev.get("status") or "",
                "duration_ms": ev.get("duration_ms"),
                "model": ev.get("model") or "",
                "tool_names": ev.get("tool_names") if isinstance(ev.get("tool_names"), list) else [],
            }
        )
        if len(rows) >= limit:
            break

    return {
        "window": window_label,
        "items": rows,
    }


def handle_admin_errors(params: Dict[str, Any]) -> Dict[str, Any]:
    window_label, window_seconds = _parse_window(params, default_window="24h")
    limit = _parse_limit(params, default=100)

    items = _get_job_items(window_seconds)
    rows = []
    for item in items:
        if str(item.get("status") or "").upper() != "FAILED":
            continue
        rows.append(
            {
                "timestamp": item.get("updated_at") or item.get("created_at") or "",
                "source": "jobs_table",
                "job_id": item.get("id") or "",
                "session_id": item.get("session_id") or "",
                "user_id": item.get("owner_user_id") or "",
                "status": item.get("status") or "",
                "error": _safe_snippet(item.get("error"), 300),
            }
        )

    log_errors = _filter_trace_logs(window_seconds, limit=max(200, limit * 3), event_names=["async_job_failed"])
    for ev in log_errors:
        rows.append(
            {
                "timestamp": ev.get("timestamp") or "",
                "source": "trace_logs",
                "job_id": ev.get("job_id") or "",
                "session_id": ev.get("session_id") or "",
                "user_id": ev.get("owner_user_id") or "",
                "status": "FAILED",
                "error": _safe_snippet(ev.get("error") or "", 300),
            }
        )

    rows.sort(key=lambda x: str(x.get("timestamp") or ""), reverse=True)
    return {
        "window": window_label,
        "items": rows[:limit],
        "total": len(rows),
    }


def handle_admin_chats_recent(params: Dict[str, Any]) -> Dict[str, Any]:
    # Retention locked to 24h for v1.
    _, window_seconds = _parse_window({"window": "24h"}, default_window="24h")
    limit = _parse_limit(params, default=50)
    offset = _decode_cursor(str((params or {}).get("cursor") or ""))

    filter_user = str((params or {}).get("user_id") or "").strip()
    filter_session = str((params or {}).get("session_id") or "").strip()
    filter_job = str((params or {}).get("job_id") or "").strip()
    filter_status = str((params or {}).get("status") or "").strip().upper()
    q = str((params or {}).get("q") or "").strip().lower()

    items = _get_job_items(window_seconds)

    filtered: List[Dict[str, Any]] = []
    for item in items:
        if filter_user and str(item.get("owner_user_id") or "") != filter_user:
            continue
        if filter_session and str(item.get("session_id") or "") != filter_session:
            continue
        if filter_job and str(item.get("id") or "") != filter_job:
            continue
        if filter_status and str(item.get("status") or "").upper() != filter_status:
            continue

        row = _job_trace_row(item, include_timeline=False)
        if q:
            haystack = " ".join(
                [
                    str(row.get("job_id") or ""),
                    str(row.get("session_id") or ""),
                    str(row.get("user_id") or ""),
                    str(row.get("model") or ""),
                    " ".join(row.get("tool_names") or []),
                    " ".join(s.get("snippet") for s in (row.get("message_metadata") or {}).get("snippets", []) if isinstance(s, dict)),
                ]
            ).lower()
            if q not in haystack:
                continue
        filtered.append(row)

    page = filtered[offset : offset + limit]
    next_cursor = _encode_cursor(offset + limit) if (offset + limit) < len(filtered) else None
    return {
        "window": "24h",
        "items": page,
        "next_cursor": next_cursor,
        "total": len(filtered),
    }


def handle_admin_chat_detail(job_id: str) -> Tuple[int, Dict[str, Any]]:
    jobs_table = _get_table("JOBS_TABLE")
    if not jobs_table:
        return 500, {"error": "JOBS_TABLE not configured"}

    try:
        item = jobs_table.get_item(Key={"id": job_id}).get("Item")
    except Exception as e:
        return 500, {"error": str(e)}

    if not item:
        return 404, {"error": "Job not found"}

    detail = _job_trace_row(item, include_timeline=True)
    return 200, {"item": detail}


def _admin_monitor_call(event: Dict[str, Any], admin: Dict[str, Any], status_code: int, started_at: float) -> None:
    params = event.get("queryStringParameters") or {}
    if not isinstance(params, dict):
        params = {}

    safe_params = {}
    for key, value in params.items():
        safe_params[str(key)] = _safe_snippet(value, max_len=120)

    payload = {
        "trace_event": "admin_api_access",
        "timestamp": _iso_now(),
        "admin_email": admin.get("email", ""),
        "admin_sub": admin.get("sub", ""),
        "path": str(event.get("path") or ""),
        "method": str(event.get("httpMethod") or ""),
        "status_code": status_code,
        "duration_ms": int((time.time() - started_at) * 1000),
        "query": safe_params,
    }
    logger.info(json.dumps(payload, separators=(",", ":")))


def handler(event, context):
    del context

    global _current_cors_origin
    _current_cors_origin = _resolve_cors_origin(event)

    method = str(event.get("httpMethod") or "GET").upper()
    path = str(event.get("path") or "")
    resource = str(event.get("resource") or path)
    params = event.get("queryStringParameters") or {}
    if not isinstance(params, dict):
        params = {}

    if method == "OPTIONS":
        return create_response(200, "")

    started_at = time.time()
    admin, auth_error = authenticate_admin(event)
    if auth_error:
        return auth_error

    cache_key = None
    if method == "GET":
        cache_key = _cache_key(event, admin)
        cached = _cache_get(cache_key)
        if cached is not None:
            response = create_response(200, cached)
            _admin_monitor_call(event, admin, 200, started_at)
            return response

    status = 404
    body: Dict[str, Any] = {"error": f"Not found: {method} {path}"}

    try:
        if method != "GET":
            status, body = 405, {"error": f"Method not allowed: {method}"}
        elif path == "/admin/overview":
            status, body = 200, handle_admin_overview(params)
        elif path == "/admin/jobs":
            status, body = 200, handle_admin_jobs(params)
        elif path == "/admin/db":
            status, body = 200, handle_admin_db(params)
        elif path == "/admin/activity":
            status, body = 200, handle_admin_activity(params)
        elif path == "/admin/errors":
            status, body = 200, handle_admin_errors(params)
        elif path == "/admin/chats/recent":
            status, body = 200, handle_admin_chats_recent(params)
        elif resource == "/admin/chats/{job_id}":
            path_params = event.get("pathParameters") or {}
            job_id = str(path_params.get("job_id") or "").strip()
            if not job_id:
                status, body = 400, {"error": "Missing job_id"}
            else:
                status, body = handle_admin_chat_detail(job_id)
    except ClientError as e:
        status, body = 500, {"error": str(e)}
    except Exception as e:
        status, body = 500, {"error": str(e)}

    if status == 200 and cache_key:
        _cache_set(cache_key, body)

    response = create_response(status, body)
    _admin_monitor_call(event, admin, status, started_at)
    return response
