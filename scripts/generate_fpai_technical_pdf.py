#!/usr/bin/env python3
"""
Generate a technical overview PDF for the FPAI app (frontend + backend + analytics).

Constraints:
- No external Python dependencies (network may be restricted).
- Writes final artifact to output/pdf/.
"""

from __future__ import annotations

import datetime as _dt
import os
import re
from dataclasses import dataclass
from typing import Iterable, List, Optional, Tuple


PAGE_W, PAGE_H = 612.0, 792.0  # US Letter points
M_L, M_R, M_T, M_B = 54.0, 54.0, 54.0, 54.0
CONTENT_W = PAGE_W - M_L - M_R


def _pdf_escape(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
        .replace("\r", "")
    )

def _ascii_normalize(text: str) -> str:
    if text is None:
        return ""
    s = str(text)
    replacements = {
        "\u00a0": " ",
        "\u2009": " ",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2010": "-",
        "\u2011": "-",
        "\u2012": "-",
        "\u2013": "-",
        "\u2014": "-",
        "\u2212": "-",
        "\u2022": "-",
        "\u2026": "...",
        "\u2192": "->",
        "\u2713": "OK",
        "\u26a0": "WARN",
        "\U0001f7e2": "OK",
        "\U0001f7e1": "WARN",
        "\U0001f534": "FAIL",
    }
    for k, v in replacements.items():
        s = s.replace(k, v)
    # Collapse any remaining non-ASCII characters.
    s = s.encode("ascii", "replace").decode("ascii")
    # Replace replacement chars with '?'
    s = s.replace("\ufffd", "?")
    return s


def _avg_char_width(font: str) -> float:
    # Heuristic widths (in "em") for word-wrapping without font metrics.
    # Works well enough for Helvetica/Courier typical English technical prose.
    font = font.lower()
    if "courier" in font:
        return 0.60
    if "bold" in font:
        return 0.53
    return 0.50


def _wrap_text(text: str, *, font: str, size: float, max_width: float) -> List[str]:
    if not text:
        return [""]

    # Preserve manual newlines: wrap each line separately.
    raw_lines = _ascii_normalize(text).split("\n")
    out: List[str] = []
    char_w = _avg_char_width(font) * size
    max_chars = max(10, int(max_width / max(1e-6, char_w)))

    for raw in raw_lines:
        line = raw.rstrip()
        if not line:
            out.append("")
            continue

        words = re.split(r"\s+", line.strip())
        cur = ""
        for w in words:
            if not cur:
                cur = w
                continue
            if len(cur) + 1 + len(w) <= max_chars:
                cur = f"{cur} {w}"
            else:
                out.append(cur)
                cur = w
        if cur:
            out.append(cur)

    return out


@dataclass(frozen=True)
class Style:
    font: str
    size: float
    leading: float
    space_before: float = 0.0
    space_after: float = 0.0


ST_BODY = Style(font="Helvetica", size=10.5, leading=14.0, space_before=0.0, space_after=6.0)
ST_H1 = Style(font="Helvetica-Bold", size=20.0, leading=26.0, space_before=8.0, space_after=10.0)
ST_H2 = Style(font="Helvetica-Bold", size=14.0, leading=18.0, space_before=12.0, space_after=6.0)
ST_H3 = Style(font="Helvetica-Bold", size=12.0, leading=16.0, space_before=10.0, space_after=4.0)
ST_CODE = Style(font="Courier", size=9.0, leading=12.0, space_before=6.0, space_after=8.0)
ST_SMALL = Style(font="Helvetica", size=9.0, leading=12.0, space_before=0.0, space_after=4.0)


@dataclass
class Element:
    kind: str
    text: str = ""
    bullets: Optional[List[str]] = None
    level: int = 0


class _Layout:
    def __init__(self):
        self.page = 1
        self.y = PAGE_H - M_T
        self.heading_pages: List[Tuple[str, int, str]] = []  # (kind, page, text)

    def ensure_space(self, needed: float):
        if self.y - needed < M_B:
            self.page += 1
            self.y = PAGE_H - M_T


class _PDF:
    def __init__(self):
        self._objects: List[bytes] = []

    def add_obj(self, data: bytes) -> int:
        self._objects.append(data)
        return len(self._objects)

    def build(self, *, root_obj_id: int, info_obj_id: int | None = None) -> bytes:
        header = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"
        offsets = []
        out = bytearray(header)
        for i, obj in enumerate(self._objects, start=1):
            offsets.append(len(out))
            out.extend(f"{i} 0 obj\n".encode("ascii"))
            out.extend(obj)
            if not obj.endswith(b"\n"):
                out.extend(b"\n")
            out.extend(b"endobj\n")

        xref_pos = len(out)
        out.extend(b"xref\n")
        out.extend(f"0 {len(self._objects) + 1}\n".encode("ascii"))
        out.extend(b"0000000000 65535 f \n")
        for off in offsets:
            out.extend(f"{off:010d} 00000 n \n".encode("ascii"))

        out.extend(b"trailer\n")
        trailer = f"<< /Size {len(self._objects) + 1} /Root {root_obj_id} 0 R"
        if info_obj_id is not None:
            trailer += f" /Info {info_obj_id} 0 R"
        trailer += " >>\n"
        out.extend(trailer.encode("ascii"))
        out.extend(b"startxref\n")
        out.extend(f"{xref_pos}\n".encode("ascii"))
        out.extend(b"%%EOF\n")
        return bytes(out)


