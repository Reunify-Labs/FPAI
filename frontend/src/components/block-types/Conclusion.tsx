"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface ConclusionBlockProps {
  title?: string
  content: string
  keyTakeaways?: string[]
  variant?: BlockVariant
  COLORS: ThemeColors
  renderContent?: (text: string) => React.ReactNode
}

/** Conclusion / Summary block — accent-bordered summary with optional takeaways. */
export const ConclusionBlock = React.memo(function ConclusionBlock({
  title = "Conclusion",
  content,
  keyTakeaways,
  variant = "view",
  COLORS,
  renderContent,
}: ConclusionBlockProps) {
  const margin = variant === "card" ? "8px 0" : "20px 0"
  const fontSize = variant === "card" ? "12px" : "15px"
  const padding = variant === "card" ? "12px 14px" : "20px 24px"

  return (
    <div
      style={{
        margin,
        padding,
        borderLeft: `3px solid ${COLORS.accent}`,
        background: "rgba(196,117,0,0.04)",
        borderRadius: "0 10px 10px 0",
      }}
    >
      <h4
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "card" ? "13px" : "16px",
          fontWeight: 600,
          color: COLORS.textPrimary,
          margin: "0 0 10px",
        }}
      >
        {title}
      </h4>
      <p
        style={{
          fontFamily: FONTS.sans,
          fontSize,
          color: COLORS.textSecondary,
          lineHeight: 1.7,
          margin: 0,
        }}
      >
        {renderContent ? renderContent(content) : content}
      </p>
      {keyTakeaways && keyTakeaways.length > 0 && (
        <ul
          style={{
            margin: "12px 0 0",
            padding: "0 0 0 20px",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          {keyTakeaways.map((item, i) => (
            <li
              key={i}
              style={{
                fontFamily: FONTS.sans,
                fontSize: variant === "card" ? "11px" : "14px",
                color: COLORS.textSecondary,
                lineHeight: 1.6,
              }}
            >
              {renderContent ? renderContent(item) : item}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
})
