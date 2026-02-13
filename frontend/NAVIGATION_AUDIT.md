# Navigation Audit Summary

## What Existed (Before)

| Item | Status | Notes |
|------|--------|-------|
| **Breadcrumb** | Yes | Path from root to current; clickable |
| **Parent button** | Yes | EdgeNavBtn ← Parent; navigates to parentId |
| **Child button** | Yes | EdgeNavBtn → Child; navigates to first child only |
| **Thread blocks** | Confused | `threadBlocks` used threadId + depth for ALL blocks. Subblocks each have unique threadId, so subblock "siblings" (same parent) were not grouped |
| **Main thread nav** | Yes | ◀ Main / Main ▶ for depth 0 |
| **Prev/Next** | Wrong for subblocks | For subblocks, Prev/Next used threadId—so only 1 block per "thread" for subblocks. Siblings (sub-claw, sub-drive) were not navigable |
| **Children list** | No | Only "first child" button; no dropdown for multiple |
| **Source block** | No | No sourceBlockId or "From" link for highlight-created subblocks |
| **Map click** | Yes | `onSelectBlock` calls `navigate(id)` |

## What Was Wrong

1. **Subblock siblings**: sub-claw and sub-drive share parentId "main-block" but have different threadIds. The old `threadBlocks` filter (threadId + depth) returned only one block per subblock. Prev/Next were useless for subblocks.

2. **Model confusion**: For main blocks, "siblings" = same thread (threadId). For subblocks, "siblings" = same parent (parentId). The code used threadId for both.

3. **Children**: Single Child button went to first child only. No way to pick when multiple children.

4. **Return to source**: No way to jump back to the block where a highlight originated.

## What Was Fixed

### 1. Unified sibling model (`getSiblings`)
- **Main blocks (depth 0)**: same threadId
- **Subblocks (depth > 0)**: same parentId + same depth
- `siblingBlocks` replaces `threadBlocks` for display and Prev/Next

### 2. Navigation lib (`src/lib/blockNavigation.ts`)
- `getParent`, `getChildren`, `getMainThreadBlocks`, `getSiblings`
- `getPrevNextInSiblings`, `buildBreadcrumbPath`

### 3. Children dropdown
- When `children.length > 1`: show Children dropdown (list of child titles)
- When `children.length === 1`: keep single Child button

### 4. sourceBlockId + "From" link
- Added `sourceBlockId` to Block type
- Set when creating subblock from highlight
- "From: [snippet]" clickable link at top of subblock → navigates to source

### 5. Demo data
- clawdbot-session: added `sourceBlockId` to sub-claw and sub-torque

## Files Changed

| File | Change |
|------|--------|
| `src/types/block.ts` | Added `sourceBlockId` |
| `src/lib/blockNavigation.ts` | **Created** — helpers |
| `src/components/blocks/SessionView.tsx` | Use getSiblings, siblingBlocks, ChildrenDropdown, From link |
| `src/data/clawdbot-session.ts` | Added sourceBlockId to subblocks |
| `NAVIGATION_AUDIT.md` | **Created** |
| `NAVIGATION_TEST_SCRIPT.md` | **Created** |

## Preserved

- TopBar and input box styling unchanged
- Map click behavior unchanged
- EdgeNavBtn styling unchanged
