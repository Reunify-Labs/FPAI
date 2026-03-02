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
