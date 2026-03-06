"use client"

import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback } from "react"
import type { Session, Block } from "@/types/block"
import { getSiblings } from "@/lib/blockNavigation"
import { FONTS, EASE_OUT } from "@/lib/constants"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { parseTextbookContent } from "./TextbookRenderer"

const STORAGE_KEY_PREFIX = "block-map-positions-"

/** Strip [Focus: "..."] from block title for map display */
function formatBlockTitleForMap(title: string): string {
  const focusMatch = (title || "").match(/^(.*?)\s*\[Focus:\s*"([^"]*)"\]\s*$/i)
  if (focusMatch) {
    const prefix = focusMatch[1].trim()
    const quoted = focusMatch[2]
    return prefix ? `${prefix}: "${quoted}"` : `"${quoted}"`
  }
  return title || "Untitled"
}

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
const NODE_HEIGHT = 56
const ROW_GAP = 20
const COL_WIDTH = 300
const COL_GAP = 56
const INITIAL_OFFSET = Math.floor(CANVAS_SIZE / 2) - 200
const ZOOM_MIN = 0.5
const ZOOM_MAX = 2
const ZOOM_STEP = 0.1

export function BlockMap({ session, onSelectBlock, onClose }: BlockMapProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const containerRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const [lines, setLines] = useState<LineCoord[]>([])
  const [hoveredNode, setHoveredNode] = useState<string | null>(null)
  const [blockPositions, setBlockPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null)
  const [panning, setPanning] = useState<{ startX: number; startY: number; startPanX: number; startPanY: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const didDragRef = useRef(false)
  const blockPositionsRef = useRef(blockPositions)
  useEffect(() => {
    blockPositionsRef.current = blockPositions
  }, [blockPositions])

  /* ════════════════════════════════════════════
   *  Map view filtering (per flowchart):
   *
   *  Depth 0 — show ALL: main blocks + responses (every generation at depth 0).
   *            No exclusion so the map matches the thread count (e.g. 5/5).
   *
   *  Depth 1+ — show ONLY sub-blocks (created from highlight). Do NOT show
   *             each sub-block's threaded responses on the map.
   *
   *  Each sub-block is its own branch; sibling sub-blocks are not linked.
   * ════════════════════════════════════════════ */
  const mapBlocks = useMemo(
    () =>
      session.blocks.filter((b) => {
        if (b.depth === 0) return true
        return !!b.highlightContext
      }),
    [session.blocks],
  )

  const mapBlockIds = useMemo(() => new Set(mapBlocks.map((b) => b.id)), [mapBlocks])

  /* Block to highlight on the map: if the active block is a threaded response
   * (not in mapBlocks), use the thread root (first block in getSiblings) so
   * the same sub-block stays highlighted while scrolling the thread. */
  const mapHighlightBlockId = useMemo(() => {
    if (!session.activeBlockId) return null
    if (mapBlockIds.has(session.activeBlockId)) return session.activeBlockId
    const activeBlock = session.blocks.find((b) => b.id === session.activeBlockId)
    if (!activeBlock) return null
    const siblings = getSiblings(session.blocks, activeBlock)
    const threadRoot = siblings[0]
    return threadRoot && mapBlockIds.has(threadRoot.id) ? threadRoot.id : null
  }, [session.blocks, session.activeBlockId, mapBlockIds])

  /* ════════════════════════════════════════════
   *  Dynamic tree layout:
   *  - Depth-0 blocks stack vertically in column 0 (left).
   *  - Sub-blocks (depth > 0) branch rightward from their parent.
   *  - Each sub-block is an independent branch from its parent.
   *  - Sub-blocks from the same parent are stacked vertically
   *    but NOT linked to each other.
   *
   *  To handle cases where a sub-block's parentId points to a
   *  block that was filtered out, we walk up the ancestor chain
   *  to find the nearest ancestor that IS in the map.
   *
   *  For legacy data: D2 blocks may have parentId = D0 (main). Infer
   *  the correct D1 parent as the last D1 block before this block
   *  in session order under the same D0.
   * ════════════════════════════════════════════ */
  const computedLayout = useMemo(() => {
    const positions: Record<string, { x: number; y: number }> = {}
    const mapBlockIds = new Set(mapBlocks.map((b) => b.id))
    const allBlocksById = new Map(session.blocks.map((b) => [b.id, b]))
    const blockIndex = new Map(session.blocks.map((b, i) => [b.id, i]))
    let nextY = INITIAL_OFFSET

    const resolveAncestorInMap = (block: Block): string | null => {
      let cur = block.parentId
      let hops = 0
      while (cur && hops < 50) {
        if (mapBlockIds.has(cur)) return cur
        const parent = allBlocksById.get(cur)
        if (!parent) return null
        cur = parent.parentId
        hops++
      }
      return null
    }

    const findMapParent = (block: Block): string | null => {
      /* If block has sourceBlockId and it's a valid map parent (correct depth), use it (fixes some legacy data). */
      if (block.sourceBlockId && block.depth >= 2) {
        const source = allBlocksById.get(block.sourceBlockId)
        if (source && mapBlockIds.has(block.sourceBlockId) && source.depth === block.depth - 1)
          return block.sourceBlockId
      }
      const resolvedParentId = resolveAncestorInMap(block)
      if (!resolvedParentId) return null
      const resolvedParent = allBlocksById.get(resolvedParentId)
      /* Correct parent depth: use as-is. */
      if (resolvedParent && resolvedParent.depth === block.depth - 1) return resolvedParentId
      /* Legacy/wrong: D2 linked to D0. Infer correct parent = nearest same-depth-1 block under same ancestor. */
      if (resolvedParent && block.depth >= 2 && resolvedParent.depth < block.depth - 1) {
        const myIdx = blockIndex.get(block.id) ?? -1
        const candidates = mapBlocks.filter(
          (b) => b.depth === block.depth - 1 && resolveAncestorInMap(b) === resolvedParentId,
        )
        if (candidates.length === 0) return resolvedParentId
        /* Prefer last D1 before this block; if none (e.g. backend order), use first D1 after. */
        let bestBefore: Block | null = null
        let bestAfter: Block | null = null
        for (const c of candidates) {
          const idx = blockIndex.get(c.id) ?? -1
          if (idx < myIdx && (!bestBefore || (blockIndex.get(bestBefore.id) ?? -1) < idx)) bestBefore = c
          if (idx > myIdx && (!bestAfter || idx < (blockIndex.get(bestAfter.id) ?? Infinity))) bestAfter = c
        }
        return (bestBefore ?? bestAfter)?.id ?? resolvedParentId
      }
      return resolvedParentId
    }

    const childrenOf = new Map<string, Block[]>()
    for (const b of mapBlocks) {
      if (b.depth === 0) continue
      const effectiveParent = findMapParent(b)
      if (!effectiveParent) continue
      const list = childrenOf.get(effectiveParent) || []
      list.push(b)
      childrenOf.set(effectiveParent, list)
    }

    const placed = new Set<string>()
    const placeSubtree = (parentId: string, col: number) => {
      const children = childrenOf.get(parentId) || []
      for (const child of children) {
        if (placed.has(child.id)) continue
        placed.add(child.id)
        const x = INITIAL_OFFSET + col * (COL_WIDTH + COL_GAP)
        positions[child.id] = { x, y: nextY }
        nextY += NODE_HEIGHT + ROW_GAP
        placeSubtree(child.id, col + 1)
      }
    }

    const depth0 = mapBlocks.filter((b) => b.depth === 0)
    for (const block of depth0) {
      placed.add(block.id)
      positions[block.id] = { x: INITIAL_OFFSET, y: nextY }
      nextY += NODE_HEIGHT + ROW_GAP
      placeSubtree(block.id, 1)
    }

    for (const b of mapBlocks) {
      if (placed.has(b.id)) continue
      placed.add(b.id)
      positions[b.id] = { x: INITIAL_OFFSET + b.depth * (COL_WIDTH + COL_GAP), y: nextY }
      nextY += NODE_HEIGHT + ROW_GAP
    }

    return positions
  }, [mapBlocks, session.blocks])

  /* Effective parent per block (same logic as layout) — used for connection lines so D2→D1 lines match placement. */
  const effectiveParentMap = useMemo(() => {
    const mapBlockIds = new Set(mapBlocks.map((b) => b.id))
    const allBlocksById = new Map(session.blocks.map((b) => [b.id, b]))
    const blockIndex = new Map(session.blocks.map((b, i) => [b.id, i]))
    const resolveAncestorInMap = (block: Block): string | null => {
      let cur = block.parentId
      let hops = 0
      while (cur && hops < 50) {
        if (mapBlockIds.has(cur)) return cur
        const parent = allBlocksById.get(cur)
        if (!parent) return null
        cur = parent.parentId
        hops++
      }
      return null
    }
    const findMapParent = (block: Block): string | null => {
      if (block.sourceBlockId && block.depth >= 2) {
        const source = allBlocksById.get(block.sourceBlockId)
        if (source && mapBlockIds.has(block.sourceBlockId) && source.depth === block.depth - 1)
          return block.sourceBlockId
      }
      const resolvedParentId = resolveAncestorInMap(block)
      if (!resolvedParentId) return null
      const resolvedParent = allBlocksById.get(resolvedParentId)
      if (resolvedParent && resolvedParent.depth === block.depth - 1) return resolvedParentId
      if (resolvedParent && block.depth >= 2 && resolvedParent.depth < block.depth - 1) {
        const myIdx = blockIndex.get(block.id) ?? -1
        const candidates = mapBlocks.filter(
          (b) => b.depth === block.depth - 1 && resolveAncestorInMap(b) === resolvedParentId,
        )
        if (candidates.length === 0) return resolvedParentId
        let bestBefore: Block | null = null
        let bestAfter: Block | null = null
        for (const c of candidates) {
          const idx = blockIndex.get(c.id) ?? -1
          if (idx < myIdx && (!bestBefore || (blockIndex.get(bestBefore.id) ?? -1) < idx)) bestBefore = c
          if (idx > myIdx && (!bestAfter || idx < (blockIndex.get(bestAfter.id) ?? Infinity))) bestAfter = c
        }
        return (bestBefore ?? bestAfter)?.id ?? resolvedParentId
      }
      return resolvedParentId
    }
    const out: Record<string, string> = {}
    for (const b of mapBlocks) {
      if (b.depth === 0) continue
      const parent = findMapParent(b)
      if (parent) out[b.id] = parent
    }
    return out
  }, [mapBlocks, session.blocks])

  /* Load persisted positions from localStorage on mount */
  useEffect(() => {
    try {
      const key = `${STORAGE_KEY_PREFIX}${session.id}`
      const raw = typeof window !== "undefined" ? localStorage.getItem(key) : null
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, { x: number; y: number }>
        if (parsed && typeof parsed === "object") {
          queueMicrotask(() => setBlockPositions(parsed))
        }
      }
    } catch {
      // ignore
    }
  }, [session.id])

  /* ════════════════════════════════════════════
   *  Lines: thread (depth-0 chain) + parent-child (to sub-blocks).
   *  Coords in canvas space (SVG is inside scaled inner div).
   *
   *  Thread lines: dashed vertical between consecutive depth-0 blocks.
   *  Parent-child lines: solid from parent's right edge to child's left edge.
   *  Each sub-block connects ONLY to its parent, not to sibling sub-blocks.
   * ════════════════════════════════════════════ */
  const computeLines = useCallback(() => {
    const container = containerRef.current
    if (!container) return

    const cRect = container.getBoundingClientRect()
    const result: LineCoord[] = []
    const z = zoom

    const getNodeRect = (id: string) => {
      const el = nodeRefs.current.get(id)
      if (!el) return null
      const r = el.getBoundingClientRect()
      const wx = r.left - cRect.left + container.scrollLeft
      const wy = r.top - cRect.top + container.scrollTop
      const wr = r.right - cRect.left + container.scrollLeft
      const wb = r.bottom - cRect.top + container.scrollTop
      return {
        left: wx / z,
        top: wy / z,
        right: wr / z,
        bottom: wb / z,
        cx: (wx + wr) / 2 / z,
        cy: (wy + wb) / 2 / z,
      }
    }

    const depth0Blocks = mapBlocks.filter((b) => b.depth === 0)
    for (let i = 0; i < depth0Blocks.length - 1; i++) {
      const topRect = getNodeRect(depth0Blocks[i].id)
      const botRect = getNodeRect(depth0Blocks[i + 1].id)
      if (!topRect || !botRect) continue
      result.push({
        x1: topRect.cx,
        y1: topRect.bottom,
        x2: botRect.cx,
        y2: botRect.top,
        type: "thread",
      })
    }

    for (const block of mapBlocks) {
      if (block.depth === 0) continue
      const effectiveParent = effectiveParentMap[block.id]
      if (!effectiveParent) continue
      const parentRect = getNodeRect(effectiveParent)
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
  }, [mapBlocks, effectiveParentMap, zoom])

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

  /* Ref storing the canvas-space anchor point and viewport-space cursor position for zoom scroll adjustment.
     Set by wheel handler (cursor position) or button handler (viewport center). Applied in useLayoutEffect. */
  const zoomAnchorRef = useRef<{ canvasX: number; canvasY: number; viewX: number; viewY: number } | null>(null)

  /* Pinch-to-zoom: wheel with ctrl/meta (trackpad) — preserves point under cursor */
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const rect = container.getBoundingClientRect()
        const viewX = e.clientX - rect.left
        const viewY = e.clientY - rect.top
        setZoom((prev) => {
          const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, prev + (e.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP)))
          if (next === prev) return prev
          /* Compute the canvas-space point under cursor at the OLD zoom */
          const canvasX = (container.scrollLeft + viewX) / prev
          const canvasY = (container.scrollTop + viewY) / prev
          zoomAnchorRef.current = { canvasX, canvasY, viewX, viewY }
          return next
        })
      }
    }
    container.addEventListener("wheel", onWheel, { passive: false })
    return () => container.removeEventListener("wheel", onWheel)
  }, [])

  /* Apply scroll adjustment synchronously after DOM updates from zoom change */
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current
    if (!anchor) return
    zoomAnchorRef.current = null
    const container = containerRef.current
    if (!container) return
    container.scrollLeft = anchor.canvasX * zoom - anchor.viewX
    container.scrollTop = anchor.canvasY * zoom - anchor.viewY
  }, [zoom])

  /* Center canvas on initial open only */
  const hasCenteredRef = useRef(false)
  useEffect(() => {
    if (hasCenteredRef.current) return
    const container = containerRef.current
    if (!container || mapBlocks.length === 0) return
    hasCenteredRef.current = true
    const w = CANVAS_SIZE * zoom
    container.scrollLeft = Math.max(0, w / 2 - container.clientWidth / 2)
    container.scrollTop = Math.max(0, w / 2 - container.clientHeight / 2)
  }, [mapBlocks.length, zoom])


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

  /* Drag handlers — only from 6-dot handle; coords in canvas space (account for zoom) */
  const handleDragStart = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.preventDefault()
      e.stopPropagation()
      didDragRef.current = false
      const pos = mergedPositions[id]
      const container = containerRef.current
      if (!pos || !container) return
      const cRect = container.getBoundingClientRect()
      const z = zoom
      const cx = (e.clientX - cRect.left + container.scrollLeft) / z
      const cy = (e.clientY - cRect.top + container.scrollTop) / z
      setDragging({ id, offsetX: cx - pos.x, offsetY: cy - pos.y })
    },
    [mergedPositions, zoom],
  )
  useEffect(() => {
    if (!dragging) return
    const { id, offsetX, offsetY } = dragging
    const onMove = (e: MouseEvent) => {
      didDragRef.current = true
      const container = containerRef.current
      if (!container) return
      const cRect = container.getBoundingClientRect()
      const z = zoom
      const x = (e.clientX - cRect.left + container.scrollLeft) / z - offsetX
      const y = (e.clientY - cRect.top + container.scrollTop) / z - offsetY
      setBlockPositions((prev) => ({ ...prev, [id]: { x, y } }))
    }
    const onUp = () => {
      setDragging(null)
      try {
        const key = `${STORAGE_KEY_PREFIX}${session.id}`
        const toSave = blockPositionsRef.current
        if (Object.keys(toSave).length > 0) {
          localStorage.setItem(key, JSON.stringify(toSave))
        }
      } catch {
        // ignore
      }
    }
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
    return () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
    }
  }, [dragging, session.id, zoom])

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
  const mapBg = exp1.active ? "rgba(8,8,14,0.92)" : isDark ? "rgba(0,0,0,0.88)" : "rgba(255,255,255,0.95)"
  const lineStroke = isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.2)"
  const blockBg = exp1.active ? "rgba(18,18,24,0.7)" : isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.04)"
  const blockBgHover = exp1.active ? "rgba(18,18,24,0.85)" : isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.08)"
  const blockBgActive = exp1.active ? "rgba(18,18,24,0.9)" : isDark ? "rgba(196,117,0,0.08)" : "rgba(196,117,0,0.12)"
  const parentChildStroke = exp1.active ? "rgba(212,168,83,0.15)" : "rgba(196,117,0,0.4)"
  const threadStroke = exp1.active ? "rgba(212,168,83,0.1)" : lineStroke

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
      <div style={{ display: "flex", alignItems: "center", padding: "16px 24px", borderBottom: `1px solid ${COLORS.border}`, flexShrink: 0, ...(exp1.active ? { backdropFilter: "blur(20px) saturate(1.4)", background: "rgba(18,18,24,0.5)" } : {}) }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={COLORS.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: "8px" }}>
          <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
        </svg>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: "15px", fontWeight: 600, color: COLORS.textPrimary, margin: 0, flex: 1 }}>
          Block Map — {session.question}
        </h2>
        <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textTertiary, marginRight: "16px" }}>
          {mapBlocks.filter(b => b.depth === 0).length} depth-0 · {mapBlocks.filter(b => b.depth > 0).length} sub-blocks · drag to pan · click to navigate
        </span>
        <button
          onClick={onClose}
          {...(exp1.active ? { "data-exp1-icon-btn": true } : {})}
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
      <div style={{ display: "flex", gap: "16px", padding: "10px 24px", borderBottom: `1px solid ${COLORS.border}`, flexShrink: 0, ...(exp1.active ? { backdropFilter: "blur(20px) saturate(1.4)", background: "rgba(18,18,24,0.5)" } : {}) }}>
        <LegendItem color="rgba(196,117,0,0.5)" label="Parent → Sub-block" dashed={false} />
        <LegendItem color={isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.25)"} label="Thread (main blocks + responses)" dashed={true} />
      </div>

      {/* ── Infinite scrollable canvas (Figma-like) + zoom ── */}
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
            width: CANVAS_SIZE * zoom,
            height: CANVAS_SIZE * zoom,
            minWidth: CANVAS_SIZE * zoom,
            minHeight: CANVAS_SIZE * zoom,
            position: "relative",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: CANVAS_SIZE,
              height: CANVAS_SIZE,
              transform: `scale(${zoom})`,
              transformOrigin: "0 0",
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
                stroke={l.type === "parent-child" ? parentChildStroke : threadStroke}
                strokeWidth={l.type === "parent-child" ? 2 : 1.5}
                strokeDasharray={l.type === "thread" ? "5,4" : undefined}
                strokeLinecap="round"
              />
            ))}
          </svg>

          {/* Main blocks + sub-blocks */}
          {mapBlocks.map((block) => {
            const isActive = block.id === mapHighlightBlockId
            const isHovered = block.id === hoveredNode
            const pos = mergedPositions[block.id]
            if (!pos) return null

            const isMainBlock = block.depth === 0 && (() => {
              if (block.contentNodes?.some((n) => n.type === "tableOfContents")) return true
              if (block.content) {
                const parsed = parseTextbookContent(block.content.trim())
                const secs = parsed.sections.filter((s) => s.type === "section")
                if (secs.length > 0 || parsed.sections.some((s) => s.type === "conclusion")) return true
              }
              return false
            })()
            const isResponse = block.depth === 0 && !isMainBlock
            const typeLabel =
              block.depth === 0
                ? isMainBlock
                  ? "MAIN BLOCK"
                  : "Response"
                : `SUB-BLOCK D${block.depth}`

            return (
              <div
                key={block.id}
                data-block-map-node
                {...(exp1.active ? { "data-exp1-card": true } : {})}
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
                  padding: "10px 14px",
                  paddingLeft: "36px",
                  borderRadius: exp1.active ? "14px" : "10px",
                  background: isActive ? blockBgActive : isHovered ? blockBgHover : blockBg,
                  border: `1px solid ${isActive ? (exp1.active ? "rgba(212,168,83,0.25)" : "rgba(196,117,0,0.3)") : isHovered ? COLORS.borderLight : (exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border)}`,
                  cursor: "pointer",
                  transition: dragging?.id === block.id ? "none" : (exp1.active ? "all 0.5s cubic-bezier(0.22,1,0.36,1)" : `all 0.18s ${EASE_OUT}`),
                  boxShadow: isActive ? (exp1.active ? "0 0 20px rgba(212,168,83,0.15)" : "0 0 12px rgba(196,117,0,0.1)") : "none",
                  minWidth: "180px",
                  maxWidth: "400px",
                  ...(exp1.active ? { backdropFilter: "blur(20px) saturate(1.4)" } : {}),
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
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: "9px",
                    fontWeight: 500,
                    color: isMainBlock ? COLORS.accent : COLORS.textTertiary,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    lineHeight: 1,
                    marginBottom: "4px",
                    display: "block",
                  }}
                >
                  {typeLabel}
                </span>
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
                  {formatBlockTitleForMap(block.title)}
                </p>
              </div>
            )
          })}
          </div>
        </div>
      </div>

      {/* ── Zoom controls (bottom right); z-index and pointer-events so they're clickable, not grab ── */}
      <div
        role="group"
        aria-label="Zoom"
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          bottom: 16,
          right: 16,
          zIndex: 100,
          display: "flex",
          alignItems: "center",
          gap: 6,
          background: exp1.active ? "rgba(18,18,24,0.7)" : isDark ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.9)",
          border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
          borderRadius: exp1.active ? 14 : 8,
          padding: "6px 10px",
          boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
          cursor: "default",
          pointerEvents: "auto",
          ...(exp1.active ? { backdropFilter: "blur(20px) saturate(1.4)" } : {}),
        }}
      >
        <button
          type="button"
          {...(exp1.active ? { "data-exp1-icon-btn": true } : {})}
          onClick={(e) => {
            e.stopPropagation()
            const container = containerRef.current
            if (container) {
              const viewX = container.clientWidth / 2
              const viewY = container.clientHeight / 2
              const canvasX = (container.scrollLeft + viewX) / zoom
              const canvasY = (container.scrollTop + viewY) / zoom
              zoomAnchorRef.current = { canvasX, canvasY, viewX, viewY }
            }
            setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))
          }}
          disabled={zoom <= ZOOM_MIN}
          style={{
            fontFamily: FONTS.sans,
            fontSize: 16,
            fontWeight: 600,
            width: 28,
            height: 28,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
            border: `1px solid ${COLORS.border}`,
            borderRadius: 6,
            cursor: zoom <= ZOOM_MIN ? "not-allowed" : "pointer",
            color: COLORS.textSecondary,
            opacity: zoom <= ZOOM_MIN ? 0.5 : 1,
          }}
        >
          −
        </button>
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: 11,
            color: COLORS.textSecondary,
            minWidth: 36,
            textAlign: "center",
          }}
        >
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          {...(exp1.active ? { "data-exp1-icon-btn": true } : {})}
          onClick={(e) => {
            e.stopPropagation()
            const container = containerRef.current
            if (container) {
              const viewX = container.clientWidth / 2
              const viewY = container.clientHeight / 2
              const canvasX = (container.scrollLeft + viewX) / zoom
              const canvasY = (container.scrollTop + viewY) / zoom
              zoomAnchorRef.current = { canvasX, canvasY, viewX, viewY }
            }
            setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))
          }}
          disabled={zoom >= ZOOM_MAX}
          style={{
            fontFamily: FONTS.sans,
            fontSize: 16,
            fontWeight: 600,
            width: 28,
            height: 28,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
            border: `1px solid ${COLORS.border}`,
            borderRadius: 6,
            cursor: zoom >= ZOOM_MAX ? "not-allowed" : "pointer",
            color: COLORS.textSecondary,
            opacity: zoom >= ZOOM_MAX ? 0.5 : 1,
          }}
        >
          +
        </button>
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
