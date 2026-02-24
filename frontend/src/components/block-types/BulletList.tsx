"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { getVariantStyles } from "./variantStyles"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface BulletItem {
  text: string
  label?: string
}

interface BulletListBlockProps {
  items: BulletItem[]
  ordered?: boolean
  variant?: BlockVariant
  COLORS: ThemeColors
  renderItem: (text: string) => React.ReactNode
}

/** Bullet list or ordered steps. Agent decides bullet vs numbered. */
export const BulletListBlock = React.memo(function BulletListBlock({
  items,
  ordered = false,
  variant = "view",
  COLORS,
  renderItem,
}: BulletListBlockProps) {
  const styles = getVariantStyles(COLORS)[variant]
  const gap = variant === "card" ? "6px" : "8px"
  const margin = variant === "card" ? "2px 0" : ordered ? "3px 0" : "4px 0"

  return (
    <>
      {items.map((item, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            gap,
            margin,
            paddingLeft: "4px",
          }}
        >
          <span
            style={{
              color: COLORS.textTertiary,
              fontSize: styles.bullet.fontSize,
              lineHeight: styles.bullet.lineHeight,
              flexShrink: 0,
              ...(ordered && item.label && {
                minWidth: "24px",
                textAlign: "right",
              }),
            }}
          >
            {ordered && item.label ? item.label : "•"}
          </span>
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: styles.bullet.fontSize,
              color: styles.bullet.color,
              lineHeight: styles.bullet.lineHeight,
            }}
          >
            {renderItem(item.text)}
          </span>
        </div>
      ))}
    </>
  )
})