def _simulate(elements: Iterable[Element]) -> _Layout:
    layout = _Layout()

    for el in elements:
        if el.kind == "pagebreak":
            layout.page += 1
            layout.y = PAGE_H - M_T
            continue

        if el.kind in {"h1", "h2", "h3"}:
            st = ST_H1 if el.kind == "h1" else ST_H2 if el.kind == "h2" else ST_H3
            layout.ensure_space(st.space_before + st.leading + st.space_after)
            layout.y -= st.space_before
            layout.heading_pages.append((el.kind, layout.page, el.text))
            lines = _wrap_text(el.text, font=st.font, size=st.size, max_width=CONTENT_W)
            layout.y -= len(lines) * st.leading
            layout.y -= st.space_after
            continue

        if el.kind == "p":
            st = ST_BODY
            lines = _wrap_text(el.text, font=st.font, size=st.size, max_width=CONTENT_W)
            needed = st.space_before + len(lines) * st.leading + st.space_after
            layout.ensure_space(needed)
            layout.y -= st.space_before
            layout.y -= len(lines) * st.leading
            layout.y -= st.space_after
            continue

        if el.kind == "small":
            st = ST_SMALL
            lines = _wrap_text(el.text, font=st.font, size=st.size, max_width=CONTENT_W)
            needed = st.space_before + len(lines) * st.leading + st.space_after
            layout.ensure_space(needed)
            layout.y -= st.space_before
            layout.y -= len(lines) * st.leading
            layout.y -= st.space_after
            continue

        if el.kind == "bullets":
            st = ST_BODY
            bullets = el.bullets or []
            needed_total = st.space_before + st.space_after
            # each bullet roughly 1-2 wrapped lines; simulate conservatively
            for b in bullets:
                wrapped = _wrap_text(f"- {b}", font=st.font, size=st.size, max_width=CONTENT_W)
                needed_total += len(wrapped) * st.leading
            layout.ensure_space(needed_total)
            layout.y -= st.space_before
            for b in bullets:
                wrapped = _wrap_text(f"- {b}", font=st.font, size=st.size, max_width=CONTENT_W)
                layout.y -= len(wrapped) * st.leading
            layout.y -= st.space_after
            continue

        if el.kind == "code":
            st = ST_CODE
            code_lines = (el.text or "").rstrip("\n").split("\n") if el.text else [""]
            # wrap long code lines by char count
            wrapped_lines: List[str] = []
            char_w = _avg_char_width(st.font) * st.size
            max_chars = max(20, int(CONTENT_W / max(1e-6, char_w)))
            for cl in code_lines:
                if len(cl) <= max_chars:
                    wrapped_lines.append(cl)
                else:
                    for i in range(0, len(cl), max_chars):
                        wrapped_lines.append(cl[i : i + max_chars])
            needed = st.space_before + len(wrapped_lines) * st.leading + st.space_after
            layout.ensure_space(needed)
            layout.y -= st.space_before
            layout.y -= len(wrapped_lines) * st.leading
            layout.y -= st.space_after
            continue

        raise ValueError(f"Unknown element kind: {el.kind}")

    return layout


