/* ═══════════════════════════════════════════════════════════
 *  Block Navigation Helpers
 *
 *  THREAD (main blocks only): depth 0, same threadId.
 *  TREE (parent/child): parentId links.
 *  SIBLINGS: same parentId + same depth (for subblocks).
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

/** Siblings: same parentId + same depth. For main blocks, same threadId + depth 0. */
export function getSiblings(blocks: Block[], block: Block): Block[] {
  if (block.depth === 0) {
    return getMainThreadBlocks(blocks, block)
  }
  return blocks
    .filter((b) => b.parentId === block.parentId && b.depth === block.depth)
    .sort((a, b) => {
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
