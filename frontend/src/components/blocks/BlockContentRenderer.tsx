"use client"

import React, { useMemo } from "react"
import type { Block, ContentNode } from "@/types/block"
import { adaptBlockToContentNodes } from "@/lib/blockContentAdapter"
import { Markdownish } from "@/components/ui/RichText"
import { MediaPlaceholder } from "./MediaPlaceholder"
import { useThemeColors } from "@/context/ThemeContext"

type Variant = "view" | "card"

type ContentSegment =
  | { type: "text"; content: string }
  | { type: "child"; child: Block; displayText?: string }

function findHighlightIndex(content: string, ctx: string): number {
  const exact = content.indexOf(ctx)
  if (exact >= 0) return exact
  const lower = content.toLowerCase()
  const ctxLower = ctx.toLowerCase()
  return lower.indexOf(ctxLower)
}

/** Find non-overlapping child highlight spans in content, sorted by position. Longer matches win. */
function splitContentByChildLinks(content: string, children: Block[]): ContentSegment[] {
  const withCtx = children.filter((c) => c.highlightContext)
  if (withCtx.length === 0) return [{ type: "text", content }]

  const matches: { start: number; end: number; child: Block }[] = []
  for (const child of withCtx) {
    const ctx = child.highlightContext!
    let idx = findHighlightIndex(content, ctx)
    while (idx >= 0) {
      const end = idx + ctx.length
      matches.push({ start: idx, end, child })
      idx = findHighlightIndex(content.slice(end), ctx)
      if (idx >= 0) idx = end + idx
    }
  }
  if (matches.length === 0) return [{ type: "text", content }]

  matches.sort((a, b) => a.start - b.start)
  const nonOverlap: typeof matches = []
  for (const m of matches) {
    if (nonOverlap.some((n) => m.start < n.end && m.end > n.start)) continue
    nonOverlap.push(m)
  }

  const segments: ContentSegment[] = []
  let pos = 0
  for (const m of nonOverlap) {
    if (m.start > pos) segments.push({ type: "text", content: content.slice(pos, m.start) })
    segments.push({ type: "child", child: m.child, displayText: content.slice(m.start, m.end) })
    pos = m.end
  }
  if (pos < content.length) segments.push({ type: "text", content: content.slice(pos) })
  return segments
}

interface BlockContentRendererProps {
  block: Block
  variant?: Variant
  /** Extra margin between media and text */
  style?: React.CSSProperties
  /** Children of this block (for inline child links) */
  childBlocks?: Block[]
  /** Callback when user clicks a child link */
  onNavigateToChild?: (blockId: string) => void
}

/**
 * Renders block content as interleaved text + media (inline).
 * When children have highlightContext, the matching text is rendered as a clickable, highlighted span.
 */
export function BlockContentRenderer({ block, variant = "view", style, childBlocks = [], onNavigateToChild }: BlockContentRendererProps) {
  const nodes = useMemo(() => adaptBlockToContentNodes(block), [block])

  return (
    <div style={style}>
      {nodes.map((node, i) => (
        <ContentNodeView
          key={i}
          node={node}
          variant={variant}
          childBlocks={childBlocks}
          onNavigateToChild={onNavigateToChild}
        />
      ))}
    </div>
  )
}

function ContentNodeView({
  node,
  variant,
  childBlocks,
  onNavigateToChild,
}: {
  node: ContentNode
  variant: Variant
  childBlocks: Block[]
  onNavigateToChild?: (blockId: string) => void
}) {
  const COLORS = useThemeColors()
  const segments = useMemo(
    () => (node.type === "markdown" ? splitContentByChildLinks(node.content, childBlocks) : []),
    [node.type, "content" in node ? node.content : "", childBlocks],
  )

  if (node.type === "markdown") {
    const hasChildLinks = segments.some((s) => s.type === "child")

    if (!hasChildLinks || !onNavigateToChild) {
      return (
        <div style={{ marginBottom: "16px" }}>
          <Markdownish content={node.content} variant={variant} />
        </div>
      )
    }

    return (
      <div style={{ marginBottom: "16px" }}>
        {segments.map((seg, i) =>
          seg.type === "text" ? (
            seg.content ? (
              <Markdownish key={i} content={seg.content} variant={variant} />
            ) : null
          ) : (
            <ChildLinkSpan
              key={i}
              text={"displayText" in seg && seg.displayText ? seg.displayText : seg.child.highlightContext!}
              onClick={() => onNavigateToChild(seg.child.id)}
              COLORS={COLORS}
            />
          ),
        )}
      </div>
    )
  }
  return (
    <div style={{ marginBottom: "16px" }}>
      <MediaPlaceholder item={node.item} />
    </div>
  )
}

function ChildLinkSpan({ text, onClick, COLORS }: { text: string; onClick: () => void; COLORS: { accent: string; accentDim: string } }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        fontFamily: "inherit",
        fontSize: "inherit",
        fontWeight: 600,
        color: COLORS.accent,
        background: COLORS.accentDim,
        border: "none",
        borderRadius: "4px",
        padding: "2px 6px",
        cursor: "pointer",
        display: "inline",
        margin: 0,
        lineHeight: "inherit",
      }}
      title="Dive deeper →"
    >
      {text}
    </button>
  )
}
