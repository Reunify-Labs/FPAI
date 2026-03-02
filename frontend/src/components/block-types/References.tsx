"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { ReferenceItem } from "@/types/block"

interface ReferencesBlockProps {
  items: ReferenceItem[]
  variant?: BlockVariant
  COLORS: ThemeColors
  /** ID for scroll target from inline citations [1] */
  id?: string
}

/** References section — end of section/block. OpenAI-style. */
export const ReferencesBlock = React.memo(function ReferencesBlock({
  items,
  variant = "view",
  COLORS,
  id = "references",
}: ReferencesBlockProps) {
  const margin = variant === "card" ? "12px 0" : "24px 0"
  const fontSize = variant === "card" ? "11px" : "14px"

  return (
    <nav id={id} style={{ margin }} aria-label="References">
      <h4
        style={{
          fontFamily: FONTS.sans,
          fontSize: variant === "card" ? "12px" : "16px",
          fontWeight: 600,
          color: COLORS.textPrimary,
          margin: "0 0 12px",
        }}
      >
        References
      </h4>
      <ol
        style={{
          listStyle: "none",
          padding: 0,
          margin: 0,
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        {items.map((ref) => (
          <li key={ref.id} id={ref.id}>
            {ref.url ? (
              <a
                href={ref.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontFamily: FONTS.sans,
                  fontSize,
                  color: COLORS.accent,
                  textDecoration: "none",
                  lineHeight: 1.5,
                }}
              >
                {ref.label && (
                  <span style={{ color: COLORS.textTertiary, marginRight: "6px" }}>{ref.label}.</span>
                )}
                {ref.text}
              </a>
            ) : (
              <span
                style={{
                  fontFamily: FONTS.sans,
                  fontSize,
                  color: COLORS.textSecondary,
                  lineHeight: 1.5,
                }}
              >
                {ref.label && (
                  <span style={{ color: COLORS.textTertiary, marginRight: "6px" }}>{ref.label}.</span>
                )}
                {ref.text}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
})
