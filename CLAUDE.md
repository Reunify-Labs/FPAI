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

### Block vs Response Distinction (Critical)
- **Block** = structured knowledge artifact (textbook-like lesson). Can be a main block (thread) or subblock (depth).
- **Response** = conversational output (clarification, background/context questions, confirmation prompts). NOT a block.
This separation is fundamental to the data model, UI rendering, and state management.

### Block Tree Structure
- **Main blocks** form a vertical thread (Block 1 → Block 2 → Block 3)
- **Subblocks** branch horizontally from highlighted text (dive deeper)
- Subblocks can recurse (sub-subblocks) but cannot have thread continuations
- Map view shows the full tree; single-block focus for reading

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
