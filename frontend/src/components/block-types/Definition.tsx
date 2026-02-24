"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface DefinitionBlockProps {
  variant?: BlockVariant
  COLORS: ThemeColors
  children: React.ReactNode
}

/** Definition block — critical term definition. Textbook-style callout. */
export const DefinitionBlock = React.memo(function DefinitionBlock({
  variant = "view",
  COLORS,
  children,
}: DefinitionBlockProps) {
  return (
    <div
      style={{
        margin: variant === "textbook" ? "24px 0" : "16px 0",
        padding: variant === "textbook" ? "20px 24px" : "16px 20px",
        background: COLORS.accentDim,
        borderLeft: `4px solid ${COLORS.accent}`,
        borderRadius: "0 10px 10px 0",
      }}
    >
      <p
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "textbook" ? "15.5px" : "14px",
          color: COLORS.textPrimary,
          margin: 0,
          lineHeight: 1.7,
        }}
      >
        {children}
      </p>
    </div>
  )
})
