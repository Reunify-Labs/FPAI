"use client"

import { useState } from "react"
import type { CSSProperties } from "react"
import { Sidebar } from "@/components/app/Sidebar"
import { useIsDark, useThemeColors } from "@/context/ThemeContext"
import { BlockChatInputBar } from "@/components/blocks/SessionView"

type SkeletonLineProps = {
  width?: string
  height?: number
  radius?: number
  style?: CSSProperties
}

export function SkeletonLine({ width = "100%", height = 12, radius = 8, style }: SkeletonLineProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()

  return (
    <div
      data-fp-skeleton="true"
      aria-hidden="true"
      style={{
        width,
        height: `${height}px`,
        borderRadius: `${radius}px`,
        background: isDark
          ? `linear-gradient(90deg, rgba(255,255,255,0.07) 18%, rgba(255,255,255,0.14) 50%, rgba(255,255,255,0.07) 82%)`
          : `linear-gradient(90deg, rgba(0,0,0,0.06) 18%, rgba(0,0,0,0.12) 50%, rgba(0,0,0,0.06) 82%)`,
        backgroundSize: "220% 100%",
        animation: "fpSkeletonShimmer 1.2s linear infinite",
        border: `1px solid ${COLORS.border}`,
        ...style,
      }}
    />
  )
}

/** Real input bar shown during session load — no loading animation, same UI as when loaded */
function SessionLoadingInputBar() {
  const [value, setValue] = useState("")
  const onSend = (_text: string, _files: unknown[]) => false // no-op until session is loaded
  return (
    <BlockChatInputBar
      value={value}
      onChange={setValue}
      onSend={onSend}
      placeholder="Ask a follow-up..."
    />
  )
}

export function SessionMainSkeleton({ insetMode = "inline", showHeader = true }: { insetMode?: "inline" | "overlay"; showHeader?: boolean }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()

  const shellStyle: CSSProperties =
    insetMode === "overlay"
      ? {
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: COLORS.bg,
        }
      : {
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: COLORS.bg,
        }

  /* Match SessionView layout: input fixed at bottom (absolute inset 0 flex-end) so it doesn’t move when switching to loaded state */
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      style={{ ...shellStyle, position: "relative" }}
    >
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          padding: "18px",
          overflow: "hidden",
        }}
      >
        {showHeader && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "16px",
              paddingBottom: "6px",
              borderBottom: `1px solid ${COLORS.border}`,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", width: "min(520px, 72%)" }}>
              <SkeletonLine width="42%" height={11} radius={999} />
              <SkeletonLine width="88%" height={18} radius={8} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <SkeletonLine width="74px" height={30} radius={999} />
              <SkeletonLine width="40px" height={30} radius={999} />
            </div>
          </div>
        )}

        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: "12px", overflow: "hidden" }}>
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={`session-skeleton-card-${idx}`}
              style={{
                border: `1px solid ${COLORS.border}`,
                borderRadius: "14px",
                padding: "14px",
                background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.01)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <SkeletonLine width={idx === 0 ? "48%" : "32%"} height={14} />
              <SkeletonLine width="96%" height={11} />
              <SkeletonLine width="88%" height={11} />
              <SkeletonLine width="66%" height={11} />
            </div>
          ))}
        </div>
      </div>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: "6px", pointerEvents: "none", zIndex: 10 }}>
        <div style={{ pointerEvents: "auto" }}>
          <SessionLoadingInputBar />
        </div>
      </div>
    </div>
  )
}

export function InlineSessionSkeleton() {
  return <SessionMainSkeleton insetMode="inline" />
}

export function SessionLoadingShell() {
  const COLORS = useThemeColors()

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        display: "flex",
        background: COLORS.bg,
      }}
    >
      <Sidebar />
      <main style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <SessionMainSkeleton insetMode="overlay" />
      </main>
    </div>
  )
}
