"use client"

import React, { useMemo, useState } from "react"
import type { MediaItem } from "@/types/block"
import { FONTS } from "@/lib/constants"
import { useThemeColors, useIsDark, type ThemeColors } from "@/context/ThemeContext"
import { AsyncVideo } from "@/components/block-types/Video"

function toYouTubeEmbed(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.hostname.includes("youtu.be")) {
      const id = parsed.pathname.replace("/", "").trim()
      return id ? `https://www.youtube.com/embed/${id}` : null
    }
    if (parsed.hostname.includes("youtube.com")) {
      const id = parsed.searchParams.get("v")?.trim()
      return id ? `https://www.youtube.com/embed/${id}` : null
    }
  } catch {
    return null
  }
  return null
}

function isLikelyImageUrl(url: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg)(\?.*)?$/i.test(url)
}

function isLikelyVideoUrl(url: string): boolean {
  if (/\.(mp4|webm|ogg|mov|m4v)(\?.*)?$/i.test(url)) return true
  if (url.includes("animations/") || url.includes("X-Amz-Signature") || url.includes("_async")) return true
  return false
}

function MediaShell({
  typeLabel,
  label,
  source,
  COLORS,
  isDark,
  children,
}: {
  typeLabel: string
  label?: string
  source?: string
  COLORS: ThemeColors
  isDark: boolean
  children: React.ReactNode
}) {
  return (
    <div
      style={{
        borderRadius: "12px",
        background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
        border: `1px solid ${COLORS.border}`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          padding: "10px 12px",
          borderBottom: `1px solid ${COLORS.border}`,
          background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
        }}
      >
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: "10px",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            color: COLORS.textTertiary,
          }}
        >
          {typeLabel}
        </span>
        {label && (
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: "12px",
              color: COLORS.textSecondary,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </span>
        )}
        {source && (
          <a
            href={source}
            target="_blank"
            rel="noreferrer"
            style={{
              marginLeft: "auto",
              fontFamily: FONTS.sans,
              fontSize: "11px",
              color: COLORS.accent,
              textDecoration: "none",
            }}
          >
            Open
          </a>
        )}
      </div>
      <div style={{ padding: "10px 12px", overflow: "hidden", position: "relative" }}>{children}</div>
    </div>
  )
}

function FallbackCard({ item, COLORS, isDark }: { item: MediaItem; COLORS: ThemeColors; isDark: boolean }) {
  return (
    <MediaShell typeLabel={item.type} label={item.label} source={item.source} COLORS={COLORS} isDark={isDark}>
      <p
        style={{
          margin: 0,
          fontFamily: FONTS.sans,
          fontSize: "13px",
          lineHeight: 1.6,
          color: COLORS.textTertiary,
        }}
      >
        Media source is unavailable.
      </p>
    </MediaShell>
  )
}

export const MediaPlaceholder = React.memo(function MediaPlaceholder({
  item,
  onAnalyze,
}: {
  item: MediaItem
  onAnalyze?: (item: MediaItem) => void
}) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const [failed, setFailed] = useState(false)
  const source = item.source?.trim() || ""

  const embedUrl = useMemo(() => (source ? toYouTubeEmbed(source) : null), [source])
  const shouldRenderImage =
    !failed &&
    !!source &&
    (item.type === "image" || (item.type === "diagram" && isLikelyImageUrl(source)))
  const shouldRenderVideo =
    !failed &&
    !!source &&
    (item.type === "video" || item.type === "animation" || isLikelyVideoUrl(source))

  if (!source) return <FallbackCard item={item} COLORS={COLORS} isDark={isDark} />

  if (shouldRenderImage) {
    return (
      <MediaShell typeLabel={item.type} label={item.label} source={source} COLORS={COLORS} isDark={isDark}>
        {onAnalyze ? (
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
            <button
              type="button"
              onClick={() => onAnalyze(item)}
              style={{
                fontFamily: FONTS.sans,
                fontSize: "12px",
                fontWeight: 500,
                padding: "6px 10px",
                borderRadius: "6px",
                border: `1px solid ${COLORS.border}`,
                background: "rgba(255,255,255,0.04)",
                color: COLORS.accent,
                cursor: "pointer",
              }}
            >
              Analyze image
            </button>
          </div>
        ) : null}
        <img
          src={source}
          alt={item.label || "Generated image"}
          onError={() => setFailed(true)}
          style={{
            display: "block",
            margin: "0 auto",
            width: "auto",
            height: "auto",
            maxWidth: "100%",
            maxHeight: "min(420px, 60vh)",
            objectFit: "contain",
            borderRadius: "8px",
            background: isDark ? "rgba(0,0,0,0.2)" : "rgba(0,0,0,0.05)",
          }}
          loading="lazy"
        />
      </MediaShell>
    )
  }

  if (embedUrl) {
    return (
      <MediaShell typeLabel={item.type} label={item.label} source={source} COLORS={COLORS} isDark={isDark}>
        <div
          style={{
            position: "relative",
            width: "100%",
            paddingTop: "56.25%",
            borderRadius: "8px",
            overflow: "hidden",
            background: isDark ? "rgba(0,0,0,0.2)" : "rgba(0,0,0,0.05)",
          }}
        >
          <iframe
            src={embedUrl}
            title={item.label || "Embedded video"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              border: "none",
            }}
          />
        </div>
      </MediaShell>
    )
  }

  if (shouldRenderVideo) {
    return (
      <MediaShell typeLabel={item.type} label={item.label} source={source} COLORS={COLORS} isDark={isDark}>
        <AsyncVideo
          src={source}
          controls
          preload="metadata"
          onError={() => setFailed(true)}
          style={{
            width: "100%",
            maxHeight: "420px",
            borderRadius: "8px",
            background: isDark ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.08)",
          }}
        />
      </MediaShell>
    )
  }

  return <FallbackCard item={item} COLORS={COLORS} isDark={isDark} />
})
