"use client"

import React, { useMemo } from "react"
import katex from "katex"
import { useThemeColors } from "@/context/ThemeContext"

function renderKatex(tex: string, displayMode: boolean): string | null {
  const input = tex.trim()
  if (!input) return null
  try {
    return katex.renderToString(input, {
      throwOnError: false,
      displayMode,
      strict: "ignore",
      output: "html",
    })
  } catch {
    return null
  }
}

interface MathBlockProps {
  tex: string
  displayMode: boolean
  fallbackColor: string
}

/** Renders LaTeX math. Uses dangerouslySetInnerHTML only for KaTeX output (sanitized by katex). */
export const MathBlock = React.memo(function MathBlock({ tex, displayMode, fallbackColor }: MathBlockProps) {
  const COLORS = useThemeColors()
  const html = useMemo(() => renderKatex(tex, displayMode), [tex, displayMode])
  if (!html) {
    return (
      <code
        style={{
          fontFamily: "monospace",
          fontSize: "12px",
          background: "rgba(128,128,128,0.12)",
          padding: "1px 5px",
          borderRadius: "3px",
          color: fallbackColor,
        }}
      >
        {tex}
      </code>
    )
  }
  return <span style={{ color: COLORS.textPrimary }} dangerouslySetInnerHTML={{ __html: html }} />
})
