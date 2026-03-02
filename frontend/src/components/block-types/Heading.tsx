"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { getVariantStyles } from "./variantStyles"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

type HeadingLevel = 1 | 2 | 3 | 4

interface HeadingBlockProps {
  level: HeadingLevel
  variant?: BlockVariant
  COLORS: ThemeColors
  children: React.ReactNode
  /** Optional ID for scroll target (e.g. from Table of Contents) */
  id?: string
}

/** Heading block — title (h1), section (h2), subsection (h3), subheading (h4). */
export const HeadingBlock = React.memo(function HeadingBlock({
  level,
  variant = "view",
  COLORS,
  children,
  id,
}: HeadingBlockProps) {
  const styles = getVariantStyles(COLORS)[variant]
  const isTextbook = variant === "textbook"
  const headingFont = isTextbook ? FONTS.serif : FONTS.sans

  const levelStyles: Record<HeadingLevel, React.CSSProperties> = {
    1: {
      fontFamily: headingFont,
      fontSize: isTextbook ? "28px" : variant === "view" ? "24px" : styles.h2.fontSize,
      fontWeight: 700,
      color: COLORS.textPrimary,
      margin: isTextbook ? "48px 0 16px" : variant === "view" ? "32px 0 12px" : styles.h2.margin,
      lineHeight: 1.3,
    },
    2: {
      fontFamily: headingFont,
      fontSize: styles.h2.fontSize,
      fontWeight: isTextbook ? 700 : 600,
      color: styles.h2.color,
      margin: styles.h2.margin,
      lineHeight: 1.35,
    },
    3: {
      fontFamily: isTextbook ? FONTS.serif : FONTS.sans,
      fontSize: styles.h3.fontSize,
      fontWeight: 600,
      color: styles.h3.color,
      margin: styles.h3.margin,
      lineHeight: 1.35,
    },
    4: {
      fontFamily: isTextbook ? FONTS.serif : FONTS.sans,
      fontSize: isTextbook ? "18px" : styles.h3.fontSize,
      fontWeight: 600,
      color: styles.h3.color,
      margin: styles.h3.margin,
      lineHeight: 1.35,
    },
  }

  const style = levelStyles[level]
  const common = { style, id }
  if (level === 1) return <h2 {...common}>{children}</h2>
  if (level === 2) return <h3 {...common}>{children}</h3>
  if (level === 3) return <h4 {...common}>{children}</h4>
  return <h4 {...common}>{children}</h4>
})
