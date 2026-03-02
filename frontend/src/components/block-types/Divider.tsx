"use client"

import React from "react"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface DividerBlockProps {
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** Horizontal rule / divider between sections. */
export const DividerBlock = React.memo(function DividerBlock({
  variant = "view",
  COLORS,
}: DividerBlockProps) {
  return (
    <hr
      style={{
        border: "none",
        borderTop: `1px solid ${COLORS.border}`,
        margin: variant === "view" ? "24px 0" : "12px 0",
      }}
    />
  )
})
