"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { getVariantStyles } from "./variantStyles"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { ListStyle } from "@/types/block"

interface BulletItem {
  text: string
  label?: string
  children?: BulletItem[]
}

interface BulletListBlockProps {
  items: BulletItem[]
  ordered?: boolean
  listStyle?: ListStyle
  depth?: number
  variant?: BlockVariant
  COLORS: ThemeColors
  renderItem: (text: string) => React.ReactNode
}

/** Generate label for ordered list items based on style and index */
function generateLabel(style: ListStyle, index: number): string {
  switch (style) {
    case "number":
      return `${index + 1}.`
    case "alphabet":
      return `${String.fromCharCode(97 + (index % 26))}.`
    case "alphabet_upper":
      return `${String.fromCharCode(65 + (index % 26))}.`
    case "roman":
      return `${toRoman(index + 1).toLowerCase()}.`
    case "roman_upper":
      return `${toRoman(index + 1)}.`
    default:
      return "•"
  }
}

/** Convert number to Roman numeral */
function toRoman(num: number): string {
  const values = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1]
  const symbols = ["M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"]
  let result = ""
  let remaining = num
  for (let i = 0; i < values.length; i++) {
    while (remaining >= values[i]) {
      result += symbols[i]
      remaining -= values[i]
    }
  }
  return result
}

/** Bullet list or ordered steps. Agent decides bullet vs numbered + style. */
export const BulletListBlock = React.memo(function BulletListBlock({
  items,
  ordered = false,
  listStyle,
  depth = 0,
  variant = "view",
  COLORS,
  renderItem,
}: BulletListBlockProps) {
  const styles = getVariantStyles(COLORS)[variant]
  const gap = variant === "card" ? "6px" : "8px"
  const margin = variant === "card" ? "2px 0" : ordered ? "3px 0" : "4px 0"
  const indent = depth * 20

  const effectiveStyle: ListStyle = listStyle ?? (ordered ? "number" : "bullet")

  return (
    <>
      {items.map((item, i) => (
        <React.Fragment key={i}>
          <div
            style={{
              display: "flex",
              gap,
              margin,
              paddingLeft: `${4 + indent}px`,
            }}
          >
            <span
              style={{
                color: COLORS.textTertiary,
                fontSize: styles.bullet.fontSize,
                lineHeight: styles.bullet.lineHeight,
                flexShrink: 0,
                ...(effectiveStyle !== "bullet" && {
                  minWidth: "24px",
                  textAlign: "right",
                }),
              }}
            >
              {item.label || generateLabel(effectiveStyle, i)}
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
          {item.children && item.children.length > 0 && (
            <BulletListBlock
              items={item.children}
              ordered={effectiveStyle !== "bullet"}
              listStyle={effectiveStyle === "number" ? "alphabet" : effectiveStyle === "alphabet" ? "roman" : effectiveStyle}
              depth={depth + 1}
              variant={variant}
              COLORS={COLORS}
              renderItem={renderItem}
            />
          )}
        </React.Fragment>
      ))}
    </>
  )
})
