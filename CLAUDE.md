# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**First Principle AI (FPAI)** — an ed-tech platform that explains concepts from first principles using a block-based learning interface. Users get structured "mini-textbook" blocks instead of linear chat scrolls, organized into a navigable tree (main thread blocks + subblock depth).

## Repository Structure

- `frontend/` — Next.js 16 (App Router, TypeScript strict, Tailwind CSS v4, static export to S3+CloudFront)
- `backend/` — Python 3.11 AWS Lambda (SAM), OpenAI/Gemini LLM integration, DynamoDB, Manim animations

## Development Commands

### Frontend
```bash
cd frontend
npm install
npm run dev          # Dev server on localhost:3000 (Turbopack)
npm run build        # Static export to /out
npm run lint         # ESLint (Next.js + TypeScript)
```

### Backend
```bash
cd backend
pip install -r requirements.txt
pytest tests/                    # Unit tests (pytest, 25%+ coverage gate)
ruff check .                     # Lint
ruff format .                    # Format
bandit -r . --exclude ./tests    # Security scan
sam build                        # Build Lambda container
sam validate                     # Validate SAM template
```

## Architecture

### Frontend State Management
All app state flows through a single `useReducer` in `ChatContext.tsx`. Actions are a TypeScript discriminated union (defined in `types/chat.ts`). Components access state via the `useChat()` hook — no prop drilling.

### Content Model (Critical — read carefully)

There are two content types and two axes (depth + thread):

**Main Block** (depth 0): A condensed textbook-format lesson with 3 length options (short/medium/long) shown in the input box. Uses various block types (paragraph, quiz, quote, image, code, etc.) chosen dynamically based on user responses, context, and user memory. Has its own rendering format/prompts.

**Response**: Anything that is NOT a main block or sub-block generation. No length selection. Can still include tool calls (images, etc.). Examples: clarification questions, background/context prompts, confirmations, follow-up answers.

**Thread** (vertical, top-to-bottom): Within any depth level, content flows vertically like a chat — a mix of main blocks and responses connected top-to-bottom. At depth 0, the thread contains Main Block 1 → threaded responses (responses & more main blocks) → continues down.

**Sub-block** (depth 1+): Created by highlighting text in a parent block and clicking "Dive deeper." Uses a different rendering format from main blocks (has its own prompts). A sub-block is created using: highlighted context from the parent + summary of the parent block.

**Sub-block thread**: Once you enter a sub-block's session, anything generated below it via the input box becomes threaded responses of that sub-block — connected vertically below it, just like the depth 0 thread.

**Recursion**: Sub-blocks can spawn their own sub-blocks (sub-sub-blocks) via highlight → dive deeper, going to depth 2, 3, etc. Each level works identically: the child uses highlighted context + summary from its parent. Each sub-block at any depth has its own vertical thread of responses below it.

```
Depth 0                    Depth 1                    Depth 2
─────────────────          ─────────────────          ─────────────────
┌───────────────┐ highlight ┌───────────────┐ highlight ┌───────────────┐
│ Main Block 1  │─────────→│ Sub block 1-1 │─────────→│ Sub sub 1-1-1 │
└───────────────┘          └───────────────┘          └───────────────┘
       │                          │                          │
       ▼                          ▼                          ▼
 Threaded responses         Threaded responses         Threaded responses
 (response & block)                │                         │
       │                          ▼                          ▼
       ▼                   ┌───────────────┐                ...
      ...        highlight │ Sub block 1-2 │
              ─────────────└───────────────┘
                                  │
                                  ▼
                            Threaded responses
                                  │
                                  ▼
                                 ...
```

**Key rule**: Sub-blocks branch horizontally (depth); threads flow vertically (within a depth). Map view shows the full tree; the main UI shows single-block focus.

### Block Content Rendering
Blocks render as interleaved content nodes (text, images, math, code, etc.) — NOT as a text blob followed by a media stack. Media appears inline near the text that references it.

