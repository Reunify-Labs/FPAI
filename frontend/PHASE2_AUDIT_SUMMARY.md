# Phase 2 — Audit Summary & Changes

## What Existed (Before)

| Item | Status | Notes |
|------|--------|-------|
| **Block content** | Text blob + media stack | Content rendered via `Markdownish`, then media in a separate `block.media` div at bottom |
| **Highlight → Create** | Yes | Selection popup with "+ Create Sub Block", positioned at mouse (`e.clientX/Y`) |
| **Thinking dropdown** | Blocks only | `ThinkingDropdown` in SessionView for blocks; GuidedSessionView responses had none |
| **Add Block to Thread** | Unrestricted | + Thread shown for all blocks (main and sub) |
| **Navigation** | Partial | EdgeNavBtn (Parent ←, Child →); no breadcrumb, no sibling/main-thread controls |
| **Block composition** | Single template | `buildMainBlockContent` produced one fixed structure |

## What Was Changed

### 1. Block Content: Interleaved Renderer
- **Added** `ContentNode` type and `contentNodes` field to `Block`
- **Added** `blockContentAdapter.ts` — converts legacy `content` + `media` to interleaved nodes (sections split by `##`/`###`, media placed after each)
- **Added** `BlockContentRenderer.tsx` — renders nodes inline (text + media interleaved)
- **Updated** SessionView, BlockCard, GuidedSessionView to use `BlockContentRenderer` instead of Markdownish + media stack

### 2. Block Composition Templates
- **Added** short/medium/long templates in `buildMainBlockContent` — driven by `constraints` (short/medium/long)
- **Short**: concise overview + core idea
- **Medium**: full context + key concepts (original structure)
- **Long**: structured Sections 1–4

### 3. Highlight → Dive Deeper
- **Renamed** button from "+ Create Sub Block" to "Dive deeper"
- **Repositioned** popup near selection using `getSelection().getRangeAt(0).getBoundingClientRect()`
- Subblock already shows quoted snippet via `highlightContext` at top

### 4. Navigation
- **Added** breadcrumb bar below TopBar: `Main › D1: Title › D2: Title`
- **Added** Prev/Next (◀ ▶) for thread siblings
- **Added** "◀ Main" / "Main ▶" for main-block thread navigation (when depth = 0)

### 5. Thinking UI
- **Extended** `TimelineItem` response type with optional `thinking`
- **Added** `thinking` to all `addResponse` calls in GuidedSessionView
- **Added** `ThinkingDropdown` for responses and blocks in GuidedSessionView
- **Exported** `ThinkingDropdown` from SessionView for reuse

### 6. Restrict + Thread to Main Blocks
- **Updated** SessionView: `handleAddToThread` returns early if `activeBlock.depth !== 0`
- **Updated** SessionView: + Thread button only rendered when `activeBlock.depth === 0`
- **Updated** BlockCard: + Thread button only when `block.depth === 0`

## Files Modified/Created

| File | Action |
|------|--------|
| `src/types/block.ts` | Added `ContentNode`, `contentNodes` |
| `src/lib/blockContentAdapter.ts` | **Created** |
| `src/components/blocks/BlockContentRenderer.tsx` | **Created** |
| `src/components/blocks/SessionView.tsx` | Interleaved renderer, breadcrumb, nav, Dive deeper, + Thread restrict, export ThinkingDropdown |
| `src/components/blocks/GuidedSessionView.tsx` | Interleaved renderer, templates, thinking for responses/blocks |
| `src/components/blocks/BlockCard.tsx` | Interleaved renderer, + Thread restrict |
| `DEMO_TEST_SCRIPT.md` | **Created** |
| `PHASE2_AUDIT_SUMMARY.md` | **Created** (this file) |

## Preserved (Per Requirements)

- **Chat/header/input styling** — No changes to TopBar or BlockChatInputBar layout/styling
- **Existing components** — Reused `Markdownish`, `MediaPlaceholder`, `ThinkingDropdown`, button styles
- **Legacy blocks** — Adapter ensures `content` + `media` blocks still work; `contentNodes` optional
