"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { sanitizeExternalUrl } from "@/lib/urlSanitizer"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { LinkEmbedData } from "@/types/block"

interface LinkEmbedBlockProps {
  data: LinkEmbedData
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** Link embed — card preview for generic URLs with title, description, and optional image. */
export const LinkEmbedBlock = React.memo(function LinkEmbedBlock({
  data,
  variant = "view",
  COLORS,
}: LinkEmbedBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const sanitizedUrl = sanitizeExternalUrl(data.url)

  let hostname = ""
  try {
    hostname = new URL(data.url).hostname.replace(/^www\./, "")
  } catch {
    hostname = data.url
  }

  return (
    <a
      href={sanitizedUrl ?? "#"}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        display: "flex",
        margin,
        padding: variant === "card" ? "10px 12px" : "14px 18px",
        background: "rgba(255,255,255,0.02)",
        border: `1px solid ${COLORS.border}`,
        borderRadius: "12px",
        textDecoration: "none",
        gap: "14px",
        alignItems: "center",
        cursor: "pointer",
        transition: "border-color 0.15s",
      }}
    >
      {data.image && (
        <img
          src={data.image}
          alt=""
          style={{
            width: variant === "card" ? "48px" : "64px",
            height: variant === "card" ? "48px" : "64px",
            objectFit: "cover",
            borderRadius: "8px",
            flexShrink: 0,
          }}
        />
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        {data.siteName && (
          <span
            style={{
              fontFamily: FONTS.mono,
              fontSize: "10px",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              color: COLORS.textTertiary,
            }}
          >
            {data.siteName}
          </span>
        )}
        <p
          style={{
            fontFamily: FONTS.sans,
            fontSize: variant === "card" ? "12px" : "14px",
            fontWeight: 500,
            color: COLORS.textPrimary,
            margin: "2px 0",
            lineHeight: 1.4,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {data.title || hostname}
        </p>
        {data.description && (
          <p
            style={{
              fontFamily: FONTS.sans,
              fontSize: variant === "card" ? "11px" : "13px",
              color: COLORS.textTertiary,
              margin: "2px 0 0",
              lineHeight: 1.4,
              overflow: "hidden",
              textOverflow: "ellipsis",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
            }}
          >
            {data.description}
          </p>
        )}
        <span
          style={{
            fontFamily: FONTS.sans,
            fontSize: "11px",
            color: COLORS.accent,
            marginTop: "4px",
            display: "inline-block",
          }}
        >
          {hostname}
        </span>
      </div>
    </a>
  )
})
