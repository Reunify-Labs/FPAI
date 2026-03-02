"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface LearningObjectivesBlockProps {
  objectives: string[]
  variant?: BlockVariant
  COLORS: ThemeColors
  renderObjective?: (text: string) => React.ReactNode
}

/** Learning objectives — what the learner will gain. Main block basic structure. */
export const LearningObjectivesBlock = React.memo(function LearningObjectivesBlock({
  objectives,
  variant = "view",
  COLORS,
  renderObjective,
}: LearningObjectivesBlockProps) {
  const margin = variant === "card" ? "12px 0" : "24px 0"
  const fontSize = variant === "card" ? "12px" : "15px"

  return (
    <div
      style={{
        margin,
        padding: variant === "card" ? "12px 16px" : "20px 24px",
        background: "rgba(196,117,0,0.06)",
        border: `1px solid rgba(196,117,0,0.2)`,
        borderRadius: "12px",
      }}
    >
      <h4
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "card" ? "13px" : "16px",
          fontWeight: 600,
          color: COLORS.textPrimary,
          margin: "0 0 12px",
        }}
      >
        Learning Objectives
      </h4>
      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: 0,
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        {objectives.map((obj, i) => (
          <li
            key={i}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "10px",
              fontFamily: FONTS.sans,
              fontSize,
              color: COLORS.textSecondary,
              lineHeight: 1.5,
            }}
          >
            <span style={{ color: COLORS.accent, flexShrink: 0 }}>•</span>
            {renderObjective ? renderObjective(obj) : obj}
          </li>
        ))}
      </ul>
    </div>
  )
})