def _render(elements: Iterable[Element], toc_lines: List[str]) -> Tuple[List[bytes], int]:
    pages: List[List[str]] = [[]]
    page_no = 1
    y = PAGE_H - M_T

    def new_page():
        nonlocal page_no, y
        pages.append([])
        page_no += 1
        y = PAGE_H - M_T

    def ensure_space(needed: float):
        nonlocal y
        if y - needed < M_B:
            new_page()

    def add_text_line(x: float, y_pos: float, font_key: str, size: float, text: str):
        text = _ascii_normalize(text)
        pages[-1].append(
            f"BT /{font_key} {size:.2f} Tf 1 0 0 1 {x:.2f} {y_pos:.2f} Tm ({_pdf_escape(text)}) Tj ET"
        )

    def add_rule(y_pos: float):
        # thin gray rule
        pages[-1].append(f"0.85 G 0.85 g 0.5 w {M_L:.2f} {y_pos:.2f} m {(PAGE_W - M_R):.2f} {y_pos:.2f} l S 0 G 0 g")

    def add_footer():
        # page number bottom-right
        pages[-1].append(
            f"BT /F1 9 Tf 1 0 0 1 {(PAGE_W - M_R - 40):.2f} {(M_B - 24):.2f} Tm (Page {page_no}) Tj ET"
        )

    def render_paragraph(text: str, st: Style, *, indent: float = 0.0):
        nonlocal y
        lines = _wrap_text(text, font=st.font, size=st.size, max_width=CONTENT_W - indent)
        needed = st.space_before + len(lines) * st.leading + st.space_after
        ensure_space(needed)
        y -= st.space_before
        for line in lines:
            add_text_line(M_L + indent, y, _font_key(st.font), st.size, line)
            y -= st.leading
        y -= st.space_after

    def render_heading(text: str, st: Style):
        nonlocal y
        lines = _wrap_text(text, font=st.font, size=st.size, max_width=CONTENT_W)
        needed = st.space_before + len(lines) * st.leading + st.space_after + 2
        ensure_space(needed)
        y -= st.space_before
        for line in lines:
            add_text_line(M_L, y, _font_key(st.font), st.size, line)
            y -= st.leading
        # subtle divider after H1/H2
        if st in (ST_H1, ST_H2):
            add_rule(y + st.space_after * 0.3)
        y -= st.space_after

    def render_bullets(items: List[str], st: Style):
        nonlocal y
        needed_total = st.space_before + st.space_after
        wrapped_all: List[List[str]] = []
        for b in items:
            wrapped = _wrap_text(f"- {b}", font=st.font, size=st.size, max_width=CONTENT_W)
            wrapped_all.append(wrapped)
            needed_total += len(wrapped) * st.leading
        ensure_space(needed_total)
        y -= st.space_before
        for wrapped in wrapped_all:
            for line in wrapped:
                add_text_line(M_L, y, _font_key(st.font), st.size, line)
                y -= st.leading
        y -= st.space_after

    def render_code(text: str, st: Style):
        nonlocal y
        code_lines = (text or "").rstrip("\n").split("\n") if text else [""]
        char_w = _avg_char_width(st.font) * st.size
        max_chars = max(20, int(CONTENT_W / max(1e-6, char_w)))
        wrapped_lines: List[str] = []
        for cl in code_lines:
            if len(cl) <= max_chars:
                wrapped_lines.append(cl)
            else:
                for i in range(0, len(cl), max_chars):
                    wrapped_lines.append(cl[i : i + max_chars])
        needed = st.space_before + len(wrapped_lines) * st.leading + st.space_after
        ensure_space(needed)
        y -= st.space_before
        # light background box
        box_h = len(wrapped_lines) * st.leading + 8
        y_top = y + 4
        pages[-1].append(
            f"0.96 g {M_L:.2f} {(y - box_h + 6):.2f} {CONTENT_W:.2f} {box_h:.2f} re f 0 g"
        )
        for line in wrapped_lines:
            add_text_line(M_L + 8, y, _font_key(st.font), st.size, line)
            y -= st.leading
        y -= st.space_after

    # --- Title page ---
    render_heading("First Principle AI (FPAI) - Technical Summary", ST_H1)
    render_paragraph(
        "This document is generated from the repository source code to help technical readers understand "
        "the system architecture, implementation details, and operational characteristics of the FPAI app.",
        ST_BODY,
    )
    render_bullets(
        [
            f"Generated: {_dt.datetime.now().strftime('%Y-%m-%d %H:%M')}".strip(),
            f"Repository: {os.path.abspath(os.getcwd())}",
        ],
        ST_SMALL,
    )
    render_paragraph(
        "Audience: engineers, technical reviewers, and academic evaluators. "
        "Focus: how the system works end-to-end (frontend, backend, prompts, APIs, hosting, analytics).",
        ST_BODY,
    )
    add_footer()
    new_page()

    # --- Contents (simple TOC) ---
    render_heading("Contents", ST_H2)
    render_bullets(toc_lines, ST_BODY)
    add_footer()
    new_page()

    # --- Main content ---
    for el in elements:
        if el.kind == "pagebreak":
            add_footer()
            new_page()
            continue
        if el.kind == "h1":
            render_heading(el.text, ST_H1)
            continue
        if el.kind == "h2":
            render_heading(el.text, ST_H2)
            continue
        if el.kind == "h3":
            render_heading(el.text, ST_H3)
            continue
        if el.kind == "p":
            render_paragraph(el.text, ST_BODY)
            continue
        if el.kind == "small":
            render_paragraph(el.text, ST_SMALL)
            continue
        if el.kind == "bullets":
            render_bullets(el.bullets or [], ST_BODY)
            continue
        if el.kind == "code":
            render_code(el.text, ST_CODE)
            continue
        raise ValueError(f"Unknown element kind: {el.kind}")

    add_footer()

    # convert pages to PDF streams
    streams = []
    for cmds in pages:
        stream = "\n".join(cmds).encode("utf-8")
        streams.append(stream)
    return streams, len(pages)


def _font_key(font_name: str) -> str:
    name = font_name.lower()
    if name == "helvetica":
        return "F1"
    if name == "helvetica-bold":
        return "F2"
    if name == "courier":
        return "F3"
    return "F1"


