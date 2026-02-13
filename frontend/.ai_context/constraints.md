# FP-AI Frontend — Constraints & Implementation Rules

This file defines how changes should be made.

---

## Scope & Non-Goals
- Frontend only.
- No backend logic changes.
- No real LLM calls required (use deterministic templates).
- Web search / file reading / YouTube captions are “FYI”; do not implement backend features now. UI can show toggles as placeholders.

---

## Must-Audit-First Rule
Before implementing any change:
1) Inspect the current codebase.
2) Identify what already exists and matches the spec.
3) Only implement what is missing, incorrect, or broken.
4) Avoid duplicating components / styles.

---

## Styling Rules (Critical)
- Do NOT invent a new visual system.
- Reuse existing components, typography, spacing, colors, animation patterns already in the project.
- If a new UI element is needed:
  - implement it using existing primitives (buttons, panels, modals).
  - match current motion/hover/active states.

If you need a component library:
- Prefer incremental adoption that does not change global styling.
- Evaluate and only add if it blends with existing UI.

Recommended library candidates (only if needed):
- Radix UI primitives (modals, popovers) + existing styles
- shadcn/ui-style components if the project already uses them
- Framer Motion for subtle animated transitions (only if already used)
- react-markdown + remark-gfm + rehype-katex for rich block content
- html2canvas + jsPDF OR react-to-print for PDF export (main blocks only)

---

## Architecture Rules
- Keep state predictable and explicit:
  - session list
  - active session id
  - per-session timeline of “Response” items and “Block” items
  - block tree (main thread + subblocks)
- Maintain a clean separation:
  - Conversation “Responses” (clarification, background/context, confirmation)
  - Knowledge “Blocks” (main/sub content)

Use a state machine approach for the pre-block workflow:
- idle → optional clarification → mandatory background/context → generate block → confirm/edit → learning

---

## Interaction Rules
- First block creation in a session MUST include:
  - mandatory background/context step
  - confirmation/edit gate (asked once)
- Later main thread blocks:
  - optional clarification
  - confirmation/edit gate (asked once)
  - no background/context step
- Subblocks:
  - created from highlight “Dive deeper”
  - no thread blocks allowed under subblocks

---

## Map Rules
- Map must show:
  - thread edges between main blocks
  - parent-child edges for subblocks
- Map must not require the user to click left/right repeatedly:
  - click node to navigate

Line drawing:
- Use a safe approach consistent with existing code.
- Prefer SVG overlay + DOM measurements if already implemented.

---

## Deliverables Rules
For each phase:
- Provide concise diffs or clearly scoped file changes.
- Keep refactors minimal.
- Don’t break existing working flows.
- Include small test/demo notes (what to click to verify).

---

## Demo Mode Requirements
- “New Block” should start the scripted workflow from scratch reliably.
- Keep placeholder content templated to reflect user’s typed input.
- The goal is filmable, interactive, deterministic behavior.

---

## Preserve Existing Chat UI (Hard Rule)

Do NOT refactor or restyle:
- The top/upper bar of the chat session view
- The main input box UI (container, spacing, icons, keyboard behavior)

Allowed changes:
- Add new buttons/toggles inside existing containers (Share, Map, Model, Length)
- Add new small UI elements that reuse existing classes/components
- Minor spacing adjustments only if required, and keep visual parity

Implementation rule:
- Prefer inserting new controls as children into the existing components.
- Avoid rewriting layout wrappers, global styles, or replacing component structure.

## Block Rendering Constraint (Inline Media)

Avoid rendering blocks as:
- one long text blob + separate media stack at the bottom.

Prefer:
- a single unified renderer that interleaves media elements inline with text sections.

If the current code already uses markdown + media array:
- Do not delete it abruptly.
- Instead, introduce a new “content nodes” format and migrate gradually,
  or add an adapter that can interleave media placeholders at specific anchors.
