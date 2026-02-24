"use client"

import React, { useMemo } from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

function toYouTubeEmbedUrl(url: string): string | null {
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

interface YouTubeEmbedBlockProps {
  url: string
  title?: string
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** YouTube video embed. Topic-dependent; agent decides when to include. */
export const YouTubeEmbedBlock = React.memo(function YouTubeEmbedBlock({
  url,
  title,
  variant = "view",
  COLORS,
}: YouTubeEmbedBlockProps) {
  const embedUrl = useMemo(() => toYouTubeEmbedUrl(url), [url])
  const margin = variant === "card" ? "8px 0" : "16px 0"

  if (!embedUrl) {
    return (
      <div
        style={{
          padding: "24px",
          background: "rgba(128,128,128,0.1)",
          borderRadius: "12px",
          margin,
          fontFamily: FONTS.sans,
          fontSize: "13px",
          color: COLORS.textTertiary,
        }}
      >
        <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: COLORS.accent }}>
          {title || "Watch on YouTube"}
        </a>
      </div>
    )
  }

  return (
    <figure style={{ margin }}>
      <div
        style={{
          position: "relative",
          width: "100%",
          paddingTop: "56.25%",
          borderRadius: "12px",
          overflow: "hidden",
          background: "rgba(0,0,0,0.2)",
        }}
      >
        <iframe
          src={embedUrl}
          title={title || "YouTube video"}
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
      {title && (
        <figcaption
          style={{
            fontFamily: FONTS.sans,
            fontSize: "13px",
            color: COLORS.textTertiary,
            marginTop: "8px",
          }}
        >
          {title}
        </figcaption>
      )}
    </figure>
  )
})