def build_document_elements() -> List[Element]:
    base_url = _infer_api_base_url() or "https://sfc3x4krb1.execute-api.us-east-1.amazonaws.com/prod"
    frontend_deps = _read_frontend_deps()
    backend_reqs = _read_backend_requirements()

    els: List[Element] = []

    els += [
        Element("h1", "1. What The App Does"),
        Element(
            "p",
            "First Principle AI (FPAI) is an AI tutoring application that explains topics from first principles, "
            "presenting answers as structured 'blocks' that can be expanded into deeper sub-blocks and threaded follow-ups. "
            "The system is designed for premium UX, fast UI rendering, and support for long-running tool calls "
            "(e.g., generating Manim animations) via an asynchronous job pipeline.",
        ),
        Element(
            "bullets",
            bullets=[
                "Primary user flow: authenticate (Firebase) -> ask a question -> backend generates a 'block' -> user expands via drill-down sub-blocks or threads.",
                "Media support: static images via Brave/Wikimedia search tools; videos via Manim-generated math animations uploaded to S3.",
                "Document support: user uploads files to S3 using presigned URLs; backend can stage supported files for OpenAI File Search per session.",
            ],
        ),
        Element("pagebreak"),
        Element("h1", "2. High-Level Architecture"),
        Element(
            "p",
            "At a high level, FPAI is a static Next.js frontend served via S3 + CloudFront, "
            "backed by a serverless Python API on AWS (API Gateway -> Lambda). The Lambda function "
            "integrates with LLM providers, media search providers, and AWS data stores.",
        ),
        Element(
            "bullets",
            bullets=[
                "Frontend hosting: Next.js static export synced to S3; CloudFront as CDN with invalidations on deploy.",
                "Backend hosting: AWS SAM deploys a Lambda container image behind API Gateway (regional endpoint).",
                "Auth: Firebase ID tokens generated in the browser; verified server-side via Firebase Admin SDK.",
                "State/data: DynamoDB tables for sessions, append-only session events, jobs, job stream events, users, invites, feedback, waitlist; S3 bucket for uploads and generated animations.",
            ],
        ),
        Element(
            "h2",
            "2.1 Key AWS Resources (from backend/template.yaml)",
        ),
        Element(
            "bullets",
            bullets=[
                "API Gateway: AWS::Serverless::Api (stage per environment: dev/staging/prod).",
                "Lambda: AWS::Serverless::Function (container image), Timeout=900s, MemorySize=3008MB.",
                "DynamoDB: fpai-sessions-<env>, fpai-session-items-<env>, fpai-jobs-<env> (TTL), fpai-job-events-<env> (TTL), fpai-users-<env>, fpai-invites-<env>, fpai-feedback-<env>, fpai-waitlist-<env>.",
                "S3: fpai-assets-<env>-<accountId> (uploads and animations; CORS enabled).",
                "CloudWatch logs: log group with 14-day retention.",
                "Secrets Manager: secret id fpai/api-keys* contains OPENAI_API_KEY, GEMINI_API_KEY, BRAVE_API_KEY, FIREBASE_SERVICE_ACCOUNT_JSON.",
            ],
        ),
        Element("pagebreak"),
        Element("h1", "3. Frontend Development"),
        Element("h2", "3.1 Tech Stack"),
        Element(
            "bullets",
            bullets=[
                "Framework: Next.js 16 (App Router) configured for static export (output='export', trailingSlash=true).",
                "Language: TypeScript (React 19).",
                "Styling: Tailwind CSS + design tokens and inline styles for performance and consistency.",
                "Auth: Firebase client SDK (email/password and Google sign-in) with ID token retrieval.",
                "Animations: framer-motion for UI motion; canvas effects for landing visuals.",
                "Rendering: KaTeX for math; prism-react-renderer for code highlighting; react-to-print for printing; xlsx (dynamic import) for spreadsheet preview.",
            ],
        ),
        Element("h3", "Frontend package.json (selected dependencies)"),
        Element("code", text=_format_kv_block(frontend_deps, max_items=28)),
        Element("h2", "3.2 App Routes / Pages (selected)"),
        Element(
            "bullets",
            bullets=[
                "/ (landing), /about, /team: marketing + animated visuals.",
                "/app: main chat/app shell with sidebar and message list.",
                "/session: block-based session viewer (single-block focus + map overlay).",
                "/documents: document browser driven by backend /documents scanning.",
                "/feedback: feedback view placeholder plus per-message thumbs up/down actions.",
                "/demo: demo page for backend connectivity tests.",
            ],
        ),
        Element("h2", "3.3 State Management"),
        Element(
            "p",
            "The frontend uses React Context + useReducer patterns for predictable state transitions. "
            "Chat state is centralized in ChatContext; authentication is handled via AuthContext.",
        ),
        Element(
            "bullets",
            bullets=[
                "ChatContext: conversations list, active sidebar view, modal state, input state, sessions pagination.",
                "AuthContext: Firebase user, modal control, getIdToken(), signOut(), refreshAccess() (beta gate plumbing).",
            ],
        ),
        Element("h2", "3.4 Backend Integration (Async Jobs + Optional Streaming)"),
        Element(
            "p",
            "The API client (frontend/src/lib/api.ts) calls POST /chat or POST /continue and expects a 202 Accepted with a job_id. "
            "It then either (a) long-polls /jobs/{job_id} until completed, or (b) consumes incremental deltas from /jobs/{job_id}/events "
            "when NEXT_PUBLIC_ENABLE_JOB_EVENT_STREAMING is enabled and the backend reports stream_supported=true.",
        ),
        Element(
            "code",
            text=(
                "Authorization: Bearer <firebase-id-token>\n\n"
                "POST /chat -> 202 { session_id, job_id, stream_supported }\n"
                "GET  /jobs/{job_id} -> { status: PENDING|PROCESSING|COMPLETED|FAILED, result }\n"
                "GET  /jobs/{job_id}/events?after=<cursor>&limit=200&wait_ms=25000 -> deltas (answer_delta, reasoning_delta, done/error)\n"
            ),
        ),
        Element("h2", "3.5 Key UI Components (selected)"),
        Element(
            "bullets",
            bullets=[
                "App shell: AppShell, Sidebar, ChatInput, MessageList, SearchModal, GoldenGuideModal.",
                "Block UI: SessionView, GuidedSessionView, BlockMap, BlockContentRenderer, TextbookRenderer.",
                "Content rendering: block-types components for headings, paragraphs, tables, math (KaTeX), code, media, learning objectives, key terms, quiz, references, YouTube embeds.",
                "Attachments: FileAttachmentCard + FileViewerOverlay (PDF iframe, code/JSON preview, CSV/Excel parsing).",
                "Feedback + UX: MessageActionsBar (copy + thumbs up/down -> backend /feedback), VersionCheck (version.json cache-busting reload).",
            ],
        ),
        Element("pagebreak"),
        Element("h1", "4. Backend Development"),
        Element("h2", "4.1 Tech Stack"),
        Element(
            "bullets",
            bullets=[
                "Runtime: Python 3.11 (Lambda container image).",
                "Deployment: AWS SAM (template.yaml + samconfig.toml), GitHub Actions with OIDC role assumption.",
                "AWS services: API Gateway, Lambda, DynamoDB, S3, Secrets Manager, CloudWatch Logs.",
                "LLMs: OpenAI Responses API via openai Python SDK; Google Gemini via google-genai SDK.",
                "Tools: Brave Image Search + Wikimedia Commons search; Manim for math animations (code generated by LLM, rendered server-side, uploaded to S3).",
                "Auth: Firebase Admin SDK verifies ID tokens; optional local bypass via AUTH_REQUIRED=false.",
            ],
        ),
        Element("h3", "Backend requirements.txt"),
        Element("code", text="\n".join(backend_reqs) if backend_reqs else "(requirements.txt not found)"),
        Element("h2", "4.2 Request Lifecycle (Chat/Continue)"),
        Element(
            "bullets",
            bullets=[
                "1) API Gateway receives request -> Lambda handler routes by (path, method).",
                "2) Authentication middleware verifies Firebase ID token (Bearer header).",
                "3) POST /chat creates a new Session; POST /continue loads existing Session and validates ownership.",
                "4) Both endpoints create an async Job record (JobsTable) and self-invoke Lambda asynchronously (InvocationType=Event).",
                "5) Worker path (process_async_job) loads session, downloads attachments from S3 (if any), stages supported files for OpenAI File Search, runs the agent, persists results to DynamoDB as an immutable session event, updates job status/result, and emits job-events deltas when enabled.",
            ],
        ),
        Element("h2", "4.3 Data Model and Persistence"),
        Element(
            "p",
            "Sessions are stored as metadata plus an append-only event log. This makes writes idempotent per job and supports replaying history by rehydrating events.",
        ),
        Element(
            "bullets",
            bullets=[
                "SessionsTable: session metadata (system_prompt, user_profile, owner_user_id, title, usage totals, openai_vector_store_id, is_hidden).",
                "SessionItemsTable: append-only events keyed by (session_id, sk='EVT#<epoch_ms>#<job_id>'). Each event stores messages_json and block_json and optional parent_block_id.",
                "Blocks: nested tree is reconstructed on read by parent_block_id links; root blocks become main blocks (depth 0).",
                "UsersTable: per-user profile/memory and metadata (token usage, active job id, beta access metadata).",
            ],
        ),
        Element("h2", "4.4 System Prompts (Inventory)"),
        Element(
            "p",
            "Prompt templates live in backend/tutor_prompts.py and backend/math_anim.py. They are injected depending on flow: "
            "pre-flight context assessment, main tutor behavior (digital textbook style), topic calibration, and specialized sub-block/threaded follow-ups. "
            "Manim generation uses a dedicated system prompt focused on layout constraints and performance.",
        ),
        Element(
            "bullets",
            bullets=[
                "PRE_FLIGHT_PROMPT_TEMPLATE: decides READY vs conversational clarification for educational topics.",
                "SYSTEM_PROMPT_HEAD + DIGITAL_TEXTBOOK_STYLE_INSTRUCTIONS: main tutor behavior with profile-driven adaptation and structured output rules.",
                "BLOCK_PROMPT_TEMPLATE: topic calibration questions (familiarity, goal/use-case, barrier).",
                "get_subblock_system_prompt(...): drill-down mode for highlighted context; strict constraints (no onboarding).",
                "get_threaded_response_system_prompt(...): follow-up mode using full parent block content as context.",
                "MANIM_SYSTEM_PROMPT: LLM-to-code instructions for Manim animations (short, simple, readable, avoid stacking).",
            ],
        ),
        Element("h2", "4.5 Tools / Agent Capabilities"),
        Element(
            "bullets",
            bullets=[
                "search_brave_images(query, limit): modern/photographic images with URL verification.",
                "search_wiki_images(query, limit): encyclopedic/diagram images with URL verification.",
                "generate_math_animation(topic): generate Manim code via LLM, render video, upload to S3, return presigned URL + s3_key for renewal.",
                "update_learner_profile(...): agent-driven memory/profile updates within a session.",
                "create_main_block(...): structured teaching artifact (markdown narrative + structured objectives/terms/quiz/references/youtube).",
                "OpenAI built-ins (optional): web_search tool and file_search tool with per-session vector store.",
            ],
        ),
        Element("h2", "4.6 Public API Surface (Routes)"),
        Element(
            "p",
            f"Deployed API base (per API_ENDPOINT.md): {base_url}",
        ),
        Element(
            "bullets",
            bullets=[
                "GET /health: health check (returns version).",
                "GET /tools: returns the agent tool schema list.",
                "POST /chat: start a new session (returns 202 with job_id).",
                "POST /continue: continue a session (returns 202 with job_id).",
                "GET /jobs/{job_id}: poll for job completion and retrieve result.",
                "GET /jobs/{job_id}/events: long-poll incremental deltas (when enabled).",
                "GET /sessions: list sessions for authenticated user (pagination cursor).",
                "GET /session?id=...: fetch full session (messages + blocks).",
                "PUT /session?id=...: update session metadata (title).",
                "DELETE /session?id=...: soft-delete session (is_hidden).",
                "POST /uploads/presigned: get S3 PUT presigned URL for uploads.",
                "GET /documents: scan sessions for uploaded non-image documents and provide previews.",
                "GET/PUT/DELETE /memory: read/update/clear persisted per-user memory/profile.",
                "GET /status: token usage quota for the user (daily reset, MAX_USER_TOKENS).",
                "POST /feedback: store thumbs up/down feedback (FeedbackTable).",
                "GET /access and POST /invites/redeem: beta gate endpoints (present, but beta gate currently disabled in code path).",
                "POST /waitlist: present but returns 410 WAITLIST_CLOSED in current implementation.",
            ],
        ),
        Element("h2", "4.7 Deployment and Hosting Details"),
        Element(
            "p",
            "Deployments are automated with GitHub Actions. Backend deploy workflow performs quality gates, syncs secrets to AWS Secrets Manager, "
            "then runs 'sam build' and 'sam deploy' with parameter overrides per environment.",
        ),
        Element(
            "bullets",
            bullets=[
                "Backend workflow: .github/workflows/deploy-backend-aws.yml (OIDC -> arn:aws:iam::675177356722:role/GitHubActionsDeployer).",
                "Secrets sync: OPENAI_API_KEY, GEMINI_API_KEY (or GOOGLE_API_KEY), FIREBASE_SERVICE_ACCOUNT_JSON stored in Secrets Manager (fpai/api-keys*).",
                "Frontend workflow: .github/workflows/deploy-frontend-aws.yml builds static export and syncs to S3 + invalidates CloudFront.",
                "CORS: backend enforces an allowlist (ALLOWED_ORIGINS plus suffixes) and sets Access-Control-Allow-Origin dynamically per request.",
            ],
        ),
        Element("pagebreak"),
        Element("h2", "4.8 Limits, Guards, and Policies (selected)"),
        Element(
            "bullets",
            bullets=[
                "Question/message max length: 100000 characters (_MAX_QUESTION_CHARS).",
                "Attachments: up to 8 per request; max image size 50MB; max other file size 500MB.",
                "Job event streaming: long-poll wait_ms up to 25000ms; limit up to 500 events per page.",
                "User token quota: MAX_USER_TOKENS (default 5000000) enforced on /chat and /continue with daily reset in America/New_York.",
                "Per-user concurrency: one active PENDING/PROCESSING job at a time (active_job_id tracked in UsersTable metadata).",
                "Allowed model selection from client: ALLOWED_MODELS = { gpt-5.2 }.",
            ],
        ),
        Element("pagebreak"),
        Element("h1", "5. Analytics, Telemetry, and Observability"),
        Element(
            "p",
            "FPAI includes lightweight first-party usage tracking and feedback capture. "
            "No dedicated third-party product analytics SDK (e.g., PostHog/Segment/GA4) is present in the codebase.",
        ),
        Element("h2", "5.1 Token and Generation Usage"),
        Element(
            "bullets",
            bullets=[
                "Per-block: agent records generation_usage (input/output/total tokens + cached + reasoning tokens) into Block.metadata.",
                "Per-session: Session.usage maintains per-request usage entries and aggregate totals; stored in SessionsTable.",
                "Per-user quota: UsersTable.metadata.total_tokens_used tracked with daily reset boundary (America/New_York) and enforced on /chat and /continue. GET /status reports usage + limit.",
            ],
        ),
        Element("h2", "5.2 Feedback Signals"),
        Element(
            "bullets",
            bullets=[
                "Frontend: MessageActionsBar sends thumbs up/down to POST /feedback with session_id/block_id/message_id and a 200-char snippet.",
                "Backend: handle_feedback writes to FeedbackTable (id, user_id, vote, created_at, plus optional identifiers).",
            ],
        ),
        Element("h2", "5.3 Operational Signals"),
        Element(
            "bullets",
            bullets=[
                "Async job status: JobsTable records PENDING/PROCESSING/COMPLETED/FAILED with result payload or error.",
                "Optional streaming: JobEventsTable stores incremental deltas for improved perceived latency; consumed by frontend when enabled.",
                "Logging: Lambda logs to CloudWatch (retention 14 days per template).",
                "Frontend versioning: workflow writes version.json with buildId; VersionCheck triggers cache-busting reload when build id changes.",
            ],
        ),
        Element("pagebreak"),
        Element("h1", "Appendix A. Environment Variables"),
        Element("h2", "A.1 Frontend (NEXT_PUBLIC_*)"),
        Element(
            "code",
            text=(
                "NEXT_PUBLIC_API_URL\n"
                "NEXT_PUBLIC_API_BASE_URL\n"
                "NEXT_PUBLIC_SITE_URL\n"
                "NEXT_PUBLIC_ENABLE_JOB_EVENT_STREAMING\n"
                "NEXT_PUBLIC_BUILD_ID\n"
                "\n"
                "NEXT_PUBLIC_FIREBASE_API_KEY\n"
                "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN\n"
                "NEXT_PUBLIC_FIREBASE_PROJECT_ID\n"
                "NEXT_PUBLIC_FIREBASE_APP_ID\n"
                "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID\n"
            ),
        ),
        Element("h2", "A.2 Backend (Lambda env / SAM parameters)"),
        Element(
            "code",
            text=(
                "ENVIRONMENT\n"
                "OPENAI_BASE_URL\n"
                "OPENAI_MODEL\n"
                "OPENAI_API_KEY  (from Secrets Manager)\n"
                "GEMINI_API_KEY  (from Secrets Manager)\n"
                "BRAVE_API_KEY   (from Secrets Manager)\n"
                "\n"
                "FIREBASE_PROJECT_ID\n"
                "FIREBASE_SERVICE_ACCOUNT_JSON (from Secrets Manager)\n"
                "AUTH_REQUIRED (default true)\n"
                "\n"
                "SESSIONS_TABLE\n"
                "SESSION_ITEMS_TABLE\n"
                "JOBS_TABLE\n"
                "JOB_EVENTS_TABLE\n"
                "USERS_TABLE\n"
                "INVITES_TABLE\n"
                "FEEDBACK_TABLE\n"
                "WAITLIST_TABLE\n"
                "ASSETS_BUCKET\n"
                "\n"
                "ENABLE_JOB_EVENT_STREAMING\n"
                "MAX_USER_TOKENS\n"
                "\n"
                "MATH_ANIM_LLM_PROVIDER\n"
                "MATH_ANIM_MODEL\n"
            ),
        ),
        Element("h1", "Appendix B. System Prompt Locations"),
        Element(
            "bullets",
            bullets=[
                "backend/tutor_prompts.py: PRE_FLIGHT_PROMPT_TEMPLATE, BLOCK_PROMPT_TEMPLATE, SYSTEM_PROMPT_HEAD, DIGITAL_TEXTBOOK_STYLE_INSTRUCTIONS, get_subblock_system_prompt, get_threaded_response_system_prompt.",
                "backend/math_anim.py: MANIM_SYSTEM_PROMPT (LLM-to-Manim code generation).",
                "backend/agent.py: runtime policy instructions (block decision protocol, memory update instruction, animation policy instruction, clarification hard rule).",
            ],
        ),
        Element("pagebreak"),
        Element("h1", "Appendix C. System Prompt Templates (Verbatim, ASCII-normalized)"),
        Element("h2", "C.1 PRE_FLIGHT_PROMPT_TEMPLATE (backend/tutor_prompts.py)"),
        Element("code", text=_extract_py_triple_quote("backend/tutor_prompts.py", "PRE_FLIGHT_PROMPT_TEMPLATE") or "(not found)"),
        Element("h2", "C.2 BLOCK_PROMPT_TEMPLATE (backend/tutor_prompts.py)"),
        Element("code", text=_extract_py_triple_quote("backend/tutor_prompts.py", "BLOCK_PROMPT_TEMPLATE") or "(not found)"),
        Element("h2", "C.3 SYSTEM_PROMPT_HEAD (backend/tutor_prompts.py)"),
        Element("code", text=_extract_py_triple_quote("backend/tutor_prompts.py", "SYSTEM_PROMPT_HEAD") or "(not found)"),
        Element("h2", "C.4 DIGITAL_TEXTBOOK_STYLE_INSTRUCTIONS (backend/tutor_prompts.py)"),
        Element("code", text=_extract_py_triple_quote("backend/tutor_prompts.py", "DIGITAL_TEXTBOOK_STYLE_INSTRUCTIONS") or "(not found)"),
        Element("h2", "C.5 MANIM_SYSTEM_PROMPT (backend/math_anim.py)"),
        Element("code", text=_extract_py_triple_quote("backend/math_anim.py", "MANIM_SYSTEM_PROMPT") or "(not found)"),
    ]

    return els


