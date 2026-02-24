"use client"

import React, { useCallback, useState } from "react"
import { Highlight, themes } from "prism-react-renderer"
import { FONTS } from "@/lib/constants"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface CodeBlockProps {
  code: string
  language: string
  variant: BlockVariant
  COLORS: ThemeColors
}

const codeFontSizeMap: Record<BlockVariant, string> = {
  view: "13px",
  card: "11px",
  chat: "13px",
  textbook: "13.5px",
}

export const CodeBlock = React.memo(function CodeBlock({ code, language, variant, COLORS }: CodeBlockProps) {
  const isDark = useIsDark()
  const [copied, setCopied] = useState(false)
  const theme = isDark ? themes.vsDark : themes.vsLight
  const codeFontSize = codeFontSizeMap[variant]
  const lang = language?.trim() || "text"
  const trimmedCode = code.trim()

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(trimmedCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* Ignore */
    }
  }, [trimmedCode])

  return (
    <div style={{ position: "relative", margin: "10px 0" }}>
      <button
        onClick={handleCopy}
        aria-label={copied ? "Copied!" : "Copy code"}
        title={copied ? "Copied!" : "Copy code"}
        style={{
          position: "absolute",
          top: "8px",
          right: "8px",
          zIndex: 1,
          width: "32px",
          height: "32px",
          borderRadius: "6px",
          border: `1px solid ${COLORS.border}`,
          background: isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.9)",
          color: copied ? COLORS.accent : COLORS.textSecondary,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition: "background 0.15s, color 0.15s",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,1)"
          e.currentTarget.style.color = COLORS.textPrimary
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.9)"
          e.currentTarget.style.color = copied ? COLORS.accent : COLORS.textSecondary
        }}
      >
        {copied ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        )}
      </button>
      <Highlight theme={theme} code={trimmedCode} language={lang}>
        {({ className, style, tokens, getLineProps, getTokenProps }) => (
          <pre
            className={className}
            style={{
              ...style,
              margin: 0,
              padding: "14px 48px 14px 16px",
              borderRadius: "8px",
              overflow: "auto",
              fontSize: codeFontSize,
              fontFamily: FONTS.mono,
              lineHeight: 1.5,
              border: `1px solid ${COLORS.border}`,
              background: isDark ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.06)",
            }}
          >
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })}>
                {line.map((token, j) => (
                  <span key={j} {...getTokenProps({ token })} />
                ))}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  )
})
