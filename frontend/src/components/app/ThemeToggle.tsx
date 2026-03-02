"use client"

import React from "react"
import { useTheme, useThemeColors, useIsDark, type ThemePreference } from "@/context/ThemeContext"
import { FONTS, EASE_OUT } from "@/lib/constants"

const THEME_OPTIONS: { key: ThemePreference; label: string; icon: React.ReactNode }[] = [
  {
    key: "dark",
    label: "Dark",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    ),
  },
  {
    key: "system",
    label: "System",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </svg>
    ),
  },
  {
    key: "light",
    label: "Light",
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="5" />
        <line x1="12" y1="1" x2="12" y2="3" />
        <line x1="12" y1="21" x2="12" y2="23" />
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
        <line x1="1" y1="12" x2="3" y2="12" />
        <line x1="21" y1="12" x2="23" y2="12" />
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
      </svg>
    ),
  },
]

/** Theme toggle — Dark / Light / System. Persists to localStorage. */
export function ThemeToggle() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const { preference, setPreference } = useTheme()
  const activeIdx = THEME_OPTIONS.findIndex((o) => o.key === preference)

  const TRACK_H = 36
  const PILL_PAD = 3
  const segmentCount = THEME_OPTIONS.length
  /* Pill width keeps left/right padding symmetric: so right segment doesn't overlap right margin */
  const pillWidthPct = `calc(${100 / segmentCount}% - ${PILL_PAD * 2}px)`
  const pillLeftPct = `calc(${(activeIdx * 100) / segmentCount}% + ${PILL_PAD}px)`

  const trackBg = isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)"
  const pillBg = isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)"

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        width: "100%",
        maxWidth: "320px",
        background: trackBg,
        borderRadius: "10px",
        padding: `${PILL_PAD}px`,
        border: `1px solid ${COLORS.border}`,
      }}
      role="radiogroup"
      aria-label="Theme"
    >
      <div
        style={{
          position: "absolute",
          top: `${PILL_PAD}px`,
          left: pillLeftPct,
          width: pillWidthPct,
          height: `${TRACK_H - PILL_PAD * 2}px`,
          borderRadius: "7px",
          background: pillBg,
          transition: `left 0.25s ${EASE_OUT}`,
          pointerEvents: "none",
        }}
      />
      {THEME_OPTIONS.map((opt) => {
        const isActive = preference === opt.key
        return (
          <button
            key={opt.key}
            role="radio"
            aria-checked={isActive}
            aria-label={opt.label}
            onClick={() => setPreference(opt.key)}
            style={{
              position: "relative",
              zIndex: 1,
              flex: 1,
              height: `${TRACK_H - PILL_PAD * 2}px`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              background: "transparent",
              border: "none",
              borderRadius: "7px",
              color: isActive ? COLORS.textPrimary : COLORS.textTertiary,
              cursor: "pointer",
              transition: "color 0.2s",
              padding: 0,
              fontFamily: FONTS.sans,
              fontSize: "13px",
              fontWeight: isActive ? 500 : 400,
            }}
          >
            <span style={{ display: "flex", flexShrink: 0 }}>{opt.icon}</span>
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
