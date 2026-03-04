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

/** Interactive 2D/3D simulation playground — Phase 1 placeholder. */
export const SimulationBlock = React.memo(function SimulationBlock({
  config,
  variant = "view",
  COLORS,
}: SimulationBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const padding = variant === "card" ? "24px 16px" : "40px 24px"

  return (
    <div
      style={{
        margin,
        padding,
        background: "rgba(255,255,255,0.02)",
        border: `1px dashed ${COLORS.border}`,
        borderRadius: "12px",
        textAlign: "center",
      }}
    >
      <span
        style={{
          fontFamily: FONTS.mono,
          fontSize: "10px",
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: COLORS.textTertiary,
        }}
      >
        {config.simulationType.toUpperCase()} Simulation
      </span>
      {config.title && (
        <p
          style={{
            fontFamily: FONTS.sans,
            fontSize: variant === "card" ? "13px" : "16px",
            fontWeight: 500,
            color: COLORS.textPrimary,
            margin: "8px 0 0",
          }}
        >
          {config.title}
        </p>
      )}
      {config.description && (
        <p
          style={{
            fontFamily: FONTS.sans,
            fontSize: variant === "card" ? "11px" : "13px",
            color: COLORS.textSecondary,
            margin: "6px 0 0",
            lineHeight: 1.5,
          }}
        >
          {config.description}
        </p>
      )}
      {config.parameters && config.parameters.length > 0 && (
        <div style={{ marginTop: "16px", display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center" }}>
          {config.parameters.map((param) => (
            <span
              key={param.name}
              style={{
                fontFamily: FONTS.mono,
                fontSize: "11px",
                padding: "3px 8px",
                borderRadius: "4px",
                background: COLORS.accentDim,
                color: COLORS.accent,
              }}
            >
              {param.name}: {param.defaultValue}
            </span>
          ))}
        </div>
      )}
    </div>
  )
})
