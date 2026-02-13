# FP-AI Frontend — Main Spec (Workflow + UX + Structure)

This document defines the CURRENT source of truth for the FP-AI frontend demo logic and UI behavior.

Scope: frontend-only. All “AI outputs” can be deterministic placeholder text driven by state (hardcoded/templates), but the interaction flow must feel real.

---

## Core Definitions

### Session
A “chat” in the sidebar. One user topic and its entire block tree.

### Response vs Block (IMPORTANT)
- **Response** = conversational system output that is NOT a knowledge block.
  Examples: clarification questions, “what do you mean?”, “pick depth/length”, “confirm/edit this block”.
- **Block** = a structured, textbook-like knowledge artifact (main block or subblock) that the user reads like a lesson.

Rule: clarification, background/context questions, and confirmations are **Responses** (not blocks).

---

## High-Level UX Model

### Single-Block Focus View
The main content area shows **one active item at a time**:
- Either a conversational “Response” thread (pre-block workflow)
- Or an active **Block** (scrollable like a normal chat/article page)

The full structure is visible via:
- A **Map** overlay (graph view)
- Breadcrumbs / navigation controls

### Never Lose Context
- Main blocks are a **thread** (vertical sequence) under one session.
- Subblocks branch from highlighted text in a block (horizontal depth in the concept tree).
- User can always navigate left/right across ancestry:
  - parent ↔ child ↔ deepest descendant
- The Map view is the “truth view” of the entire structure.

---

## Workflow (Authoritative)

### 0) Start New Session (Create Block / New Chat)
User clicks **New Block** (or create chat).

Frontend resets into a “pre-block conversation” state:
- No blocks yet.
- The UI shows the home prompt: “What do you want to explore?” with a chat input.

### 1) User enters initial query (User message)
User types anything:
- If the input is too vague (“SS”, “help”, “idk”), the system should:
  - Ask for clarification (Response)
  - Stay in pre-block conversation mode
- Otherwise:
  - Immediately proceed to background/context questions (Response)

### 2) Clarification (Optional) — Response only
If needed, AI asks 1–2 short clarification questions:
- “What exactly do you want to learn?”
- “Is this about the physical robot or programming?”
User replies.

After clarification, proceed to mandatory background/context.

### 3) Mandatory Background / Context / Objective / Constraints — Response only
Before creating ANY first block in a session, the AI MUST ask:
- Background level in this topic
- Context (why learning / what for)
- Objective (midterm study / project-building / curiosity)
- Constraints: desired depth + length preset (short/med/long) + any special requests

User replies.

### 4) Generate First Main Block (Block created in TEMP state)
After user answers background/context:
- Create the first **Main Block** as a “temp/draft block”
- Render it like a textbook-shortened lesson (not a boxed card)
- This block is the session’s first knowledge artifact

### 5) Confirmation Gate (asked ONCE) — Response
Immediately after the first main block is shown:
- AI asks ONE time: “Confirm or request edits?”
- User must either:
  - Confirm ✅
  - Or request edits ✍️ (text instructions)

User cannot proceed until they do one of those.

#### If user requests edits:
- The edit instruction appears in the transcript between:
  - background/context response
  - and the final edited main block
- The block is regenerated/updated (still deterministic templates allowed)
- Then block becomes confirmed.

#### If user confirms:
- Block becomes confirmed.

### 6) Reading & Learning — User paths
After confirmation, user reads the main block.

User can:
1) **Stop and leave** (no new blocks)
2) **Continue learning by creating a new Main Block (thread)**
3) **Highlight a part and dive deeper (subblock)**

---

## Main Blocks (Thread) — Vertical continuation

### Add Main Block (Thread)
Main blocks form a vertical sequence (a thread) within the session:
- Main Block 1 (confirmed)
- Main Block 2 (confirmed)
- Main Block 3...

Creating Main Block 2 assumes the user has learned Main Block 1 and its subblocks.

When user clicks “Add Block” or “Continue”:
- Ask optional clarification if needed (Response)
- Ask confirmation once for the new main block (Response)
- DO NOT ask background/context again (only required for first block in the session)

Rule: Only MAIN blocks can have thread continuation.

---