### Key Frontend Files
| File | Purpose |
|------|---------|
| `src/context/ChatContext.tsx` | Central reducer + action creators |
| `src/types/chat.ts` | All TypeScript interfaces (Message, Conversation, ChatAction) |
| `src/lib/api.ts` | Backend API client |
| `src/lib/constants.ts` | Design tokens, colors, fonts, dimensions |
| `src/app/app/page.tsx` | Main app shell (/app route) |

### Key Backend Files
| File | Purpose |
|------|---------|
| `lambda_handler.py` | HTTP routing (API Gateway → Lambda) |
| `agent.py` | Agent with OpenAI function-calling tools |
| `llm_client.py` | LLM communication (OpenAI, Gemini) |
| `models.py` | Data models + DynamoDB stores |
| `tutor_prompts.py` | System prompts, user profile validation |
| `template.yaml` | SAM infrastructure (Lambda, API GW, DynamoDB, S3) |

### Backend API
- Base URL in `API_ENDPOINT.md`
- All endpoints require Firebase auth (`Authorization: Bearer <token>`)
- Key routes: `POST /chat` (new session), `POST /continue` (continue/subblock), `GET /session?id=...`

## AI Response Types, Prompts & Block Rendering Pipeline

### Response Types & Their Prompts

There are 4 AI response types, each using distinct prompt templates from `tutor_prompts.py`:

**1. Main Block** (depth 0, `response_kind="answer"`)
- **Prompt**: `SYSTEM_PROMPT_HEAD` + `DIGITAL_TEXTBOOK_STYLE_INSTRUCTIONS` (tutor_prompts.py lines 198-382)
- **Flow**: User query → pre-flight check (`PRE_FLIGHT_PROMPT_TEMPLATE`) → if "READY" → orchestrator splits topic into 3-4 sections → parallel sub-agents generate each section → combined into single block
- **Length control**: `explanation_depth` (Short/Medium/Long) from user profile controls section count and detail
- **Format**: `# Title` → abstract → `## Section A: Title` with `### Subsections` → `## Conclusion`
- **Required elements**: Tables (with chart tags `<<bar>>`, `<<pie>>`, etc.), images (via tool calls), LaTeX math, code blocks, definitions as blockquotes
- **Structured fields**: `learning_objectives`, `key_terms`, `references`, `quiz_questions`, `youtube_urls`

**2. Response / Threaded Response** (any depth, follow-up in thread)
- **Prompt**: `get_threaded_response_system_prompt()` (tutor_prompts.py lines 156-195)
- **Inputs**: `parent_topic` + `parent_content` (FULL parent block content, not condensed) + `explanation_depth`
- **Flow**: User asks follow-up in input box below a block → uses full parent block as context → single LLM call (no orchestrator)
- **Format**: Free-form markdown, no section structure required. Length guided by explanation_depth (Short=1-3 paragraphs, Medium=2-5, Long=multiple paragraphs with examples)
- Can still include tool calls (images, etc.)

**3. Sub-block** (depth 1+, created via highlight → dive deeper)
- **Prompt**: `get_subblock_system_prompt()` (tutor_prompts.py lines 87-153)
- **Inputs**: `parent_topic` + `parent_summary` (condensed via `_summarize_parent_block_context()`) + `highlight_context` (selected text, max 300 chars)
- **Flow**: User highlights text in parent → clicks "Dive deeper" → parent content summarized → sub-block prompt built → single LLM call
- **Format**: Start with `##` heading direct answer, use `##`/`###` headings for structure, end with one concrete next step. No onboarding/calibration. At most 1 clarifying question.
- **Special case**: Table analysis mode — `is_table_analysis=True` passes raw block content instead of summary

