"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { sanitizeExternalUrl } from "@/lib/urlSanitizer"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface SocialPostEmbedBlockProps {
  platform?: string
  url?: string
  content?: string
  author?: string
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** Social post embed — Twitter/X, etc. Topic-dependent. */
export const SocialPostEmbedBlock = React.memo(function SocialPostEmbedBlock({
  platform = "Social",
  url,
  content,
  author,
  variant = "view",
  COLORS,
}: SocialPostEmbedBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const safeUrl = sanitizeExternalUrl(url || "")

  return (
    <div
      style={{
        margin,
        padding: variant === "card" ? "14px 16px" : "20px 24px",
        background: "rgba(255,255,255,0.02)",
        border: `1px solid ${COLORS.border}`,
        borderRadius: "12px",
      }}
    >
      <span
        style={{
          fontFamily: FONTS.mono,
          fontSize: "10px",
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: COLORS.textTertiary,
        }}
      >
        {platform}
      </span>
      {author && (
        <p
          style={{
            fontFamily: FONTS.sans,
            fontSize: "13px",
            fontWeight: 600,
            color: COLORS.textPrimary,
            margin: "6px 0 0",
          }}
        >
          {author}
        </p>
      )}
      {content && (
        <p
          style={{
            fontFamily: FONTS.sans,
            fontSize: variant === "card" ? "12px" : "14px",
            color: COLORS.textSecondary,
            margin: "8px 0 0",
            lineHeight: 1.5,
          }}
        >
          {content}
        </p>
      )}
      {safeUrl && (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: "inline-block",
            marginTop: "10px",
            fontFamily: FONTS.sans,
            fontSize: "12px",
            color: COLORS.accent,
          }}
        >
          View original →
        </a>
      )}
    </div>
  )
})
