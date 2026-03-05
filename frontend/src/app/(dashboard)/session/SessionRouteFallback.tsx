"use client"

import { useMemo } from "react"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"
import { readSessionCache } from "@/lib/sessionCache"
import { readLatestSessionUiCache, readSessionUiCache } from "@/lib/sessionUiCache"

function readRouteSessionId(): string {
  if (typeof window === "undefined") return ""
  try {
    return new URLSearchParams(window.location.search).get("id")?.trim() || ""
  } catch {
    return ""
  }
}

/**
 * Shown while the session page is loading (Suspense). Keeps TopBar + content area
 * so switching to a chat session never shows a black flash (ChatGPT-style).
 */
export function SessionRouteFallback() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const sessionId = useMemo(() => readRouteSessionId(), [])
  const cachedUi = useMemo(
    () => (sessionId ? readSessionUiCache(sessionId) : null),
    [sessionId],
  )
  const cachedSession = useMemo(
    () => (sessionId ? readSessionCache(sessionId) : null),
    [sessionId],
  )
  const latestUi = useMemo(
    () => (!cachedUi ? readLatestSessionUiCache() : null),
    [cachedUi],
  )
  const fallbackTitle = (
    cachedUi?.title
    || cachedSession?.question
    || latestUi?.entry.title
    || "Session"
  ).trim() || "Session"
  const fallbackDraft = cachedUi?.draft ?? latestUi?.entry.draft ?? ""
  const topBarGradient = isDark
    ? "linear-gradient(180deg, transparent 0%, rgba(255, 255, 255, 0.02) 50%, rgba(255, 255, 255, 0.08) 100%)"
    : "linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.02) 50%, rgba(0, 0, 0, 0.06) 100%)"

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", background: COLORS.bg, position: "relative" }}>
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
          {fallbackTitle}
        </span>
      </header>
      <div style={{ flex: 1, minHeight: 0, background: COLORS.bg }} />
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: "6px", pointerEvents: "none", zIndex: 10 }}>
        <div
          style={{
            width: "720px",
            maxWidth: "85vw",
            borderRadius: "24px",
            border: `1px solid ${COLORS.border}`,
            background: isDark ? "#0A0A0A" : COLORS.modalBg,
            padding: "18px 24px",
            minHeight: "64px",
            display: "flex",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: "16px",
              color: fallbackDraft.trim() ? COLORS.textPrimary : COLORS.textDimmed,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              width: "100%",
            }}
          >
            {fallbackDraft.trim() ? fallbackDraft : "Add to thread..."}
          </span>
        </div>
      </div>
    </div>
  )
}
