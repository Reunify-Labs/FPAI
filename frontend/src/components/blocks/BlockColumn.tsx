"use client"

import React from "react"
import type { Block } from "@/types/block"
import { BlockCard } from "./BlockCard"
import { COLORS, FONTS } from "@/lib/constants"

/* ═══════════════════════════════════════════════════════════
 *  BlockColumn — renders all blocks at a given depth.
 *
 *  Layout mapping (from fp-ai-block-interface.md):
 *    Column 0  →  depth 0 (main block + thread continuations)
 *    Column 1  →  depth 1 (sub blocks)
 *    Column 2  →  depth 2 (sub-sub blocks)
 *    ...
 *
 *  Blocks within a column are stacked vertically in order
 *  of creation, grouped visually by their threadId.
 *
 *  This component is a pass-through: it receives all interaction
 *  callbacks from SessionView and forwards them to each BlockCard.
 * ═══════════════════════════════════════════════════════════ */

interface BlockColumnProps {
  depth: number
  blocks: Block[]
  activeBlockId: string
  allBlocks: Block[]
  onSelectBlock: (id: string) => void
  onCreateSubBlock: (parentId: string, description: string) => void
  onAddToThread: (blockId: string) => void
  onSendMessage: (blockId: string, text: string) => void
}

export const BlockColumn = React.memo(function BlockColumn({
  depth,
  blocks,
  activeBlockId,
  allBlocks,
  onSelectBlock,
  onCreateSubBlock,
  onAddToThread,
  onSendMessage,
}: BlockColumnProps) {
  /* ── Build breadcrumbs for a block by walking up the parent chain ── */
  const getBreadcrumbs = (block: Block): string[] => {
    const crumbs: string[] = []
    let current: Block | undefined = block
    while (current?.parentId) {
      const parent = allBlocks.find((b) => b.id === current!.parentId)
      if (parent) {
        crumbs.unshift(parent.title)
        current = parent
      } else {
        break
      }
    }
    return crumbs
  }

  /* ── Compute thread navigation info for each block ── */
  const getThreadInfo = (block: Block) => {
    const siblings = allBlocks.filter(
      (b) => b.threadId === block.threadId && b.depth === block.depth,
    )
    const idx = siblings.findIndex((b) => b.id === block.id)
    return {
      hasPrev: idx > 0,
      hasNext: idx < siblings.length - 1,
      prevId: idx > 0 ? siblings[idx - 1].id : null,
      nextId: idx < siblings.length - 1 ? siblings[idx + 1].id : null,
    }
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        minWidth: "370px",
        padding: "0 8px",
      }}
    >
      {/* Column header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          padding: "0 4px 8px",
          borderBottom: `1px solid ${COLORS.border}`,
        }}
      >
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: "11px",
            fontWeight: 600,
            color: COLORS.accent,
            background: COLORS.accentDim,
            padding: "2px 8px",
            borderRadius: "4px",
          }}
        >
          Depth {depth}
        </span>
        <span
          style={{
            fontFamily: FONTS.sans,
            fontSize: "12px",
            color: COLORS.textTertiary,
          }}
        >
          {depth === 0
            ? "Main Block & Thread"
            : `Sub Block${blocks.length !== 1 ? "s" : ""}`}
        </span>
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: "10px",
            color: COLORS.textTertiary,
            marginLeft: "auto",
          }}
        >
          {blocks.length} block{blocks.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Block cards */}
      {blocks.map((block) => {
        const threadInfo = getThreadInfo(block)
        return (
          <BlockCard
            key={block.id}
            block={block}
            isActive={block.id === activeBlockId}
            breadcrumbs={getBreadcrumbs(block)}
            threadInfo={threadInfo}
            onSelect={onSelectBlock}
            onCreateSubBlock={onCreateSubBlock}
            onAddToThread={onAddToThread}
            onSendMessage={onSendMessage}
          />
        )
      })}
    </div>
  )
})
