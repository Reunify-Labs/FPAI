"use client"

import React, { useState } from "react"
import type { MediaItem } from "@/types/block"
import { COLORS, FONTS } from "@/lib/constants"

/* ═══════════════════════════════════════════════════════════
 *  Media Placeholder Components
 *
 *  Since we have no real media assets yet, each type renders
 *  a styled placeholder card with an icon + label.
 *  These will later be replaced with real embeds/images.
 * ═══════════════════════════════════════════════════════════ */

/* ——— Shared placeholder shell ——— */
function PlaceholderShell({
  icon,
  label,
  typeLabel,
}: {
  icon: React.ReactNode
  label?: string
  typeLabel: string
}) {
  const [hovered, setHovered] = useState(false)

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "10px",
        padding: "12px 14px",
        borderRadius: "10px",
        background: hovered ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.02)",
        border: `1px solid ${hovered ? COLORS.borderLight : COLORS.border}`,
        transition: "all 0.2s ease",
        cursor: "default",
      }}
    >
      <div
        style={{
          width: "36px",
          height: "36px",
          borderRadius: "8px",
          background: "rgba(255,255,255,0.04)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p
          style={{
            fontFamily: FONTS.sans,
            fontSize: "12px",
            fontWeight: 500,
            color: COLORS.textTertiary,
            margin: 0,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
          }}
        >
          {typeLabel}
        </p>
        {label && (
          <p
            style={{
              fontFamily: FONTS.sans,
              fontSize: "13px",
              color: COLORS.textSecondary,
              margin: "2px 0 0",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </p>
        )}
      </div>
    </div>
  )
}

/* ——— Type-specific icons ——— */

function ImageIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={COLORS.textTertiary} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </svg>
  )
}

function VideoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={COLORS.textTertiary} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <polygon points="23 7 16 12 23 17 23 7" />
      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
    </svg>
  )
}

function DiagramIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={COLORS.textTertiary} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
    </svg>
  )
}

function AnimationIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={COLORS.textTertiary} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

const ICON_MAP: Record<string, React.FC> = {
  image: ImageIcon,
  video: VideoIcon,
  diagram: DiagramIcon,
  animation: AnimationIcon,
}

const LABEL_MAP: Record<string, string> = {
  image: "Image",
  video: "Video",
  diagram: "Diagram",
  animation: "Animation",
}

/* ——— Exported component ——— */

export const MediaPlaceholder = React.memo(function MediaPlaceholder({
  item,
}: {
  item: MediaItem
}) {
  const IconComponent = ICON_MAP[item.type] ?? ImageIcon
  const typeLabel = LABEL_MAP[item.type] ?? "Media"

  return (
    <PlaceholderShell
      icon={<IconComponent />}
      label={item.label}
      typeLabel={typeLabel}
    />
  )
})
