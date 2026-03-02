"use client"

import React, { useCallback } from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { TocItem } from "@/types/block"

interface TableOfContentsBlockProps {
  items: TocItem[]
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** Table of contents — main block basic structure. */
export const TableOfContentsBlock = React.memo(function TableOfContentsBlock({
  items,
  variant = "view",
  COLORS,
}: TableOfContentsBlockProps) {
  const handleClick = useCallback((id: string) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [])

  if (items.length < 2) return null

  return (
    <nav
      style={{
        margin: variant === "card" ? "12px 0" : "32px 0 48px",
        padding: variant === "card" ? "14px 18px" : "24px 28px",
        background: "rgba(255,255,255,0.03)",
        border: `1px solid ${COLORS.border}`,
        borderRadius: "14px",
      }}
    >
      <h3
        style={{
          fontFamily: FONTS.serif,
          fontSize: variant === "card" ? "14px" : "18px",
          fontWeight: 700,
          color: COLORS.textPrimary,
          margin: "0 0 16px",
          lineHeight: 1.4,
        }}
      >
        Table of Contents
      </h3>
      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: 0,
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => handleClick(item.id)}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "6px 12px",
                borderRadius: "8px",
                textAlign: "left",
                width: "100%",
                fontFamily: FONTS.sans,
                fontSize: variant === "card" ? "12px" : "15px",
                color: COLORS.textSecondary,
                lineHeight: 1.5,
                transition: "all 0.15s ease",
              }}
              onMouseOver={(e) => {
                e.currentTarget.style.background = "rgba(255,255,255,0.05)"
                e.currentTarget.style.color = COLORS.textPrimary
              }}
              onMouseOut={(e) => {
                e.currentTarget.style.background = "none"
                e.currentTarget.style.color = COLORS.textSecondary
              }}
            >
              {item.label && (
                <span
                  style={{
                    fontWeight: 700,
                    color: COLORS.accent,
                    marginRight: "8px",
                  }}
                >
                  {item.label}.
                </span>
              )}
              {item.title}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
})
