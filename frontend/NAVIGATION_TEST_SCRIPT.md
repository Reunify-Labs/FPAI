# Navigation Test Script

Run the frontend (`npm run dev`) and follow these steps to verify navigation behavior.

---

## 1. Create session → main block → confirm

1. Click **New Block**.
2. Type a topic: `How does retrieval augmented generation work?`
3. Answer background/context when prompted.
4. Wait for main block to generate.
5. Click **Confirm** in the input bar.
6. **Verify**: You enter learning mode; breadcrumb shows `Main: [title]`.

---

## 2. Create two main thread blocks → navigate prev/next main thread

1. From a confirmed main block, click **+ Thread**.
2. Type a follow-up question and submit (or use placeholder).
3. Confirm the new main block.
4. **Verify**: Breadcrumb shows `Main: [title]`; "◀ Main" and "Main ▶" buttons appear (when 2+ main blocks).
5. Click **Main ▶** → navigates to second main block.
6. Click **◀ Main** → navigates back to first main block.
7. **Verify**: Prev/Next (◀ ▶) also work within the main thread.

---

## 3. Highlight → dive deeper → create subblock → use Parent button

1. Open Clawdbot demo or any block with content.
2. Select text (e.g. "four-bar linkage").
3. Click **Dive deeper** near the selection.
4. Enter prompt, click **Create**.
5. **Verify**: Subblock shows; breadcrumb shows `Main › D1: [subblock title]`.
6. Click **← Parent** (left edge) → navigates back to parent main block.
7. **Verify**: Breadcrumb updates to `Main: [title]`.

---

## 4. Create sub-subblock → use breadcrumb to jump to root

1. From a subblock (e.g. Claw Mechanism), select text and **Dive deeper**.
2. Create sub-subblock.
3. **Verify**: Breadcrumb shows `Main › D1: [sub] › D2: [sub-sub]`.
4. Click the first breadcrumb (`Main: How Clawdbot Works...`) → jumps to root main block.
5. **Verify**: View shows main block; breadcrumb shows only root.

---

## 5. Sibling navigation (subblocks with same parent)

1. Navigate to **Claw Mechanism** (subblock of main).
2. **Verify**: Prev/Next (◀ ▶) navigate between Claw Mechanism and Drive System (siblings).
3. Click **▶** → should show Drive System.
4. Click **◀** → should show Claw Mechanism.

---

## 6. Children dropdown (when multiple children)

1. Navigate to main block that has multiple subblocks (e.g. Clawdbot main block).
2. **Verify**: Right edge shows **Children** dropdown (not single Child button).
3. Click **Children** → dropdown lists child blocks.
4. Click a child → navigates to that child.

---

## 7. "From" link (return to source block)

1. Navigate to **Claw Mechanism** subblock.
2. **Verify**: At top, "From: [snippet]" link appears (created from highlight).
3. Click the link → navigates to main block (source).
4. Navigate to **Torque and Gear Ratios** (sub-subblock).
5. **Verify**: "From: [snippet]" link; click → navigates to Claw Mechanism.

---

## 8. Map → click node → breadcrumb + nav

1. Open a block session (e.g. Clawdbot demo).
2. Click **Map** button.
3. Click a deep node (e.g. Torque sub-subblock).
4. **Verify**: Map closes; block view shows that block.
5. **Verify**: Breadcrumb shows full path `Main › D1 › D2`.
6. **Verify**: Parent button works; Children or Child button works.

---

## 9. Thread nav only on main blocks

1. Navigate to a **subblock** (depth ≥ 1).
2. **Verify**: "◀ Main" and "Main ▶" buttons are **hidden**.
3. Navigate to a **main block** with 2+ in thread.
4. **Verify**: "◀ Main" and "Main ▶" appear.

---

## Checklist

- [ ] 1. New session → main block → confirm
- [ ] 2. Two main thread blocks → Prev/Next main thread
- [ ] 3. Highlight → dive deeper → Parent button
- [ ] 4. Sub-subblock → breadcrumb jump to root
- [ ] 5. Sibling Prev/Next for subblocks
- [ ] 6. Children dropdown when multiple
- [ ] 7. "From" link returns to source
- [ ] 8. Map click → correct block + breadcrumb
- [ ] 9. Thread nav only on main blocks
