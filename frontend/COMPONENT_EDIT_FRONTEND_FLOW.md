# Frontend Integration: Component Edit Trigger + Update Flow

This document defines how the frontend should trigger backend component edits, receive async updates, and apply smooth in-place UI replacement.

## 1. Goal

When a user edits part of an existing block (for example: "make this quiz harder" or "convert selected table to pie chart"), the frontend should:

1. Send a `POST /continue` edit request targeting the selected block/fragment.
2. Wait for async job completion (stream events when available, polling fallback otherwise).
3. Replace the existing block in-place (same `block.id`) without appending a new block.
4. Animate the content transition smoothly.

## 2. Backend Contract (Current)

Endpoint:
- `POST /continue`

Required top-level fields:
- `session_id`
- `question` (or omit and rely on `component_edit.instruction` backfill)
- `parent_block_id` or `context_block_id` when `component_edit` is present

Edit payload:

```json
{
  "component_edit": {
    "component_type": "quiz|table|chart|...",
    "instruction": "Make this question harder",
    "operation": "update|replace|extend",
    "source_block_id": "block_123",
    "target_path": "content_nodes[3]",
    "existing_data": {},
    "selection": {
      "mode": "text_range|text_match|path",
      "start": 120,
      "end": 180,
      "selected_text": "Q2: Old question?",
      "occurrence": 0,
      "path": "content_nodes[3]"
    }
  }
}
```

Async result now includes:
- `result.block` (updated block payload)
- `result.update_mode` (`"replace"` or `"append"`)
- `result.target_block_id` (id frontend should upsert)
- `result.strict_selection_applied` (`true` for deterministic selected-fragment patch)
- `result.parent_block_id` (when relevant)

## 3. Existing Frontend Helpers to Reuse

Current files already support async stream/poll orchestration:
- `/Users/user/Documents/FPAI/frontend/src/lib/api.ts`
  - `requestJobResult(...)`
  - `streamJobEvents(...)`
  - `pollJobResult(...)`

Current session reconciliation path:
- `/Users/user/Documents/FPAI/frontend/src/components/blocks/SessionView.tsx`
  - `refreshFromBackend(...)`
  - `mergeMessagesFromPrevious(...)`

## 4. Trigger Flow from UI Action

## 4.1 User action

Examples:
- "I want this quiz to have more questions"
- "Convert selected table to pie chart"
- "Rewrite only this highlighted sentence"

Frontend should capture:
- `sessionId`
- `sourceBlockId` (block being edited)
- user instruction text
- selection target (one of):
  - `text_range`
  - `text_match`
  - `path`

## 4.2 Build request payload

Recommended payload builder:

```ts
const payload = {
  session_id: sessionId,
  question: instruction,
  parent_block_id: sourceBlockId,
  component_edit: {
    component_type: "quiz",
    instruction,
    operation: "replace",
    source_block_id: sourceBlockId,
    selection: {
      mode: "text_match",
      selected_text: selectedText,
      occurrence: 0,
    },
  },
}
```

## 4.3 Send request through async pipeline

Use the same async job path used by chat/continue:
- start request
- stream events if available
- fallback to polling
- consume final `result`

## 5. Fetch + Apply Update

After result is complete:

1. Read `result.update_mode`.
2. If `update_mode === "replace"`:
- Upsert by `result.target_block_id` (fallback `result.block.id`).
- Replace only that block node in local tree.
- Keep ordering/thread placement from existing tree.
3. Then call full `refreshFromBackend(...)` for canonical state.

Low-latency UI recommendation:
- Apply immediate local upsert from `result.block` first.
- Run `refreshFromBackend` right after to reconcile eventual consistency.

## 5.1 Upsert helper shape

```ts
function upsertBlockById(blocks: Block[], updated: Block, targetId: string): Block[] {
  return blocks.map((b) => (b.id === targetId ? { ...b, ...updated } : b))
}
```

If nested structures are represented flat-by-parent in UI state, keep `parentId/depth/threadId` stable unless backend explicitly changed them.

## 6. Smooth Animation Spec (In-place Replace)

Use 3-phase transition for the edited block card/content area.

## 6.1 Phase A: Pending (0ms)

When request starts:
- Set `editState[targetBlockId] = "pending"`
- Add subtle visual treatment to edited region:
  - border tint
  - 0.85 opacity
  - optional shimmer line

## 6.2 Phase B: Swap (on success)

When result arrives:
- Measure old content height.
- Swap content in-memory.
- Animate container height from old to new (`180ms-260ms ease-out`).
- Crossfade old->new (`120ms-180ms`).

Recommended CSS transitions:

```css
transition: height 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out;
```

## 6.3 Phase C: Confirm (after swap)

- Set `editState[targetBlockId] = "success"` for ~1200ms.
- Show non-blocking "Updated" badge pulse.
- Remove temporary style automatically.

## 6.4 Reduced motion

Honor `prefers-reduced-motion`:
- disable height tween
- use instant swap + short color flash only

## 7. Error Handling UX

If request fails:
- Keep old block content unchanged.
- Set `editState[targetBlockId] = "error"`.
- Show inline retry button on that block.
- Preserve selection/instruction in local draft state so retry is one-click.

## 8. Suggested Analytics Events

Emit frontend events:
- `component_edit.started`
- `component_edit.stream_delta` (optional)
- `component_edit.succeeded`
- `component_edit.failed`

Include:
- `session_id`
- `source_block_id`
- `target_block_id`
- `component_type`
- `selection_mode`
- `strict_selection_applied`
- latency ms

## 9. Implementation Notes for Current Codebase

1. API layer currently has `continueBackendSession(...)` for `/continue` calls.
2. Add optional `componentEdit` argument to that function and include `payload.component_edit = ...` when present.
3. In `SessionView`, call edit flow from the component customization action handler.
4. Reuse `refreshFromBackend(...)` after local upsert to maintain canonical session state.

## 10. End-to-End Sequence

```mermaid
sequenceDiagram
  participant U as User
  participant FE as Frontend
  participant BE as Backend

  U->>FE: Edit selected component/fragment
  FE->>BE: POST /continue (component_edit + selection)
  BE-->>FE: 202 (job_id)
  FE->>BE: stream events (or poll /jobs/{id})
  BE-->>FE: job COMPLETED + result.block + update_mode + target_block_id
  FE->>FE: upsert target block in-place
  FE->>FE: animate replace transition
  FE->>BE: fetch latest session snapshot
  BE-->>FE: canonical session tree
  FE->>FE: reconcile + clear pending/edit state
```

## 11. QA Checklist

1. Selected-fragment edit does not append a new block.
2. Non-selected text remains unchanged for strict selection patch mode.
3. `target_block_id` is used for local upsert.
4. UI remains stable if refresh response is briefly stale.
5. Retry works after failure without losing selection.
6. Reduced-motion users do not get heavy transitions.

