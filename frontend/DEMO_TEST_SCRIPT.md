# Phase 2 Demo Test Script

Run the frontend (`npm run dev`) and follow these steps to verify Phase 2 deliverables.

---

## 1. New Block → Topic → Background/Context → Main Block → Confirm

1. Click **New Block** (or navigate to the app home).
2. Type a topic: e.g. `How does retrieval augmented generation work?`
3. If prompted for clarification, answer with more detail.
4. When asked for background/context, enter:
   - Background: `Some experience with ML`
   - Why learning: `Building a search product`
   - Objective: `Understand RAG architecture`
   - Constraints: `medium length` (or `short` / `long` to test templates)
5. Wait for the main block to generate.
6. Click **Confirm** in the input bar (or type edits and Send to request changes).
7. **Verify**: Block becomes confirmed; you enter learning mode.

---

## 2. Highlight → Dive Deeper → Subblock with Quoted Snippet

1. From the Clawdbot demo or any block session, select text inside a block (e.g. "four-bar linkage").
2. **Verify**: A **Dive deeper** button appears near the selection (not at mouse position).
3. Click **Dive deeper**.
4. In the sub-block form, enter a prompt (e.g. "Explain the geometry").
5. Click **Create**.
6. **Verify**: New subblock appears; at the top it shows:
   - Original question (if any)
   - **Highlighted**: "…" with the selected snippet
   - Then the subblock content.

---

## 3. Interleaved Content (Text + Media Inline)

1. Open the Clawdbot demo session (or any session with media).
2. **Verify**: Media (images, diagrams, video placeholders) appear **between** text sections, not stacked at the bottom.
3. Content flows: paragraph → media → paragraph → media, etc.

---

## 4. Thinking + Plan/Dropdowns

1. **Guided flow (New Block)**:
   - After each response (clarification, background, confirm), **Verify**: A **"Show thinking"** dropdown appears above the response text.
   - Click to expand and see the plan/reasoning.
2. **Block session**:
   - Open a block that has `thinking` (e.g. Clawdbot demo blocks).
   - **Verify**: **"Show thinking"** dropdown appears with model name.
   - Expand to see the human-readable outline.

---

## 5. Thread Add Only for Main Blocks

1. Navigate to a **main block** (depth 0).
2. **Verify**: **+ Thread** button is visible in the action bar.
3. Click **+ Thread** → a new main block is created in the thread.
4. Navigate to a **subblock** (depth ≥ 1).
5. **Verify**: **+ Thread** button is **hidden** (does not appear).

---

## 6. Navigation (Breadcrumbs + Controls)

1. Navigate into a subblock (e.g. Claw Mechanism).
2. **Verify**: Breadcrumb bar shows path: `Main › D1: Claw Mechanism` (or similar).
3. **Verify**: Prev/Next (◀ ▶) buttons navigate within the thread.
4. On a main block with multiple thread blocks, **Verify**: "◀ Main" / "Main ▶" appear for main-thread navigation.

---

## Checklist Summary

- [ ] 1. New Block flow: topic → background → main block → confirm
- [ ] 2. Highlight → Dive deeper: button near selection, subblock shows quoted snippet
- [ ] 3. Interleaved content: media inline with text
- [ ] 4. Thinking dropdowns: on responses and blocks
- [ ] 5. + Thread only on main blocks
- [ ] 6. Breadcrumbs and nav controls
