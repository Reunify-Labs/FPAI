"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { getVariantStyles } from "./variantStyles"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface ParagraphBlockProps {
  variant?: BlockVariant
  COLORS: ThemeColors
  children: React.ReactNode
}

/** Paragraph block — variable length text. Agent decides when to use 1–2 sentences vs full paragraph. */
export const ParagraphBlock = React.memo(function ParagraphBlock({
  variant = "view",
  COLORS,
  children,
}: ParagraphBlockProps) {
  const styles = getVariantStyles(COLORS)[variant]
  return (
    <p
      style={{
        fontFamily: FONTS.sans,
        fontSize: styles.p.fontSize,
        color: styles.p.color,
        margin: styles.p.margin,
        lineHeight: styles.p.lineHeight,
        wordBreak: "break-word",
        overflowWrap: "break-word",
      }}
    >
      {children}
    </p>
  )
})
