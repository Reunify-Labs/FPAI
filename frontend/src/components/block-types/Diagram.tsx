"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { DiagramData } from "@/types/block"

interface DiagramBlockProps {
  data: DiagramData
  variant?: BlockVariant
  COLORS: ThemeColors
}

function formatDiagramType(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

const DIAGRAM_COLORS = ["#C47500", "#4F8EF7", "#3CB179", "#D86C6C", "#8A63D2", "#1EA7A8", "#D4952F"]

function getDiagramHeight(variant: BlockVariant): number {
  if (variant === "textbook") return 340
  if (variant === "card") return 200
  return 280
}

/** Diagram block — renders structured diagrams with real SVG visualizations. */
export const DiagramBlock = React.memo(function DiagramBlock({
  data,
  variant = "view",
  COLORS,
}: DiagramBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const width = 720
  const height = getDiagramHeight(variant)
  const nodes = data.nodes ?? []
  const edges = data.edges ?? []

  const renderDiagram = (): React.ReactNode => {
    // ─── Timeline ───
    if (data.diagramType === "timeline") {
      const items = data.items ?? []
      if (!items.length) return null
      const lineY = height / 2
      const padX = 60
      const stepX = items.length > 1 ? (width - padX * 2) / (items.length - 1) : 0
      return (
        <>
          <line x1={padX} y1={lineY} x2={width - padX} y2={lineY} stroke={COLORS.borderMedium} strokeWidth={2} />
          {items.map((item, i) => {
            const x = padX + i * stepX
            const above = i % 2 === 0
            const labelY = above ? lineY - 30 : lineY + 40
            const dateY = above ? lineY - 48 : lineY + 56
            return (
              <g key={`tl-${i}`}>
                <circle cx={x} cy={lineY} r={5} fill={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} />
                <line x1={x} y1={lineY + (above ? -5 : 5)} x2={x} y2={labelY + (above ? 8 : -12)} stroke={COLORS.borderMedium} strokeWidth={1} />
                <text x={x} y={labelY} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "11px", fill: COLORS.textPrimary, fontWeight: 500 }}>{item.label}</text>
                {item.date && <text x={x} y={dateY} textAnchor="middle" style={{ fontFamily: FONTS.mono, fontSize: "9px", fill: COLORS.textTertiary }}>{item.date}</text>}
              </g>
            )
          })}
        </>
      )
    }

    // ─── Flowchart ───
    if (data.diagramType === "flowchart") {
      if (!nodes.length) return null
      const positions = new Map<string, { x: number; y: number; color: string }>()
      const cols = Math.ceil(Math.sqrt(nodes.length))
      const rows = Math.ceil(nodes.length / cols)
      const cellW = (width - 80) / cols
      const cellH = (height - 40) / rows
      nodes.forEach((n, i) => {
        const col = i % cols
        const row = Math.floor(i / cols)
        positions.set(n.id, { x: 40 + col * cellW + cellW / 2, y: 20 + row * cellH + cellH / 2, color: DIAGRAM_COLORS[i % DIAGRAM_COLORS.length] })
      })
      return (
        <>
          {edges.map((e, i) => {
            const from = positions.get(e.from)
            const to = positions.get(e.to)
            if (!from || !to) return null
            const dx = to.x - from.x, dy = to.y - from.y
            const len = Math.sqrt(dx * dx + dy * dy) || 1
            const nx = dx / len, ny = dy / len
            const x1 = from.x + nx * 52, y1 = from.y + ny * 18
            const x2 = to.x - nx * 52, y2 = to.y - ny * 18
            return (
              <g key={`edge-${i}`}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={COLORS.borderMedium} strokeWidth={1.5} markerEnd="url(#arrow)" />
                {e.label && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "9px", fill: COLORS.textTertiary }}>{e.label}</text>}
              </g>
            )
          })}
          {Array.from(positions.entries()).map(([id, pos]) => {
            const n = nodes.find((nd) => nd.id === id)
            if (!n) return null
            return (
              <g key={id}>
                <rect x={pos.x - 50} y={pos.y - 16} width={100} height={32} rx={6} fill={pos.color} fillOpacity={0.15} stroke={pos.color} strokeWidth={1.5} />
                <text x={pos.x} y={pos.y + 4} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "11px", fill: COLORS.textPrimary, fontWeight: 500 }}>{n.label}</text>
              </g>
            )
          })}
        </>
      )
    }

    // ─── Venn ───
    if (data.diagramType === "venn") {
      const sets = data.sets ?? []
      if (!sets.length) return null
      const cx = width / 2, cy = height / 2
      const r = Math.min(width, height) * 0.22
      const offsets = sets.length === 2 ? [{ x: -r * 0.4, y: 0 }, { x: r * 0.4, y: 0 }]
        : sets.length === 3 ? [{ x: 0, y: -r * 0.35 }, { x: -r * 0.35, y: r * 0.2 }, { x: r * 0.35, y: r * 0.2 }]
        : sets.map((_, i) => { const a = (Math.PI * 2 * i) / sets.length - Math.PI / 2; return { x: r * 0.4 * Math.cos(a), y: r * 0.4 * Math.sin(a) } })
      return (
        <>
          {sets.map((set, i) => {
            const ox = cx + offsets[i].x, oy = cy + offsets[i].y
            return (
              <g key={`venn-${i}`}>
                <circle cx={ox} cy={oy} r={r} fill={DIAGRAM_COLORS[i]} fillOpacity={0.15} stroke={DIAGRAM_COLORS[i]} strokeWidth={1.5} />
                <text x={ox} y={oy - r - 8} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "12px", fill: DIAGRAM_COLORS[i], fontWeight: 600 }}>{set.label}</text>
                {set.items.slice(0, 3).map((item, j) => (
                  <text key={`vi-${i}-${j}`} x={ox} y={oy - 6 + j * 16} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textSecondary }}>{item}</text>
                ))}
              </g>
            )
          })}
        </>
      )
    }

    // ─── Mind Map ───
    if (data.diagramType === "mind_map") {
      if (!nodes.length) return null
      const cx = width / 2, cy = height / 2
      const root = nodes[0]
      const branches = nodes.slice(1)
      const r = Math.min(width, height) * 0.32
      return (
        <>
          {branches.map((n, i) => {
            const a = (Math.PI * 2 * i) / branches.length - Math.PI / 2
            const nx = cx + r * Math.cos(a), ny = cy + r * Math.sin(a)
            return (
              <g key={`mm-${n.id}`}>
                <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={2} strokeOpacity={0.5} />
                <circle cx={nx} cy={ny} r={24} fill={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} fillOpacity={0.15} stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={1.5} />
                <text x={nx} y={ny + 4} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textPrimary, fontWeight: 500 }}>{n.label}</text>
              </g>
            )
          })}
          <circle cx={cx} cy={cy} r={32} fill={DIAGRAM_COLORS[0]} fillOpacity={0.2} stroke={DIAGRAM_COLORS[0]} strokeWidth={2} />
          <text x={cx} y={cy + 4} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "12px", fill: COLORS.textPrimary, fontWeight: 600 }}>{root.label}</text>
        </>
      )
    }

    // ─── Tree ───
    if (data.diagramType === "tree") {
      if (!nodes.length) return null
      const children = new Map<string, string[]>()
      const hasParent = new Set<string>()
      edges.forEach((e) => {
        if (!children.has(e.from)) children.set(e.from, [])
        children.get(e.from)!.push(e.to)
        hasParent.add(e.to)
      })
      const roots = nodes.filter((n) => !hasParent.has(n.id))
      if (!roots.length) roots.push(nodes[0])
      const positions = new Map<string, { x: number; y: number }>()
      const levels: string[][] = []
      const visited = new Set<string>()
      let queue = roots.map((r) => r.id)
      while (queue.length > 0) {
        const level: string[] = []
        const next: string[] = []
        for (const id of queue) {
          if (visited.has(id)) continue
          visited.add(id)
          level.push(id)
          next.push(...(children.get(id) ?? []))
        }
        if (level.length > 0) levels.push(level)
        queue = next
      }
      const padY = 30, padX = 40
      const levelH = levels.length > 1 ? (height - padY * 2) / (levels.length - 1) : 0
      levels.forEach((level, li) => {
        const w = width - padX * 2
        const step = level.length > 1 ? w / (level.length - 1) : 0
        level.forEach((id, ni) => {
          positions.set(id, { x: padX + (level.length > 1 ? ni * step : w / 2), y: padY + li * levelH })
        })
      })
      const nodeMap = new Map(nodes.map((n) => [n.id, n]))
      return (
        <>
          {edges.map((e, i) => {
            const from = positions.get(e.from), to = positions.get(e.to)
            if (!from || !to) return null
            return <line key={`te-${i}`} x1={from.x} y1={from.y + 14} x2={to.x} y2={to.y - 14} stroke={COLORS.borderMedium} strokeWidth={1.5} />
          })}
          {Array.from(positions.entries()).map(([id, pos]) => {
            const n = nodeMap.get(id)
            if (!n) return null
            const li = levels.findIndex((l) => l.includes(id))
            return (
              <g key={id}>
                <rect x={pos.x - 45} y={pos.y - 14} width={90} height={28} rx={6} fill={DIAGRAM_COLORS[li % DIAGRAM_COLORS.length]} fillOpacity={0.15} stroke={DIAGRAM_COLORS[li % DIAGRAM_COLORS.length]} strokeWidth={1.5} />
                <text x={pos.x} y={pos.y + 4} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textPrimary, fontWeight: 500 }}>{n.label}</text>
              </g>
            )
          })}
        </>
      )
    }

    // ─── Arc Diagram ───
    if (data.diagramType === "arc") {
      if (!nodes.length) return null
      const padX = 50
      const lineY = height * 0.7
      const step = nodes.length > 1 ? (width - padX * 2) / (nodes.length - 1) : 0
      const posMap = new Map<string, number>()
      nodes.forEach((n, i) => posMap.set(n.id, padX + i * step))
      return (
        <>
          <line x1={padX} y1={lineY} x2={width - padX} y2={lineY} stroke={COLORS.borderLight} strokeWidth={1} />
          {edges.map((e, i) => {
            const x1 = posMap.get(e.from), x2 = posMap.get(e.to)
            if (x1 == null || x2 == null) return null
            const mid = (x1 + x2) / 2
            const arcH = Math.abs(x2 - x1) * 0.4
            return <path key={`arc-${i}`} d={`M ${x1} ${lineY} Q ${mid} ${lineY - arcH}, ${x2} ${lineY}`} fill="none" stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={1.5} strokeOpacity={0.6} />
          })}
          {nodes.map((n, i) => (
            <g key={n.id}>
              <circle cx={padX + i * step} cy={lineY} r={5} fill={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} />
              <text x={padX + i * step} y={lineY + 18} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textPrimary }}>{n.label}</text>
            </g>
          ))}
        </>
      )
    }

    // ─── Network ───
    if (data.diagramType === "network") {
      if (!nodes.length) return null
      const cx = width / 2, cy = height / 2
      const r = Math.min(width, height) * 0.35
      const posMap = new Map<string, { x: number; y: number }>()
      nodes.forEach((n, i) => {
        const a = (Math.PI * 2 * i) / nodes.length - Math.PI / 2
        posMap.set(n.id, { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) })
      })
      return (
        <>
          {edges.map((e, i) => {
            const from = posMap.get(e.from), to = posMap.get(e.to)
            if (!from || !to) return null
            return <line key={`ne-${i}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={COLORS.borderMedium} strokeWidth={1} strokeOpacity={0.5} />
          })}
          {nodes.map((n, i) => {
            const pos = posMap.get(n.id)!
            return (
              <g key={n.id}>
                <circle cx={pos.x} cy={pos.y} r={18} fill={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} fillOpacity={0.2} stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={1.5} />
                <text x={pos.x} y={pos.y + 4} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textPrimary, fontWeight: 500 }}>{n.label}</text>
              </g>
            )
          })}
        </>
      )
    }

    // ─── Chord ───
    if (data.diagramType === "chord") {
      if (!nodes.length) return null
      const cx = width / 2, cy = height / 2
      const r = Math.min(width, height) * 0.32
      const innerR = r - 16
      const posMap = new Map<string, { x: number; y: number; a: number }>()
      nodes.forEach((n, i) => {
        const a = (Math.PI * 2 * i) / nodes.length - Math.PI / 2
        posMap.set(n.id, { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), a })
      })
      return (
        <>
          {edges.map((e, i) => {
            const from = posMap.get(e.from), to = posMap.get(e.to)
            if (!from || !to) return null
            const fx = cx + innerR * Math.cos(from.a), fy = cy + innerR * Math.sin(from.a)
            const tx = cx + innerR * Math.cos(to.a), ty = cy + innerR * Math.sin(to.a)
            return <path key={`ch-${i}`} d={`M ${fx} ${fy} Q ${cx} ${cy}, ${tx} ${ty}`} fill="none" stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={1.5} strokeOpacity={0.4} />
          })}
          {nodes.map((n, i) => {
            const pos = posMap.get(n.id)!
            return (
              <g key={n.id}>
                <circle cx={pos.x} cy={pos.y} r={14} fill={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} fillOpacity={0.2} stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={2} />
                <text x={pos.x} y={pos.y + 4} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "9px", fill: COLORS.textPrimary, fontWeight: 500 }}>{n.label}</text>
              </g>
            )
          })}
        </>
      )
    }

    // ─── Sankey ───
    if (data.diagramType === "sankey") {
      if (!nodes.length || !edges.length) return null
      const sources = new Set(edges.map((e) => e.from))
      const targets = new Set(edges.map((e) => e.to))
      const leftNodes = nodes.filter((n) => sources.has(n.id) && !targets.has(n.id))
      const rightNodes = nodes.filter((n) => targets.has(n.id) && !sources.has(n.id))
      const midNodes = nodes.filter((n) => sources.has(n.id) && targets.has(n.id))
      const left = leftNodes.length ? leftNodes : nodes.slice(0, Math.ceil(nodes.length / 2))
      const right = rightNodes.length ? rightNodes : nodes.slice(Math.ceil(nodes.length / 2))
      const padX = 80, padY = 20
      const leftStep = left.length > 1 ? (height - padY * 2) / (left.length - 1) : 0
      const rightStep = right.length > 1 ? (height - padY * 2) / (right.length - 1) : 0
      const posMap = new Map<string, { x: number; y: number }>()
      left.forEach((n, i) => posMap.set(n.id, { x: padX, y: padY + (left.length > 1 ? i * leftStep : (height - padY * 2) / 2) }))
      right.forEach((n, i) => posMap.set(n.id, { x: width - padX, y: padY + (right.length > 1 ? i * rightStep : (height - padY * 2) / 2) }))
      midNodes.forEach((n, i) => posMap.set(n.id, { x: width / 2, y: padY + (midNodes.length > 1 ? i * ((height - padY * 2) / (midNodes.length - 1)) : (height - padY * 2) / 2) }))
      const maxWeight = Math.max(1, ...edges.map((e) => e.weight ?? 1))
      return (
        <>
          {edges.map((e, i) => {
            const from = posMap.get(e.from), to = posMap.get(e.to)
            if (!from || !to) return null
            const strokeW = Math.max(2, ((e.weight ?? 1) / maxWeight) * 20)
            const midX = (from.x + to.x) / 2
            return <path key={`sk-${i}`} d={`M ${from.x} ${from.y} C ${midX} ${from.y}, ${midX} ${to.y}, ${to.x} ${to.y}`} fill="none" stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={strokeW} strokeOpacity={0.35} />
          })}
          {Array.from(posMap.entries()).map(([id, pos]) => {
            const n = nodes.find((nd) => nd.id === id)
            if (!n) return null
            return (
              <g key={id}>
                <circle cx={pos.x} cy={pos.y} r={10} fill={COLORS.accent} fillOpacity={0.2} stroke={COLORS.accent} strokeWidth={1.5} />
                <text x={pos.x} y={pos.y - 14} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textPrimary, fontWeight: 500 }}>{n.label}</text>
              </g>
            )
          })}
        </>
      )
    }

    // ─── Illustration ───
    if (data.diagramType === "illustration") {
      if (!nodes.length) return null
      const padX = 60, padY = 40
      const cols = Math.ceil(Math.sqrt(nodes.length))
      const rows = Math.ceil(nodes.length / cols)
      const cellW = (width - padX * 2) / cols
      const cellH = (height - padY * 2) / rows
      return (
        <>
          {nodes.map((n, i) => {
            const col = i % cols, row = Math.floor(i / cols)
            const x = padX + col * cellW + cellW / 2
            const y = padY + row * cellH + cellH / 2
            return (
              <g key={n.id}>
                <rect x={x - 40} y={y - 12} width={80} height={24} rx={4} fill={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} fillOpacity={0.12} stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={1} strokeDasharray="4,2" />
                <text x={x} y={y + 4} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textPrimary }}>{n.label}</text>
              </g>
            )
          })}
        </>
      )
    }

    // ─── Brainstorming ───
    if (data.diagramType === "brainstorming") {
      if (!nodes.length) return null
      const cx = width / 2, cy = height / 2
      const posMap = new Map<string, { x: number; y: number }>()
      nodes.forEach((n, i) => {
        const angle = (Math.PI * 2 * i) / nodes.length + (i * 0.3)
        const dist = Math.min(width, height) * (0.2 + (i % 3) * 0.08)
        posMap.set(n.id, { x: cx + dist * Math.cos(angle), y: cy + dist * Math.sin(angle) })
      })
      return (
        <>
          {edges.map((e, i) => {
            const from = posMap.get(e.from), to = posMap.get(e.to)
            if (!from || !to) return null
            return <line key={`be-${i}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={COLORS.borderMedium} strokeWidth={1} strokeOpacity={0.4} strokeDasharray="4,3" />
          })}
          {nodes.map((n, i) => {
            const pos = posMap.get(n.id)!
            return (
              <g key={n.id}>
                <ellipse cx={pos.x} cy={pos.y} rx={40} ry={16} fill={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} fillOpacity={0.12} stroke={DIAGRAM_COLORS[i % DIAGRAM_COLORS.length]} strokeWidth={1} />
                <text x={pos.x} y={pos.y + 4} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textPrimary, fontWeight: 500 }}>{n.label}</text>
              </g>
            )
          })}
        </>
      )
    }

    return null
  }

  const svgContent = renderDiagram()
  if (!svgContent) return null

  return (
    <div style={{ overflowX: "auto", margin }}>
      {data.title && (
        <div style={{ marginBottom: "8px", fontFamily: FONTS.sans, fontSize: variant === "card" ? "13px" : "15px", fontWeight: 500, color: COLORS.textPrimary }}>{data.title}</div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          width: "100%",
          height: `${height}px`,
          display: "block",
          border: `1px solid ${COLORS.border}`,
          borderRadius: "10px",
          background: COLORS.hover,
        }}
      >
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={COLORS.borderMedium} />
          </marker>
        </defs>
        {svgContent}
      </svg>
      <div style={{ marginTop: "4px", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textDimmed }}>
        {data.interactive ? "Interactive " : ""}{formatDiagramType(data.diagramType)} diagram
      </div>
    </div>
  )
})
