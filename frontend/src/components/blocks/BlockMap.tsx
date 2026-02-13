"use client"

import React, { useState, useMemo, useRef, useEffect, useCallback } from "react"
import type { Session, Block } from "@/types/block"
import { FONTS, EASE_OUT } from "@/lib/constants"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"

/* ═══════════════════════════════════════════════════════════
 *  BlockMap — overlay showing all blocks in the session.
 *
 *  Layout:
 *  - Blocks are grouped by `depth` into columns (depth 0 left, deeper right).
 *  - Within each column, blocks are stacked vertically by thread order.
 *  - SVG lines are drawn to show:
 *    1) Parent → child relationships (horizontal, cross-column).
 *    2) Thread relationships (vertical, same column, between
 *       consecutive blocks sharing the same threadId).
 *
 *  Node positions are computed from the CSS grid layout via
 *  `getBoundingClientRect` after initial render, then SVG `<line>`
 *  elements are absolutely positioned over the grid.
 *
 *  Clicking a node:
 *  - Sets `activeBlockId` to that block.
 *  - The parent (SessionView) closes the map.
 * ═══════════════════════════════════════════════════════════ */

/* ── Types for computed line coordinates ── */
interface LineCoord {
  x1: number; y1: number; x2: number; y2: number
  type: "parent-child" | "thread"
}

interface BlockMapProps {
  session: Session
  onSelectBlock: (id: string) => void
  onClose: () => void
}

