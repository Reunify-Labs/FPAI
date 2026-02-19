"use client"

import type { CSSProperties } from "react"
import type { ThemeColors } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"

type StatusTone = "neutral" | "warning" | "error" | "loading"

function getToneLabel(tone: StatusTone): string {
  if (tone === "loading") return "Loading"
  if (tone === "warning") return "Access"
  if (tone === "error") return "Error"
  return "Notice"
}

function getToneColor(colors: ThemeColors, tone: StatusTone): string {
  if (tone === "warning") return colors.accent
  if (tone === "error") return colors.danger
  if (tone === "loading") return colors.iconDefault
  return colors.textSecondary
}

function ToneGlyph({ tone, color }: { tone: StatusTone; color: string }) {
  if (tone === "loading") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round">
        <path d="M20 12a8 8 0 10-8 8" opacity={0.45} />
        <path d="M20 12a8 8 0 00-8-8" />
      </svg>
    )
  }

  if (tone === "error") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5" />
        <path d="M12 16h.01" />
      </svg>
    )
  }

  if (tone === "warning") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l10 18H2L12 3z" />
        <path d="M12 9v5" />
        <path d="M12 17h.01" />
      </svg>
    )
  }

  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 12h.01" />
      <path d="M12 8h.01" />
    </svg>
  )
}

interface RouteStatusSurfaceProps {
  colors: ThemeColors
  title: string
  message?: string
  detail?: string | null
  actionLabel?: string
  onAction?: () => void
  tone?: StatusTone
  shellStyle?: CSSProperties
  insetMode?: "overlay" | "inline"
}

export function RouteStatusSurface({
  colors,
  title,
  message,
  detail,
  actionLabel,
  onAction,
  tone = "neutral",
  shellStyle,
  insetMode = "overlay",
}: RouteStatusSurfaceProps) {
  const toneColor = getToneColor(colors, tone)
  const isDark = colors.textPrimary === "#FFFFFF"

  const baseShellStyle: CSSProperties =
    insetMode === "overlay"
      ? {
          position: "fixed",
          inset: 0,
          zIndex: 60,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          overflow: "hidden",
        }
      : {
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "28px",
          boxSizing: "border-box",
        }

  const surfaceBackground = isDark
    ? `radial-gradient(1100px 460px at 18% -10%, rgba(196,117,0,0.13), transparent 60%), radial-gradient(900px 360px at 100% 10%, rgba(255,255,255,0.06), transparent 62%), ${colors.bg}`
    : `radial-gradient(900px 360px at 20% -10%, rgba(196,117,0,0.15), transparent 60%), radial-gradient(900px 360px at 100% 10%, rgba(0,0,0,0.05), transparent 62%), ${colors.bg}`

  return (
    <div
      style={{
        ...baseShellStyle,
        background: surfaceBackground,
        ...shellStyle,
      }}
    >
      <div
        style={{
          width: "min(700px, 100%)",
          borderRadius: "18px",
          border: `1px solid ${isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.1)"}`,
          background: isDark
            ? "linear-gradient(165deg, rgba(22,22,22,0.92), rgba(10,10,10,0.9))"
            : "linear-gradient(165deg, rgba(255,255,255,0.93), rgba(247,247,247,0.9))",
          boxShadow: isDark
            ? "0 28px 80px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08)"
            : "0 18px 60px rgba(0,0,0,0.12), inset 0 1px 0 rgba(255,255,255,0.85)",
          padding: "24px",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            background: `linear-gradient(140deg, ${isDark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.65)"} 0%, transparent 55%)`,
          }}
        />

        <div style={{ position: "relative", zIndex: 1 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              borderRadius: "999px",
              border: `1px solid ${isDark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.14)"}`,
              background: isDark ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.68)",
              color: toneColor,
              padding: "6px 11px",
              marginBottom: "14px",
            }}
          >
            <ToneGlyph tone={tone} color={toneColor} />
            <span
              style={{
                fontFamily: FONTS.mono,
                fontSize: "11px",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                fontWeight: 600,
              }}
            >
              {getToneLabel(tone)}
            </span>
          </div>

          <h2
            style={{
              margin: "0 0 8px",
              fontFamily: FONTS.sans,
              fontSize: "26px",
              lineHeight: 1.2,
              color: colors.textPrimary,
              fontWeight: 600,
            }}
          >
            {title}
          </h2>

          {message ? (
            <p
              style={{
                margin: "0 0 10px",
                fontFamily: FONTS.sans,
                fontSize: "15px",
                lineHeight: 1.65,
                color: colors.textSecondary,
                maxWidth: "62ch",
              }}
            >
              {message}
            </p>
          ) : null}

          {detail ? (
            <p
              style={{
                margin: "0 0 18px",
                fontFamily: FONTS.sans,
                fontSize: "13px",
                lineHeight: 1.6,
                color: tone === "error" ? colors.danger : colors.textTertiary,
              }}
            >
              {detail}
            </p>
          ) : null}

          {actionLabel && onAction ? (
            <button
              onClick={onAction}
              style={{
                border: "none",
                borderRadius: "11px",
                background: colors.accent,
                color: "#fff",
                padding: "11px 16px",
                fontFamily: FONTS.mono,
                fontSize: "13px",
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                fontWeight: 600,
                cursor: "pointer",
                boxShadow: isDark ? "0 10px 24px rgba(196,117,0,0.35)" : "0 8px 20px rgba(196,117,0,0.25)",
              }}
            >
              {actionLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