def _infer_api_base_url() -> str | None:
    path = os.path.join(os.getcwd(), "API_ENDPOINT.md")
    try:
        text = open(path, "r", encoding="utf-8").read()
    except Exception:
        return None
    m = re.search(r"Base URL\\*\\*:\\s*`([^`]+)`", text)
    if not m:
        return None
    return _ascii_normalize(m.group(1)).strip()


def _read_frontend_deps() -> List[Tuple[str, str]]:
    import json

    path = os.path.join(os.getcwd(), "frontend", "package.json")
    try:
        raw = open(path, "r", encoding="utf-8").read()
        data = json.loads(raw)
    except Exception:
        return []
    deps = []
    for section in ("dependencies", "devDependencies"):
        block = data.get(section) if isinstance(data, dict) else None
        if not isinstance(block, dict):
            continue
        for k, v in block.items():
            deps.append((str(k), str(v)))
    deps.sort(key=lambda kv: kv[0].lower())
    return deps


def _read_backend_requirements() -> List[str]:
    path = os.path.join(os.getcwd(), "backend", "requirements.txt")
    try:
        lines = open(path, "r", encoding="utf-8").read().splitlines()
    except Exception:
        return []
    out = []
    for line in lines:
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        out.append(_ascii_normalize(s))
    return out


