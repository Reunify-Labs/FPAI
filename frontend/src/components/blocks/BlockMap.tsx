"use client"

import React, { useState, useMemo, useRef, useEffect, useCallback } from "react"
import type { Session, Block } from "@/types/block"
import { FONTS, EASE_OUT } from "@/lib/constants"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"

/* ═══════════════════════════════════════════════════════════
 *  BlockMap — overlay showing main blocks and sub-blocks.
 *
 *  Map view contains:
 *  - Main blocks (depth 0) and sub-blocks (depth > 0).
 *  - Thread lines between main blocks; parent-child lines to sub-blocks.
 *  - Dynamic layout: tree structure, no overlap, adapts to box sizes.
 *
 *  Canvas: Figma-like infinite scrollable space. Pan with cursor
 *  drag on background. Drag via 6-dot handle only.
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

const CANVAS_SIZE = 8000
const BLOCK_GAP = 24
const BLOCK_ROW_HEIGHT = 72
const INITIAL_OFFSET = Math.floor(CANVAS_SIZE / 2) - 200

export function BlockMap({ session, onSelectBlock, onClose }: BlockMapProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const containerRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [lines, setLines] = useState<LineCoord[]>([])
  const [hoveredNode, setHoveredNode] = useState<string | null>(null)
  const [blockPositions, setBlockPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null)
  const [panning, setPanning] = useState<{ startX: number; startY: number; startPanX: number; startPanY: number } | null>(null)
  const didDragRef = useRef(false)

  /* ════════════════════════════════════════════
   *  Map view: main blocks + sub-blocks. Exclude clarification responses.
   * ════════════════════════════════════════════ */
  const mapBlocks = useMemo(
    () =>
      session.blocks.filter(
        (b) => b.depth > 0 || b.responseKind !== "clarification",
      ),
    [session.blocks],
  )

  /* ════════════════════════════════════════════
   *  Dynamic tree layout: columns by depth, no overlap.
   *  Each column: blocks stacked with gap. Column width adapts to content.
   * ════════════════════════════════════════════ */
  const COL_WIDTH = 280
  const ROW_GAP = 16
  const COL_GAP = 48

  const computedLayout = useMemo(() => {
    const positions: Record<string, { x: number; y: number }> = {}
    let y = INITIAL_OFFSET
    const visit = (blocks: Block[], depth: number) => {
      const x = INITIAL_OFFSET + depth * (COL_WIDTH + COL_GAP)
      for (const block of blocks) {
        positions[block.id] = { x, y }
        const estRows = Math.ceil((block.title?.length ?? 20) / 35) || 1
        y += estRows * 22 + ROW_GAP
        const children = mapBlocks.filter((b) => b.parentId === block.id)
        if (children.length > 0) visit(children, depth + 1)
      }
    }
    const roots = mapBlocks.filter((b) => !b.parentId)
    const byThread = new Map<string, Block[]>()
    for (const b of roots) {
      const arr = byThread.get(b.threadId) ?? []
      arr.push(b)
      byThread.set(b.threadId, arr)
    }
    for (const [, threadBlocks] of byThread) {
      visit(threadBlocks, 0)
      y += ROW_GAP * 2
    }
    return positions
  }, [mapBlocks])

  /* ════════════════════════════════════════════
   *  Lines: thread (main→main) + parent-child.
   * ════════════════════════════════════════════ */
  const computeLines = useCallback(() => {
    const container = containerRef.current
    if (!container) return

    const cRect = container.getBoundingClientRect()
    const result: LineCoord[] = []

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
      }
    }

    const mainBlocks = mapBlocks.filter((b) => b.depth === 0)
    const threadGroups = new Map<string, Block[]>()
    for (const b of mainBlocks) {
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

    for (const block of mapBlocks) {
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

    setLines(result)
  }, [mapBlocks])

  /* Merge computed layout with user drag positions; init from computedLayout */
  const mergedPositions = useMemo(() => {
    const out: Record<string, { x: number; y: number }> = {}
    for (const [id, pos] of Object.entries(computedLayout)) {
      out[id] = blockPositions[id] ?? pos
    }
    return out
  }, [computedLayout, blockPositions])

  /* Recompute lines after render and when positions change */
  useEffect(() => {
    const frame = requestAnimationFrame(computeLines)
    return () => cancelAnimationFrame(frame)
  }, [computeLines, mergedPositions])

  /* Center canvas on open: scroll to show content */
  useEffect(() => {
    const container = containerRef.current
    if (!container || mapBlocks.length === 0) return
    container.scrollLeft = CANVAS_SIZE / 2 - container.clientWidth / 2
    container.scrollTop = CANVAS_SIZE / 2 - container.clientHeight / 2
  }, [mapBlocks.length])


  /* Pan handlers: drag on canvas background (not on a block) to move around */
  const handleCanvasMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      if (target.closest("[data-block-map-node]")) return
      setPanning({
        startX: e.clientX,
        startY: e.clientY,
        startPanX: containerRef.current?.scrollLeft ?? 0,
        startPanY: containerRef.current?.scrollTop ?? 0,
      })
    },
    [],
  )
  useEffect(() => {
    if (!panning) return
    const onMove = (e: MouseEvent) => {
      const container = containerRef.current
      if (!container) return
      container.scrollLeft = panning.startPanX + panning.startX - e.clientX
      container.scrollTop = panning.startPanY + panning.startY - e.clientY
    }
    const onUp = () => setPanning(null)
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
    return () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
    }
  }, [panning])

  /* Drag handlers — only from 6-dot handle */
  const handleDragStart = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.preventDefault()
      e.stopPropagation()
      didDragRef.current = false
      const pos = mergedPositions[id]
      const container = containerRef.current
      if (!pos || !container) return
      const cRect = container.getBoundingClientRect()
      const cx = e.clientX - cRect.left + container.scrollLeft
      const cy = e.clientY - cRect.top + container.scrollTop
      setDragging({ id, offsetX: cx - pos.x, offsetY: cy - pos.y })
    },
    [mergedPositions],
  )
  useEffect(() => {
    if (!dragging) return
    const { id, offsetX, offsetY } = dragging
    const onMove = (e: MouseEvent) => {
      didDragRef.current = true
      const container = containerRef.current
      if (!container) return
      const cRect = container.getBoundingClientRect()
      const x = e.clientX - cRect.left + container.scrollLeft - offsetX
      const y = e.clientY - cRect.top + container.scrollTop - offsetY
      setBlockPositions((prev) => ({ ...prev, [id]: { x, y } }))
    }
    const onUp = () => setDragging(null)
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
          {mapBlocks.length} blocks · drag background to pan · click to navigate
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
        <LegendItem color={isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.25)"} label="Thread (main block → main block)" dashed={true} />
      </div>

      {/* ── Infinite scrollable canvas (Figma-like) ── */}
      <div
        ref={containerRef}
        onScroll={computeLines}
        onMouseDown={handleCanvasMouseDown}
        style={{
          flex: 1,
          overflow: "auto",
          position: "relative",
          cursor: panning ? "grabbing" : "grab",
        }}
      >
        <div
          style={{
            position: "relative",
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            minWidth: CANVAS_SIZE,
            minHeight: CANVAS_SIZE,
            zIndex: 1,
          }}
        >
          {/* SVG overlay for thread lines */}
          <svg
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: CANVAS_SIZE,
              height: CANVAS_SIZE,
              pointerEvents: "none",
              overflow: "visible",
            }}
          >
            {lines.map((l, i) => (
              <line
                key={i}
                x1={l.x1}
                y1={l.y1}
                x2={l.x2}
                y2={l.y2}
                stroke={l.type === "parent-child" ? "rgba(196,117,0,0.4)" : lineStroke}
                strokeWidth={l.type === "parent-child" ? 2 : 1.5}
                strokeDasharray={l.type === "thread" ? "5,4" : undefined}
                strokeLinecap="round"
              />
            ))}
          </svg>

          {/* Main blocks + sub-blocks */}
          {mapBlocks.map((block) => {
            const isActive = block.id === session.activeBlockId
            const isHovered = block.id === hoveredNode
            const pos = mergedPositions[block.id]
            if (!pos) return null
            return (
              <div
                key={block.id}
                data-block-map-node
                ref={(el) => setNodeRef(block.id, el)}
                onClick={(e) => {
                  if (didDragRef.current) {
                    didDragRef.current = false
                    return
                  }
                  onSelectBlock(block.id)
                }}
                onMouseEnter={() => setHoveredNode(block.id)}
                onMouseLeave={() => setHoveredNode(null)}
                style={{
                  position: "absolute",
                  left: pos.x,
                  top: pos.y,
                  zIndex: dragging?.id === block.id ? 10 : 1,
                  padding: "12px 14px",
                  paddingLeft: "36px",
                  borderRadius: "10px",
                  background: isActive ? blockBgActive : isHovered ? blockBgHover : blockBg,
                  border: `1px solid ${isActive ? "rgba(196,117,0,0.3)" : isHovered ? COLORS.borderLight : COLORS.border}`,
                  cursor: "pointer",
                  transition: dragging?.id === block.id ? "none" : `all 0.18s ${EASE_OUT}`,
                  boxShadow: isActive ? "0 0 12px rgba(196,117,0,0.1)" : "none",
                  minWidth: "180px",
                  maxWidth: "400px",
                }}
              >
                {/* 6-dot drag handle — only this triggers drag */}
                <div
                  style={{
                    position: "absolute",
                    left: "8px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    cursor: dragging?.id === block.id ? "grabbing" : "grab",
                    padding: "4px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "2px",
                    opacity: isHovered ? 1 : 0.5,
                  }}
                  onMouseDown={(e) => {
                    if (e.button === 0) handleDragStart(e, block.id)
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <SixDotsIcon color={COLORS.textTertiary} />
                </div>
                <p
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: "12px",
                    fontWeight: 600,
                    color: isActive ? COLORS.textPrimary : COLORS.textSecondary,
                    margin: 0,
                    lineHeight: 1.4,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {block.title || "Untitled"}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* ── 6-dot drag handle icon ── */
function SixDotsIcon({ color }: { color: string }) {
  const r = 1.5
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill={color} style={{ flexShrink: 0 }}>
      <circle cx={2} cy={2} r={r} />
      <circle cx={6} cy={2} r={r} />
      <circle cx={10} cy={2} r={r} />
      <circle cx={2} cy={6} r={r} />
      <circle cx={6} cy={6} r={r} />
      <circle cx={10} cy={6} r={r} />
    </svg>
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
