"use client"

import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"

/**
 * Shown while the session page is loading (Suspense). Keeps TopBar + content area
 * so switching to a chat session never shows a black flash (ChatGPT-style).
 */
export function SessionRouteFallback() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const topBarGradient = isDark
    ? "linear-gradient(180deg, transparent 0%, rgba(255, 255, 255, 0.02) 50%, rgba(255, 255, 255, 0.08) 100%)"
    : "linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.02) 50%, rgba(0, 0, 0, 0.06) 100%)"

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", background: COLORS.bg }}>
      <header
        style={{
          height: "60px",
          flexShrink: 0,
          background: topBarGradient,
          display: "flex",
          alignItems: "center",
          padding: "0 20px",
        }}
      >
        <span style={{ fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
          Untitled
        </span>
      </header>
      <div style={{ flex: 1, minHeight: 0, background: COLORS.bg }} />
    </div>
  )
}