export function BlockMap({ session, onSelectBlock, onClose }: BlockMapProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const containerRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [lines, setLines] = useState<LineCoord[]>([])
  const [hoveredNode, setHoveredNode] = useState<string | null>(null)
  const [blockPositions, setBlockPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null)
  const didDragRef = useRef(false)

  /* ════════════════════════════════════════════
   *  Group blocks by depth (columns) — preserving array order.
   *  Within each depth group, blocks keep their session order,
   *  which implicitly groups thread siblings together.
   * ════════════════════════════════════════════ */
  const columnsByDepth = useMemo(() => {
    const map = new Map<number, Block[]>()
    for (const block of session.blocks) {
      const arr = map.get(block.depth) ?? []
      arr.push(block)
      map.set(block.depth, arr)
    }
    return Array.from(map.entries()).sort(([a], [b]) => a - b)
  }, [session.blocks])

  /* ════════════════════════════════════════════
   *  Compute SVG line coordinates after nodes have rendered.
   *
   *  Two types of relationships:
   *
   *  1. Parent → child  (cross-column horizontal line)
   *     For every block whose `parentId` is non-null, draw
   *     a line from the RIGHT edge center of the parent node
   *     to the LEFT edge center of the child node.
   *
   *  2. Thread  (same-column vertical line)
   *     For consecutive blocks in the same threadId + depth,
   *     draw a line from the BOTTOM center of the earlier block
   *     to the TOP center of the next block.
   * ════════════════════════════════════════════ */
  const computeLines = useCallback(() => {
    const container = containerRef.current
    if (!container) return

    const cRect = container.getBoundingClientRect()
    const result: LineCoord[] = []

    /* Helper: get node rect relative to the container */
    const getNodeRect = (id: string) => {
      const el = nodeRefs.current.get(id)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return {
        left: r.left - cRect.left + container.scrollLeft,
        top: r.top - cRect.top + container.scrollTop,
        right: r.right - cRect.left + container.scrollLeft,
        bottom: r.bottom - cRect.top + container.scrollTop,
        cx: (r.left + r.right) / 2 - cRect.left + container.scrollLeft,
        cy: (r.top + r.bottom) / 2 - cRect.top + container.scrollTop,
        w: r.width, h: r.height,
      }
    }

    /* 1. Parent → child lines */
    for (const block of session.blocks) {
      if (!block.parentId) continue
      const parentRect = getNodeRect(block.parentId)
      const childRect = getNodeRect(block.id)
      if (!parentRect || !childRect) continue
      result.push({
        x1: parentRect.right,
        y1: parentRect.cy,
        x2: childRect.left,
        y2: childRect.cy,
        type: "parent-child",
      })
    }

    /* 2. Thread lines (MAIN blocks only — vertical continuation) */
    const mainBlocksColumn = columnsByDepth.find(([d]) => d === 0)?.[1]
    if (mainBlocksColumn && mainBlocksColumn.length > 1) {
      const threadGroups = new Map<string, Block[]>()
      for (const b of mainBlocksColumn) {
        const arr = threadGroups.get(b.threadId) ?? []
        arr.push(b)
        threadGroups.set(b.threadId, arr)
      }
      for (const [, threadBlocks] of threadGroups) {
        for (let i = 0; i < threadBlocks.length - 1; i++) {
          const topRect = getNodeRect(threadBlocks[i].id)
          const botRect = getNodeRect(threadBlocks[i + 1].id)
          if (!topRect || !botRect) continue
          result.push({
            x1: topRect.cx,
            y1: topRect.bottom,
            x2: botRect.cx,
            y2: botRect.top,
            type: "thread",
          })
        }
      }
    }

    setLines(result)
  }, [session.blocks, columnsByDepth])

  /* Recompute lines after render, on scroll, and when block positions change (during drag) */
  useEffect(() => {
    const frame = requestAnimationFrame(computeLines)
    return () => cancelAnimationFrame(frame)
  }, [computeLines, blockPositions])

  /* Compute initial grid positions (or capture from DOM on first render) */
  const hasAllPositions = session.blocks.every((b) => blockPositions[b.id])
  useEffect(() => {
    if (hasAllPositions) return
    const container = containerRef.current
    if (!container) return
    const cRect = container.getBoundingClientRect()
    const next: Record<string, { x: number; y: number }> = {}
    for (const [id, el] of nodeRefs.current) {
      const r = el.getBoundingClientRect()
      next[id] = {
        x: r.left - cRect.left + container.scrollLeft,
        y: r.top - cRect.top + container.scrollTop,
      }
    }
    if (Object.keys(next).length > 0) {
      setBlockPositions((prev) => {
        const merged = { ...prev }
        for (const id of Object.keys(next)) merged[id] = next[id]
        return merged
      })
    }
  }, [session.blocks, columnsByDepth, hasAllPositions])


  /* Drag handlers */
  const handleDragStart = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.preventDefault()
      didDragRef.current = false
      const pos = blockPositions[id]
      const container = containerRef.current
      if (!pos || !container) return
      const cRect = container.getBoundingClientRect()
      const cx = e.clientX - cRect.left + container.scrollLeft
      const cy = e.clientY - cRect.top + container.scrollTop
      setDragging({ id, offsetX: cx - pos.x, offsetY: cy - pos.y })
    },
    [blockPositions],
  )
  useEffect(() => {
    if (!dragging) return
    const id = dragging.id
    const offsetX = dragging.offsetX
    const offsetY = dragging.offsetY
    const onMove = (e: MouseEvent) => {
      didDragRef.current = true
      const container = containerRef.current
      if (!container) return
      const cRect = container.getBoundingClientRect()
      const x = e.clientX - cRect.left + container.scrollLeft - offsetX
      const y = e.clientY - cRect.top + container.scrollTop - offsetY
      setBlockPositions((prev) => ({ ...prev, [id]: { x, y } }))
    }
    const onUp = () => {
      setDragging(null)
    }
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
    return () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
    }
  }, [dragging])

  /* Close on Escape */
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    document.addEventListener("keydown", handleKey)
    return () => document.removeEventListener("keydown", handleKey)
  }, [onClose])

  /* Register/unregister a node ref */
  const setNodeRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) nodeRefs.current.set(id, el)
    else nodeRefs.current.delete(id)
  }, [])

  /* ════════════ Render ════════════ */
  const mapBg = isDark ? "rgba(0,0,0,0.88)" : "rgba(255,255,255,0.95)"
  const lineStroke = isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.2)"
  const blockBg = isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.04)"
  const blockBgHover = isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.08)"
  const blockBgActive = isDark ? "rgba(196,117,0,0.08)" : "rgba(196,117,0,0.12)"

  return (
    <div
      style={{
        position: "absolute", inset: 0, zIndex: 50,
        background: mapBg,
        backdropFilter: "blur(8px)",
        display: "flex", flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* ── Header ── */}
      <div style={{ display: "flex", alignItems: "center", padding: "16px 24px", borderBottom: `1px solid ${COLORS.border}`, flexShrink: 0 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={COLORS.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: "8px" }}>
          <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
        </svg>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: "15px", fontWeight: 600, color: COLORS.textPrimary, margin: 0, flex: 1 }}>
          Block Map — {session.question}
        </h2>
        <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, marginRight: "16px" }}>
          {session.blocks.length} blocks · click a node to navigate
        </span>
        <button
          onClick={onClose}
          style={{
            fontFamily: FONTS.sans, fontSize: "12px", fontWeight: 500,
            color: COLORS.textSecondary, background: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)",
            border: `1px solid ${COLORS.border}`, borderRadius: "6px",
            padding: "5px 12px", cursor: "pointer",
            transition: `all 0.15s ${EASE_OUT}`, outline: "none",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)"; e.currentTarget.style.color = COLORS.textPrimary }}
          onMouseLeave={(e) => { e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)"; e.currentTarget.style.color = COLORS.textSecondary }}
        >
          Close Map
        </button>
      </div>

      {/* ── Legend ── */}
      <div style={{ display: "flex", gap: "16px", padding: "10px 24px", borderBottom: `1px solid ${COLORS.border}`, flexShrink: 0 }}>
        <LegendItem color="rgba(196,117,0,0.5)" label="Parent → Child" dashed={false} />
        <LegendItem color={isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.25)"} label="Thread (vertical)" dashed={true} />
      </div>

      {/* ── Scrollable graph container ── */}
      <div
        ref={containerRef}
        onScroll={computeLines}
        style={{ flex: 1, overflow: "auto", position: "relative", padding: "32px" }}
      >
        {/* SVG overlay for connection lines — drawn behind nodes (pointer-events: none) */}
        <svg
          style={{
            position: "absolute", top: 0, left: 0,
            width: "100%", height: "100%",
            pointerEvents: "none", overflow: "visible",
          }}
        >
          {lines.map((l, i) => (
            <line
              key={i}
              x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2}
              stroke={l.type === "parent-child" ? "rgba(196,117,0,0.4)" : lineStroke}
              strokeWidth={l.type === "parent-child" ? 2 : 1.5}
              strokeDasharray={l.type === "thread" ? "5,4" : undefined}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {/* Node grid or draggable layout */}
        {hasAllPositions ? (
          <div style={{ position: "relative", minHeight: 400, width: "100%", zIndex: 1 }}>
            {session.blocks.map((block) => {
              const isActive = block.id === session.activeBlockId
              const isHovered = block.id === hoveredNode
              const pos = blockPositions[block.id]
              if (!pos) return null
              return (
                <div
                  key={block.id}
                  ref={(el) => setNodeRef(block.id, el)}
                  onClick={(e) => {
                    if (didDragRef.current) {
                      didDragRef.current = false
                      return
                    }
                    onSelectBlock(block.id)
                  }}
                  onMouseDown={(e) => { if (e.button === 0) handleDragStart(e, block.id) }}
                  onMouseEnter={() => setHoveredNode(block.id)}
                  onMouseLeave={() => setHoveredNode(null)}
                  style={{
                    position: "absolute",
                    left: pos.x,
                    top: pos.y,
                    zIndex: dragging?.id === block.id ? 10 : 1,
                    padding: "12px 14px",
                    borderRadius: "10px",
                    background: isActive
                      ? blockBgActive
                      : isHovered
                      ? blockBgHover
                      : blockBg,
                    border: `1px solid ${isActive ? "rgba(196,117,0,0.3)" : isHovered ? COLORS.borderLight : COLORS.border}`,
                    cursor: dragging?.id === block.id ? "grabbing" : "grab",
                    transition: dragging?.id === block.id ? "none" : `all 0.18s ${EASE_OUT}`,
                    boxShadow: isActive ? "0 0 12px rgba(196,117,0,0.1)" : "none",
                    minWidth: "180px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
                    <span style={{ fontFamily: FONTS.mono, fontSize: "9px", color: COLORS.textTertiary }}>D{block.depth}</span>
                  </div>
                  <p style={{ fontFamily: FONTS.sans, fontSize: "12px", fontWeight: 600, color: isActive ? COLORS.textPrimary : COLORS.textSecondary, margin: 0, lineHeight: 1.4, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                    {block.title}
                  </p>
                  {(block.messages.length > 0 || (columnsByDepth.find(([, b]) => b.some((x) => x.id === block.id))?.[1]?.filter((b) => b.threadId === block.threadId).length ?? 0) > 1) && (
                    <p style={{ fontFamily: FONTS.mono, fontSize: "9px", color: COLORS.textTertiary, margin: "4px 0 0" }}>
                      {block.messages.length > 0 ? `${block.messages.length} msg` : ""}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ display: "flex", gap: "80px", position: "relative", zIndex: 1 }}>
            {columnsByDepth.map(([depth, blocks]) => (
              <div key={depth} style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: "200px" }}>
                <div style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, textAlign: "center", marginBottom: "4px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  Depth {depth}
                </div>
                {blocks.map((block) => {
                  const isActive = block.id === session.activeBlockId
                  const isHovered = block.id === hoveredNode
                  return (
                    <div
                      key={block.id}
                      ref={(el) => setNodeRef(block.id, el)}
                      onClick={() => onSelectBlock(block.id)}
                      onMouseDown={(e) => { if (e.button === 0) handleDragStart(e, block.id) }}
                      onMouseEnter={() => setHoveredNode(block.id)}
                      onMouseLeave={() => setHoveredNode(null)}
                      style={{
                        padding: "12px 14px",
                        borderRadius: "10px",
                        background: isActive
                          ? blockBgActive
                          : isHovered
                          ? blockBgHover
                          : blockBg,
                        border: `1px solid ${isActive ? "rgba(196,117,0,0.3)" : isHovered ? COLORS.borderLight : COLORS.border}`,
                        cursor: "grab",
                        transition: `all 0.18s ${EASE_OUT}`,
                        boxShadow: isActive ? "0 0 12px rgba(196,117,0,0.1)" : "none",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
                        <span style={{ fontFamily: FONTS.mono, fontSize: "9px", color: COLORS.textTertiary }}>D{block.depth}</span>
                      </div>
                      <p style={{ fontFamily: FONTS.sans, fontSize: "12px", fontWeight: 600, color: isActive ? COLORS.textPrimary : COLORS.textSecondary, margin: 0, lineHeight: 1.4, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                        {block.title}
                      </p>
                      {(block.messages.length > 0 || blocks.filter((b) => b.threadId === block.threadId).length > 1) && (
                        <p style={{ fontFamily: FONTS.mono, fontSize: "9px", color: COLORS.textTertiary, margin: "4px 0 0" }}>
                          {block.messages.length > 0 ? `${block.messages.length} msg` : ""}
                          {block.messages.length > 0 && blocks.filter((b) => b.threadId === block.threadId).length > 1 ? " · " : ""}
                          {blocks.filter((b) => b.threadId === block.threadId).length > 1 ? "thread" : ""}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/* ── Legend line item ── */
function LegendItem({ color, label, dashed }: { color: string; label: string; dashed: boolean }) {
  const COLORS = useThemeColors()
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
      <svg width="24" height="2" style={{ flexShrink: 0 }}>
        <line x1="0" y1="1" x2="24" y2="1" stroke={color} strokeWidth={2} strokeDasharray={dashed ? "4,3" : undefined} strokeLinecap="round" />
      </svg>
      <span style={{ fontFamily: FONTS.sans, fontSize: "10px", color: COLORS.textTertiary }}>{label}</span>
    </div>
  )
}
