"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface DateBlockProps {
  date: string
  format?: "short" | "long" | "relative"
  variant?: BlockVariant
  COLORS: ThemeColors
}

function formatDate(dateStr: string, fmt: "short" | "long" | "relative"): string {
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return dateStr

  if (fmt === "relative") {
    const now = new Date()
    const diff = now.getTime() - d.getTime()
    const days = Math.floor(diff / (1000 * 60 * 60 * 24))
    if (days === 0) return "Today"
    if (days === 1) return "Yesterday"
    if (days < 7) return `${days} days ago`
    if (days < 30) return `${Math.floor(days / 7)} weeks ago`
    if (days < 365) return `${Math.floor(days / 30)} months ago`
    return `${Math.floor(days / 365)} years ago`
  }

  if (fmt === "long") {
    return d.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })
  }

  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
}

/** Date display block — formatted date/time element. */
export const DateBlock = React.memo(function DateBlock({
  date,
  format = "long",
  variant = "view",
  COLORS,
}: DateBlockProps) {
  const fontSize = variant === "card" ? "11px" : "13px"

  return (
    <time
      dateTime={date}
      style={{
        display: "block",
        fontFamily: FONTS.sans,
        fontSize,
        color: COLORS.textTertiary,
        margin: variant === "card" ? "4px 0" : "8px 0",
        letterSpacing: "0.02em",
      }}
    >
      {formatDate(date, format)}
    </time>
  )
})
