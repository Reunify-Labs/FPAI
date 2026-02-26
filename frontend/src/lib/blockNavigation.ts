/* ═══════════════════════════════════════════════════════════
 *  Block Navigation Helpers
 *
 *  THREAD (depth 0): same threadId — main blocks + responses.
 *  TREE (parent/child): parentId links.
 *  SIBLINGS: depth 0 = same thread; depth > 0 = this block + its children only
 *            (each sub-block has its own session; siblings not linked).
 * ═══════════════════════════════════════════════════════════ */

import type { Block } from "@/types/block"

export function getParent(blocks: Block[], block: Block): Block | null {
  if (!block.parentId) return null
  return blocks.find((b) => b.id === block.parentId) ?? null
}

export function getChildren(blocks: Block[], block: Block): Block[] {
  return blocks
    .filter((b) => b.parentId === block.id)
    .sort((a, b) => {
      /* Order by position in blocks array (implicit creation order) */
      const ia = blocks.findIndex((x) => x.id === a.id)
      const ib = blocks.findIndex((x) => x.id === b.id)
      return ia - ib
    })
}

/** Main blocks in same thread (depth 0, same threadId) */
export function getMainThreadBlocks(blocks: Block[], block: Block): Block[] {
  if (block.depth !== 0) return []
  return blocks
    .filter((b) => b.depth === 0 && b.threadId === block.threadId)
    .sort((a, b) => {
      const ia = blocks.findIndex((x) => x.id === a.id)
      const ib = blocks.findIndex((x) => x.id === b.id)
      return ia - ib
    })
}

/**
 * Blocks to display in the current "thread" view.
 * - Depth 0: full main thread (same threadId) — main blocks + responses in order.
 * - Depth > 0: this sub-block only + its threaded responses (direct children
 *   without highlightContext). Sub-sub-blocks (children with highlightContext)
 *   are separate; scrolling in a sub-block does not show them.
 */
export function getSiblings(blocks: Block[], block: Block): Block[] {
  if (block.depth === 0) {
    return getMainThreadBlocks(blocks, block)
  }
  const children = getChildren(blocks, block).filter((c) => !c.highlightContext)
  return [block, ...children].sort((a, b) => {
    const ia = blocks.findIndex((x) => x.id === a.id)
    const ib = blocks.findIndex((x) => x.id === b.id)
    return ia - ib
  })
}

export function getPrevNextInSiblings(
  siblings: Block[],
  blockId: string,
): { prev: Block | null; next: Block | null } {
  const idx = siblings.findIndex((b) => b.id === blockId)
  if (idx < 0) return { prev: null, next: null }
  return {
    prev: idx > 0 ? siblings[idx - 1] : null,
    next: idx < siblings.length - 1 ? siblings[idx + 1] : null,
  }
}

/** Breadcrumb path from root to block (walk parentId chain) */
export function buildBreadcrumbPath(blocks: Block[], activeBlockId: string): { id: string; title: string; depth: number }[] {
  const block = blocks.find((b) => b.id === activeBlockId)
  if (!block) return []
  const path: { id: string; title: string; depth: number }[] = []
  let current: Block | null = block
  while (current) {
    path.unshift({ id: current.id, title: current.title, depth: current.depth })
    current = current.parentId ? (blocks.find((b) => b.id === current!.parentId) ?? null) : null
  }
  return path
}
