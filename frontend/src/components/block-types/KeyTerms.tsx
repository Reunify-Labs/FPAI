"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { KeyTermItem } from "@/types/block"

interface KeyTermsBlockProps {
  terms: KeyTermItem[]
  variant?: BlockVariant
  COLORS: ThemeColors
  renderDefinition?: (text: string) => React.ReactNode
}

/** Key terms — check understanding. Main block basic structure. */
export const KeyTermsBlock = React.memo(function KeyTermsBlock({
  terms,
  variant = "view",
  COLORS,
  renderDefinition,
}: KeyTermsBlockProps) {
  const margin = variant === "card" ? "12px 0" : "24px 0"
  const fontSize = variant === "card" ? "12px" : "15px"

  return (
    <div style={{ margin }}>
      <h4
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "card" ? "13px" : "16px",
          fontWeight: 600,
          color: COLORS.textPrimary,
          margin: "0 0 12px",
        }}
      >
        Key Terms
      </h4>
      <dl
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          margin: 0,
        }}
      >
        {terms.map((item, i) => (
          <div key={i}>
            <dt
              style={{
                fontFamily: FONTS.sans,
                fontSize,
                fontWeight: 600,
                color: COLORS.textPrimary,
                marginBottom: "4px",
              }}
            >
              {item.term}
            </dt>
            <dd
              style={{
                fontFamily: FONTS.sans,
                fontSize,
                color: COLORS.textSecondary,
                margin: 0,
                marginLeft: "0",
                lineHeight: 1.5,
              }}
            >
              {renderDefinition ? renderDefinition(item.definition) : item.definition}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
})