**4. Sub-block Threaded Response** (follow-up within a sub-block's thread)
- Uses same `get_threaded_response_system_prompt()` as type 2, but with the sub-block as parent context
- Identical behavior to depth-0 threaded responses

### Pre-flight Context Assessment

Before generating a main block, `assess_context_or_answer_simple()` (agent.py lines 759-920) runs a pre-flight check:
- Detects greetings/gratitude → fast-path response
- Simple/non-educational queries → answer directly (no block)
- Educational topics → checks if context is sufficient:
  - Needs both "familiarity" and "goal/constraint" context slots filled
  - If missing → returns clarification questions (`response_kind="clarification"`)
  - If ready → returns `is_ready=True` → proceeds to orchestrator
  - Short depth skips clarification (always ready)

### User Profile & Personalization

Profile fields (stored per-session, updated via `update_learner_profile` tool call):
- `user_role`: Occupation/industry (controls analogies/examples)
- `knowledge_level`: Beginner | Intermediate | Advanced
- `learning_goal`: Academic | Practical
- `learning_style`: Mixed | Code-heavy | Visual | Textual
- `chosen_vibe`: Personality/tone (Friendly, Sarcastic, Professional, etc.)
- `explanation_depth`: Short | Medium | Long
- `other_context`: Additional constraints

### Backend Agent Tools

Available tools (defined in agent.py `TOOLS` list):
1. `search_brave_images` — Modern/photographic images (query + limit)
2. `search_wiki_images` — Encyclopedic/educational diagrams
3. `generate_math_animation` — Manim-based animations for math/physics/CS
4. `update_learner_profile` — Proactive profile updates from conversation
5. `create_main_block` — Finalizes main block with title, summary, content, structured fields
6. `lookup_platform_help` — Answers platform (FPAI) questions via knowledge base

### Modular Block Rendering (Notion-style)

Each AI response is NOT a monolithic text blob — it is broken into **modular content blocks**, each rendered as its own component with its own styling and interactive functions. If a response contains 2 paragraphs and a table, that's 3 modular blocks. A word + image + paragraph + table = 4 modular blocks.

**Content Node types** (from `block.ts` `ContentNode` union + parsed by `RichText.tsx`):

| Block Type | Component | Interactive Functions |
|-----------|-----------|---------------------|
| Paragraph | `ParagraphBlock` | Text selection → highlight → sub-block |
| Heading | `HeadingBlock` | Scoped IDs for TOC navigation |
| Table | `TableBlock` | "Analyze table" → right-side AI popup explaining the table; chart tag detection → auto-converts to chart |
| Chart | `ChartBlock` | SVG rendering (bar/pie/line/area/scatter) from table data + `<<type>>` tags |
| Code | `CodeBlock` | Language syntax highlighting, line numbers |
| Math | `MathBlock` | LaTeX rendering (KaTeX), display/inline modes |
| Image | `ImageBlock` | Responsive display, caption |
| Video | `VideoBlock` | Async video player (Manim animations) |
| Quote | `QuoteBlock` | Semantic blockquote styling |
| Definition | `DefinitionBlock` | Yellow/highlighted definition format (`> **Definition: Term** — explanation`) |
| BulletList | `BulletListBlock` | Ordered/unordered lists |
| Divider | `DividerBlock` | Horizontal rule |
| LearningObjectives | `LearningObjectivesBlock` | Bullet list of objectives |
| KeyTerms | `KeyTermsBlock` | Term : definition pairs |
| References | `ReferencesBlock` | Numbered external/anchor links |
| Quiz | `QuizBlock` | Interactive Q&A with answer reveal |
| TableOfContents | `TableOfContentsBlock` | Clickable links to section anchors |
| YouTubeEmbed | `YouTubeEmbedBlock` | Iframe video embed |
| Translation | `TranslationBlock` | Side-by-side original + translated |

### Content Rendering Pipeline

```
User Input
    │
    ▼
POST /chat or /continue (lambda_handler.py)
    │
    ├─ Main block? → Pre-flight check → Orchestrator → Parallel sub-agents → create_main_block tool
    ├─ Sub-block?  → Summarize parent + highlight → get_subblock_system_prompt() → LLM
    └─ Response?   → get_threaded_response_system_prompt() → LLM with tools loop
    │
    ▼
Backend returns: Block { content (markdown), metadata { response_kind, content_nodes[], tool_results[] } }
    │
    ▼
Frontend API (api.ts) → Streaming via /jobs/{jobId}/events → ChatContext reducer
    │
    ▼
adaptBlockToContentNodes() — if contentNodes[] exists, use directly; else parse legacy content + media
    │
    ▼
BlockContentRenderer → maps each ContentNode to its component via ContentNodeView dispatcher
    │
    ├─ "markdown" nodes → Markdownish (RichText.tsx) line-by-line parser:
    │     Tables → TableBlock (+ chart tag → ChartBlock)
    │     Code fences → CodeBlock
    │     $$ math $$ → MathBlock
    │     > quotes → QuoteBlock / DefinitionBlock
    │     ![img] → ImageBlock / VideoBlock
    │     ## headings → HeadingBlock
    │     - bullets → BulletListBlock
    │     plain text → ParagraphBlock
    │
    ├─ "media" nodes → MediaPlaceholder
    ├─ "quiz" nodes → QuizBlock
    ├─ "keyTerms" nodes → KeyTermsBlock
    ├─ "references" nodes → ReferencesBlock
    ├─ "learningObjectives" → LearningObjectivesBlock
    └─ "youtubeEmbed" → YouTubeEmbedBlock

For main blocks specifically:
    TextbookRenderer parses content via parseTextbookContent() into:
    { bookTitle, abstract, sections[{ type, label, title, content, subsections[] }] }
    Then renders the textbook layout with floating TOC (SessionFloatingTOC)
```

### Chart Tag System

Tables in prompts can include chart tags: `<<bar>>`, `<<pie>>`, `<<line>>`, `<<scatter>>`, `<<area>>`
- Appended on the line after the markdown table
- Only if data contains quantitative, plottable values (escape hatch: no tag for qualitative tables)
- `RichText.tsx` detects the tag after table parsing → calls `parseChartFromTable()` → renders `ChartBlock` (SVG)
- Chart type rules: Pie = strictly 2 columns; Bar/Line = categories + series; Scatter = numeric X + Y

### Key Rendering Files

| File | Purpose |
|------|---------|
| `src/lib/blockContentAdapter.ts` | Legacy content → modern ContentNode[] conversion |
| `src/components/ui/RichText.tsx` | Markdownish parser — line-by-line markdown → React block components |
| `src/components/blocks/BlockContentRenderer.tsx` | ContentNode dispatcher + highlight system |
| `src/components/blocks/TextbookRenderer.tsx` | Main block section parsing + textbook layout + floating TOC |
| `src/lib/chartFromTable.ts` | Table → chart data parsing (pie/bar/line/area/scatter) |
| `src/components/block-types/*.tsx` | ~21 modular block type components |

## Constraints & Rules

### Deployment
Deployments happen only via GitHub Actions CI/CD — never deploy locally.

### Styling
Do NOT invent a new visual system. Reuse existing components, typography, spacing, colors, and animation patterns. If a new UI element is needed, build it from existing primitives.

### Preserve Existing Chat UI
Do not refactor or restyle the top bar or main input box structure. Add new controls as children inside existing containers.

### Must-Audit-First
Before implementing any change: inspect the current codebase, identify what already exists and matches the spec, and only implement what is missing or broken.

### Performance Patterns
The frontend uses `React.memo` extensively (Icons, MenuItem, MessageBubble, ChatInput), `React.lazy` for modals (GoldenGuideModal, SearchModal), custom memo comparators, and design token caching in constants. Follow these patterns when adding components.

## CI/CD Quality Gates

### Frontend Pipeline
ESLint → npm audit → build verification → S3 deploy + CloudFront invalidation

### Backend Pipeline
Ruff + Bandit → pytest (25%+ coverage) → SAM validate → SAM deploy → health checks

## Environment Variables

### Frontend (.env)
`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_SITE_URL`, Firebase config keys (`NEXT_PUBLIC_FIREBASE_*`)

### Backend (AWS Secrets Manager)
`OPENAI_API_KEY`, `GEMINI_API_KEY`, `BRAVE_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`