## Subblocks (Dive Deeper) — Horizontal depth

### Create Subblock (from highlight)
User highlights text inside a block and clicks “Dive deeper”.

Creation behavior:
- The highlight context and user’s follow-up input are shown at the TOP of the new subblock.
- Subblock content should be lower-level / more focused than parent (generally shorter, but may expand if requested).

Subblock rules:
- Subblocks do NOT create “thread blocks” (no vertical continuation inside subblocks).
- Subblocks can create deeper subblocks (sub-subblocks) recursively via highlight → dive deeper.

No confirmation gate for subblocks (by default):
- Subblocks may ask clarification if needed (Response)
- But do NOT run the “confirm/edit” gate unless explicitly configured for demo.

Navigation:
- Moving to a subblock shifts active view “to the right” conceptually.
- User can move parent↔child using breadcrumb or left/right navigation.
- The highlighted snippet should be visible/referenced so users know what triggered this subblock.

---

## Rendering Requirements (Block Content)

Blocks should render as “short textbook / GPT-style response”:
- headings/subheadings
- paragraphs
- bullets/steps
- quotes/callouts
- code blocks
- tables
- LaTeX math
- inline references + references section at bottom
- links embedded in text (different from references)
- media blocks:
  - images
  - YouTube embeds
  - diagrams
  - animations (math only)
  - audio players
  - 3D model viewer placeholders

Input affordances:
- Length preset: short / medium / long
- Model selector:
  - Polaris Union (default)
  - GPT-5.2 (web search)
  - Grok 4.1 Fast
- Special command:
  - user can type `@animation` to request a math animation

Thinking process UI:
- Under each user input and before AI output:
  - show a small animated “Thinking…” indicator
  - then a dropdown “Reasoning / Plan” (human readable outline; not raw hidden chain-of-thought)

---

## Map View (Per Session)
Each session has a “Map” view:
- shows all main blocks and subblocks across depths
- draws connections:
  - main block thread connections (vertical)
  - parent → child subblock connections (horizontal/depth)
- click node to jump to that block

---

## Session Utilities
Frontend should support:
- Rename chat
- Delete chat
- Share session link (frontend demo: can generate a shareable URL or copyable JSON blob)
- Download PDF (main blocks only)
- Sidebar shows recents (sessions)

For demo mode:
- Clicking “New Block” should restart from the beginning of the workflow.

## Block Content Rendering: Rich, Inline, Adaptive (Critical)

Blocks must NOT render as “text first, then a separate stacked media section at the bottom” by default.
Instead, blocks should support **inline, interleaved content** where media appears near the text that references it.

### Supported Content Types (must be formatted)
A block may contain any mix of:
- Text: bold / italic / light / regular, headings/subheadings, paragraphs
- LaTeX math (inline + block)
- Bullets / numbered steps
- Images (inline figure with caption)
- YouTube embeds (inline where relevant)
- Tables
- Code blocks (syntax highlighted)
- Quotes / callouts
- Definitions of key terms (only when critical)
- Translation blocks (when user requests)
- References:
  - Inline citation markers near the claim (OpenAI-style)
  - A References section at the bottom listing sources used
- Links embedded in text (distinct from references)
- Interactive diagrams (placeholder now)
- Math animation engine (only for math; triggered by `@animation`)
- Audio player (placeholder now)
- 3D model viewer (placeholder now)

### Composition Rules (readability + “short textbook”)
- Blocks should feel like a **shortened textbook chapter**:
  - Clear title + short intro
  - Sections that flow logically
  - Minimal clutter, easy to scan
- BUT blocks should not be locked into one rigid template.
  - Different questions should produce different mixes of sections and media.
  - Media should be included only when it actually helps.

### Layout Rules (inline media)
- If an image/video/diagram is used to explain a concept, it should appear:
  - immediately after the paragraph/step that mentions it, OR
  - inside the relevant section, not separated far away.
- References should:
  - appear inline when used (small marker/footnote style),
  - and also collected at the bottom.

Implementation note (frontend-only demo):
- Even with deterministic placeholder content, represent block content as a **sequence of typed “content nodes”** (not one giant markdown string + separate media array).
- Rendering should iterate through nodes and display them inline in order.
