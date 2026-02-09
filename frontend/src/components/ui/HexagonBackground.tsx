"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export function HexagonBackground() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [grid, setGrid] = useState({ rows: 0, cols: 0, scale: 1 })

  const HEX_SIZE = 60
  const HEX_MARGIN = 2
  const GLOW = "rgba(196, 117, 0, 0.5)"
  const BORDER = "rgba(255, 255, 255, 0.06)"

  const updateGrid = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const scale = Math.max(1, Math.min(width, height) / 800)
    const s = HEX_SIZE * scale
    setGrid({
      rows: Math.ceil(height / (s * 0.86)) + 2,
      cols: Math.ceil(width / s) + 2,
      scale,
    })
  }, [])

  useEffect(() => {
    updateGrid()
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(updateGrid)
    ro.observe(el)
    return () => ro.disconnect()
  }, [updateGrid])

  const w = HEX_SIZE * grid.scale
  const h = HEX_SIZE * 1.15 * grid.scale
  const rowH = HEX_SIZE * 0.86 * grid.scale
  const m = HEX_MARGIN * grid.scale
  const clip = "polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)"

  return (
    <div
      ref={containerRef}
      style={{ position: "absolute", inset: 0, overflow: "hidden" }}
    >
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        {Array.from({ length: grid.rows }).map((_, ri) => (
          <div
            key={ri}
            style={{
              display: "flex",
              marginTop: ri === 0 ? -h * 0.25 : -rowH * 0.16,
              marginLeft:
                (ri % 2 === 1 ? -(w / 2) + m : m) - w * 0.1,
            }}
          >
            {Array.from({ length: grid.cols }).map((_, ci) => (
              <Hex key={`${ri}-${ci}`} w={w} h={h} m={m} clip={clip} glow={GLOW} border={BORDER} />
            ))}
          </div>
        ))}
      </div>

      {/* Vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse at center, transparent 0%, transparent 30%, rgba(0,0,0,0.85) 100%)",
        }}
      />
    </div>
  )
}

/* ——— Single hexagon cell ——— */
function Hex({
  w,
  h,
  m,
  clip,
  glow,
  border,
}: {
  w: number
  h: number
  m: number
  clip: string
  glow: string
  border: string
}) {
  const [hovered, setHovered] = useState(false)

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: "relative",
        flexShrink: 0,
        width: w,
        height: h,
        marginLeft: m,
        clipPath: clip,
        background: hovered ? glow : border,
        boxShadow: hovered ? `0 0 20px ${glow}` : "none",
        transition: hovered ? "none" : "background 1s ease-out, box-shadow 1s ease-out",
      }}
    >
      {/* Inner fill — slightly inset to show border */}
      <div
        style={{
          position: "absolute",
          inset: m,
          clipPath: clip,
          background: hovered ? "#0a0a0a" : "#000000",
          transition: hovered ? "none" : "background 0.5s ease-out",
        }}
      />
    </div>
  )
}