def _format_kv_block(items: List[Tuple[str, str]], *, max_items: int = 40) -> str:
    if not items:
        return "(no items)"
    clipped = items[:max_items]
    key_w = min(34, max(len(k) for k, _ in clipped))
    lines = []
    for k, v in clipped:
        k = _ascii_normalize(k)
        v = _ascii_normalize(v)
        lines.append(f"{k.ljust(key_w)}  {v}")
    if len(items) > len(clipped):
        lines.append(f"... ({len(items) - len(clipped)} more)")
    return "\n".join(lines)


def _extract_py_triple_quote(rel_path: str, var_name: str) -> str | None:
    path = os.path.join(os.getcwd(), rel_path)
    try:
        src = open(path, "r", encoding="utf-8").read()
    except Exception:
        return None

    # Best-effort regex: VAR = """...""" or VAR = '''...'''
    # Use non-greedy match; these prompt constants are defined as simple literals.
    patterns = [
        rf'(?s)\b{re.escape(var_name)}\s*=\s*"""(.*?)"""',
        rf"(?s)\b{re.escape(var_name)}\s*=\s*'''(.*?)'''",
    ]
    for pat in patterns:
        m = re.search(pat, src)
        if m:
            return _ascii_normalize(m.group(1)).strip()
    return None


def build_toc(layout: _Layout) -> List[str]:
    # Create a compact TOC from top-level headings (h1) and key h2s.
    # Offset: rendered document includes 2 pages before main content (title + contents).
    page_offset = 2
    toc = []
    for kind, page, text in layout.heading_pages:
        page_num = page + page_offset
        if kind == "h1":
            toc.append(f"{text} ...... {page_num}")
        elif kind == "h2" and (
            text.startswith("2.") or text.startswith("3.") or text.startswith("4.") or text.startswith("5.") or text.startswith("A.") or text.startswith("B.")
        ):
            toc.append(f"  {text} ...... {page_num}")
    return toc


