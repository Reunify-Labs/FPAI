"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { SimulationConfig } from "@/types/block"

interface SimulationBlockProps {
  config: SimulationConfig
  variant?: BlockVariant
  COLORS: ThemeColors
}

const SIM_COLORS = ["#C47500", "#4F8EF7", "#3CB179", "#D86C6C", "#8A63D2", "#1EA7A8"]

function getSimHeight(variant: BlockVariant): number {
  if (variant === "textbook") return 320
  if (variant === "card") return 200
  return 280
}

/** Simulation block — renders a visual simulation canvas with parameters. */
export const SimulationBlock = React.memo(function SimulationBlock({
  config,
  variant = "view",
  COLORS,
}: SimulationBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const width = 720
  const height = getSimHeight(variant)
  const params = config.parameters ?? []
  const is3D = config.simulationType === "3d"
  const canvasW = width - 160
  const canvasH = height - 40
  const canvasX = 20
  const canvasY = 20

  const renderCanvas = (): React.ReactNode => {
    if (is3D) {
      // 3D perspective grid + floating objects
      const cx = canvasX + canvasW / 2
      const cy = canvasY + canvasH / 2
      const gridLines: React.ReactNode[] = []
      // Floor grid (perspective)
      const floorY = canvasY + canvasH * 0.75
      const vanishX = cx, vanishY = canvasY + canvasH * 0.15
      for (let i = 0; i <= 8; i++) {
        const t = i / 8
        const x = canvasX + t * canvasW
        gridLines.push(<line key={`vl-${i}`} x1={x} y1={floorY} x2={vanishX + (x - vanishX) * 0.3} y2={vanishY + (floorY - vanishY) * 0.3} stroke={COLORS.borderLight} strokeWidth={0.5} strokeOpacity={0.4} />)
      }
      for (let i = 0; i <= 6; i++) {
        const t = i / 6
        const y = floorY - (floorY - vanishY) * t * 0.7
        const spread = 1 - t * 0.6
        gridLines.push(<line key={`hl-${i}`} x1={cx - canvasW * 0.5 * spread} y1={y} x2={cx + canvasW * 0.5 * spread} y2={y} stroke={COLORS.borderLight} strokeWidth={0.5} strokeOpacity={0.3} />)
      }
      // 3D objects (cubes/spheres)
      const objects = [
        { x: cx - 80, y: cy + 20, size: 30, color: SIM_COLORS[0] },
        { x: cx + 60, y: cy - 10, size: 24, color: SIM_COLORS[1] },
        { x: cx - 20, y: cy - 40, size: 20, color: SIM_COLORS[2] },
        { x: cx + 120, y: cy + 40, size: 18, color: SIM_COLORS[3] },
      ]
      return (
        <>
          {gridLines}
          {objects.map((obj, i) => (
            <g key={`obj-${i}`}>
              <ellipse cx={obj.x} cy={obj.y + obj.size * 0.8} rx={obj.size * 0.7} ry={obj.size * 0.15} fill="rgba(0,0,0,0.15)" />
              <circle cx={obj.x} cy={obj.y} r={obj.size} fill={obj.color} fillOpacity={0.3} stroke={obj.color} strokeWidth={1.5} />
              <circle cx={obj.x - obj.size * 0.25} cy={obj.y - obj.size * 0.25} r={obj.size * 0.15} fill="rgba(255,255,255,0.3)" />
            </g>
          ))}
          {/* Axes */}
          <line x1={canvasX + 30} y1={floorY} x2={canvasX + 30} y2={floorY - 60} stroke={SIM_COLORS[2]} strokeWidth={1.5} />
          <line x1={canvasX + 30} y1={floorY} x2={canvasX + 80} y2={floorY} stroke={SIM_COLORS[0]} strokeWidth={1.5} />
          <line x1={canvasX + 30} y1={floorY} x2={canvasX + 10} y2={floorY - 30} stroke={SIM_COLORS[1]} strokeWidth={1.5} />
          <text x={canvasX + 30} y={floorY - 64} textAnchor="middle" style={{ fontFamily: FONTS.mono, fontSize: "9px", fill: SIM_COLORS[2] }}>Y</text>
          <text x={canvasX + 84} y={floorY + 4} textAnchor="start" style={{ fontFamily: FONTS.mono, fontSize: "9px", fill: SIM_COLORS[0] }}>X</text>
          <text x={canvasX + 4} y={floorY - 30} textAnchor="end" style={{ fontFamily: FONTS.mono, fontSize: "9px", fill: SIM_COLORS[1] }}>Z</text>
        </>
      )
    }

    // 2D simulation: grid with particles/nodes and force arrows
    const gridStep = 40
    const gridLines: React.ReactNode[] = []
    for (let x = canvasX; x <= canvasX + canvasW; x += gridStep) {
      gridLines.push(<line key={`vg-${x}`} x1={x} y1={canvasY} x2={x} y2={canvasY + canvasH} stroke={COLORS.borderLight} strokeWidth={0.5} strokeOpacity={0.3} />)
    }
    for (let y = canvasY; y <= canvasY + canvasH; y += gridStep) {
      gridLines.push(<line key={`hg-${y}`} x1={canvasX} y1={y} x2={canvasX + canvasW} y2={y} stroke={COLORS.borderLight} strokeWidth={0.5} strokeOpacity={0.3} />)
    }

    // Particles with motion trails
    const particles = [
      { x: canvasX + canvasW * 0.2, y: canvasY + canvasH * 0.3, vx: 30, vy: -15, color: SIM_COLORS[0], r: 8 },
      { x: canvasX + canvasW * 0.5, y: canvasY + canvasH * 0.5, vx: -20, vy: 25, color: SIM_COLORS[1], r: 10 },
      { x: canvasX + canvasW * 0.7, y: canvasY + canvasH * 0.4, vx: 15, vy: 20, color: SIM_COLORS[2], r: 6 },
      { x: canvasX + canvasW * 0.35, y: canvasY + canvasH * 0.7, vx: 25, vy: -10, color: SIM_COLORS[3], r: 7 },
      { x: canvasX + canvasW * 0.8, y: canvasY + canvasH * 0.65, vx: -15, vy: -20, color: SIM_COLORS[4], r: 9 },
    ]

    return (
      <>
        {gridLines}
        {/* Axes */}
        <line x1={canvasX} y1={canvasY + canvasH} x2={canvasX + canvasW} y2={canvasY + canvasH} stroke={COLORS.borderMedium} strokeWidth={1} />
        <line x1={canvasX} y1={canvasY} x2={canvasX} y2={canvasY + canvasH} stroke={COLORS.borderMedium} strokeWidth={1} />
        {/* Particles with velocity arrows */}
        {particles.map((p, i) => (
          <g key={`p-${i}`}>
            {/* Trail */}
            <line x1={p.x - p.vx * 1.5} y1={p.y - p.vy * 1.5} x2={p.x} y2={p.y} stroke={p.color} strokeWidth={1} strokeOpacity={0.2} strokeDasharray="3,3" />
            {/* Velocity arrow */}
            <line x1={p.x} y1={p.y} x2={p.x + p.vx} y2={p.y + p.vy} stroke={p.color} strokeWidth={1.5} strokeOpacity={0.7} markerEnd="url(#sim-arrow)" />
            {/* Particle */}
            <circle cx={p.x} cy={p.y} r={p.r} fill={p.color} fillOpacity={0.4} stroke={p.color} strokeWidth={1.5} />
          </g>
        ))}
        {/* Interaction lines between close particles */}
        <line x1={particles[0].x} y1={particles[0].y} x2={particles[3].x} y2={particles[3].y} stroke={COLORS.borderMedium} strokeWidth={0.5} strokeDasharray="4,4" strokeOpacity={0.3} />
        <line x1={particles[1].x} y1={particles[1].y} x2={particles[2].x} y2={particles[2].y} stroke={COLORS.borderMedium} strokeWidth={0.5} strokeDasharray="4,4" strokeOpacity={0.3} />
      </>
    )
  }

  return (
    <div style={{ overflowX: "auto", margin }}>
      {config.title && (
        <div style={{ marginBottom: "8px", fontFamily: FONTS.sans, fontSize: variant === "card" ? "13px" : "15px", fontWeight: 500, color: COLORS.textPrimary }}>
          {config.title}
        </div>
      )}
      {config.description && (
        <div style={{ marginBottom: "8px", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textSecondary, lineHeight: 1.5 }}>
          {config.description}
        </div>
      )}
      <div style={{ display: "flex", gap: "12px", alignItems: "stretch" }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{
            flex: 1,
            height: `${height}px`,
            display: "block",
            border: `1px solid ${COLORS.border}`,
            borderRadius: "10px",
            background: COLORS.hover,
          }}
        >
          <defs>
            <marker id="sim-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={COLORS.borderMedium} />
            </marker>
          </defs>
          {renderCanvas()}
        </svg>
        {/* Parameter panel */}
        {params.length > 0 && (
          <div style={{
            width: "140px",
            flexShrink: 0,
            padding: "12px",
            background: COLORS.hover,
            border: `1px solid ${COLORS.border}`,
            borderRadius: "10px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}>
            <span style={{ fontFamily: FONTS.mono, fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.08em", color: COLORS.textTertiary }}>Parameters</span>
            {params.map((param) => {
              const pct = param.min != null && param.max != null
                ? ((param.defaultValue - param.min) / (param.max - param.min)) * 100
                : 50
              return (
                <div key={param.name} style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                    <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.textSecondary }}>{param.name}</span>
                    <span style={{ fontFamily: FONTS.mono, fontSize: "10px", color: COLORS.accent }}>{param.defaultValue}</span>
                  </div>
                  <div style={{ height: "4px", borderRadius: "2px", background: COLORS.borderLight, position: "relative" }}>
                    <div style={{ height: "4px", borderRadius: "2px", background: COLORS.accent, width: `${pct}%`, opacity: 0.6 }} />
                    <div style={{ position: "absolute", top: "-3px", left: `${pct}%`, width: "10px", height: "10px", borderRadius: "50%", background: COLORS.accent, transform: "translateX(-50%)" }} />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <div style={{ marginTop: "4px", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textDimmed }}>
        {config.simulationType.toUpperCase()} simulation
      </div>
    </div>
  )
})
