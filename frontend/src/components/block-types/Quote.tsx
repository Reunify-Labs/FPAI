"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { getVariantStyles } from "./variantStyles"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface QuoteBlockProps {
  variant?: BlockVariant
  COLORS: ThemeColors
  children: React.ReactNode
}

/** Quote block — callout or sidebar quote. */
export const QuoteBlock = React.memo(function QuoteBlock({
  variant = "view",
  COLORS,
  children,
}: QuoteBlockProps) {
  const styles = getVariantStyles(COLORS)[variant]
  const isTextbook = variant === "textbook"

  return (
    <blockquote
      style={{
        margin: isTextbook ? "20px 0" : "10px 0",
        padding: isTextbook ? "12px 20px" : "8px 14px",
        borderLeft: `3px solid ${COLORS.accent}`,
        fontStyle: "italic",
        color: COLORS.textSecondary,
      }}
    >
      <p
        style={{
          fontFamily: FONTS.sans,
          fontSize: styles.p.fontSize,
          color: COLORS.textSecondary,
          margin: 0,
          lineHeight: styles.p.lineHeight,
        }}
      >
        {children}
      </p>
    </blockquote>
  )
})