def generate_pdf(output_path: str) -> Tuple[int, int]:
    elements = build_document_elements()
    layout = _simulate(elements)
    toc_lines = build_toc(layout)

    # Render into per-page content streams.
    streams, page_count = _render(elements, toc_lines)

    pdf = _PDF()

    # Fonts (standard 14; no embedding).
    font_helv = pdf.add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    font_helv_b = pdf.add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")
    font_cour = pdf.add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>")

    # Placeholder Pages object id (we'll fill after pages are created).
    pages_obj_id = pdf.add_obj(b"<< /Type /Pages /Kids [] /Count 0 >>")

    page_obj_ids: List[int] = []
    for stream in streams:
        content_obj = pdf.add_obj(
            b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream"
        )
        page_obj = pdf.add_obj(
            (
                f"<< /Type /Page /Parent {pages_obj_id} 0 R "
                f"/MediaBox [0 0 {PAGE_W:.0f} {PAGE_H:.0f}] "
                f"/Resources << /Font << /F1 {font_helv} 0 R /F2 {font_helv_b} 0 R /F3 {font_cour} 0 R >> >> "
                f"/Contents {content_obj} 0 R >>"
            ).encode("utf-8")
        )
        page_obj_ids.append(page_obj)

    kids = " ".join(f"{pid} 0 R" for pid in page_obj_ids)
    pages_obj = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_obj_ids)} >>".encode("utf-8")
    pdf._objects[pages_obj_id - 1] = pages_obj

    title = "First Principle AI (FPAI) - Technical Summary"
    now = _dt.datetime.now(_dt.timezone.utc).strftime("%Y%m%d%H%M%S")
    info_obj_id = pdf.add_obj(
        (
            f"<< /Title ({_pdf_escape(title)}) "
            f"/Producer (scripts/generate_fpai_technical_pdf.py) "
            f"/CreationDate (D:{now}Z) >>"
        ).encode("utf-8")
    )

    catalog_obj = pdf.add_obj(f"<< /Type /Catalog /Pages {pages_obj_id} 0 R >>".encode("utf-8"))
    pdf_bytes = pdf.build(root_obj_id=catalog_obj, info_obj_id=info_obj_id)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "wb") as f:
        f.write(pdf_bytes)

    return len(pdf_bytes), page_count


def main() -> int:
    repo_root = os.path.abspath(os.getcwd())
    out_path = os.path.join(repo_root, "output", "pdf", "fpai_technical_summary.pdf")
    size_bytes, page_count = generate_pdf(out_path)
    print(f"Wrote {out_path} ({size_bytes} bytes, {page_count} pages)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
