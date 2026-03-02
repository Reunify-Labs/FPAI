"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface InteractiveDiagramBlockProps {
  url?: string
  title?: string
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** Interactive diagram — Miro MCP placeholder. Topic-dependent. */
export const InteractiveDiagramBlock = React.memo(function InteractiveDiagramBlock({
  url,
  title = "Interactive diagram",
  variant = "view",
  COLORS,
}: InteractiveDiagramBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"

  return (
    <div
      style={{
        margin,
        padding: "32px 24px",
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
        Interactive Diagram
      </span>
      <p
        style={{
          fontFamily: FONTS.sans,
          fontSize: "14px",
          color: COLORS.textSecondary,
          margin: "8px 0 0",
        }}
      >
        {title} (Miro embed placeholder)
      </p>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: "inline-block",
            marginTop: "12px",
            fontFamily: FONTS.sans,
            fontSize: "13px",
            color: COLORS.accent,
          }}
        >
          Open in Miro →
        </a>
      )}
    </div>
  )
})
