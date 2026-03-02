"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface TranslationBlockProps {
  original: string
  translated: string
  language?: string
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** Translation block — when user requests or topic requires. */
export const TranslationBlock = React.memo(function TranslationBlock({
  original,
  translated,
  language = "Translation",
  variant = "view",
  COLORS,
}: TranslationBlockProps) {
  const margin = variant === "card" ? "12px 0" : "20px 0"

  return (
    <div
      style={{
        margin,
        padding: variant === "card" ? "12px 16px" : "20px 24px",
        background: "rgba(255,255,255,0.02)",
        border: `1px solid ${COLORS.border}`,
        borderLeft: `4px solid ${COLORS.accent}`,
        borderRadius: "0 12px 12px 0",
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
        {language}
      </span>
      <p
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "card" ? "12px" : "15px",
          color: COLORS.textTertiary,
          margin: "6px 0 0",
          lineHeight: 1.5,
          fontStyle: "italic",
        }}
      >
        {original}
      </p>
      <p
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "card" ? "12px" : "15px",
          color: COLORS.textPrimary,
          margin: "8px 0 0",
          lineHeight: 1.5,
        }}
      >
        {translated}
      </p>
    </div>
  )
})
