"use client"

import React, { useState, useCallback, useEffect } from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface ImageBlockProps {
  src: string
  alt?: string
  caption?: string
  variant?: BlockVariant
  COLORS: ThemeColors
  onAnalyze?: () => void
}

/** Image block — card style: image + title + "Open" link, with lightbox on click. */
export const ImageBlock = React.memo(function ImageBlock({
  src,
  alt = "",
  caption,
  variant = "view",
  COLORS,
  onAnalyze,
}: ImageBlockProps) {
  const [failed, setFailed] = useState(false)
  const [popupOpen, setPopupOpen] = useState(false)
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const isDark = (COLORS.bg ?? "#000").startsWith("#0") || (COLORS.bg ?? "#000") === "rgb(0,0,0)" || (COLORS.bg ?? "#000").includes("0A0A0A")
  const label = caption || alt || ""

  const closePopup = useCallback(() => setPopupOpen(false), [])
  useEffect(() => {
    if (!popupOpen) return
    const onEscape = (e: KeyboardEvent) => e.key === "Escape" && closePopup()
    const onScroll = () => closePopup()
    document.addEventListener("keydown", onEscape)
    document.addEventListener("scroll", onScroll, true)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onEscape)
      document.removeEventListener("scroll", onScroll, true)
      document.body.style.overflow = ""
    }
  }, [popupOpen, closePopup])

  if (failed) {
    return (
      <div style={{
        margin,
        borderRadius: "12px",
        background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
        border: `1px solid ${COLORS.border}`,
        overflow: "hidden",
      }}>
        <div style={{
          display: "flex", alignItems: "center", gap: "8px",
          padding: "10px 12px",
          borderBottom: `1px solid ${COLORS.border}`,
        }}>
          <span style={{ fontFamily: FONTS.mono, fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.05em", color: COLORS.textTertiary }}>
            IMAGE
          </span>
          {label && (
            <span style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textSecondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>
              {label}
            </span>
          )}
        </div>
        <div style={{ padding: "24px 12px", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary }}>
          Image failed to load
        </div>
      </div>
    )
  }

  return (
    <>
      <div style={{
        margin,
        borderRadius: "12px",
        background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
        border: `1px solid ${COLORS.border}`,
        overflow: "hidden",
      }}>
        {/* Header: type label + title + Open link */}
        <div style={{
          display: "flex", alignItems: "center", gap: "8px",
          padding: "10px 12px",
          borderBottom: `1px solid ${COLORS.border}`,
          background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
        }}>
          <span style={{ fontFamily: FONTS.mono, fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.05em", color: COLORS.textTertiary }}>
            IMAGE
          </span>
          {label && (
            <span style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textSecondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>
              {label}
            </span>
          )}
          <a
            href={src}
            target="_blank"
            rel="noreferrer"
            style={{ marginLeft: "auto", fontFamily: FONTS.sans, fontSize: "11px", color: COLORS.accent, textDecoration: "none", flexShrink: 0 }}
          >
            Open
          </a>
        </div>
        {/* Image body */}
        <div style={{ padding: "10px 12px" }}>
          <button
            type="button"
            onClick={() => setPopupOpen(true)}
            style={{ padding: 0, border: "none", background: "none", cursor: "pointer", display: "block", width: "100%", textAlign: "left" }}
            aria-label="View image full size"
          >
            <img
              src={src}
              alt={alt}
              onError={() => setFailed(true)}
              style={{ width: "100%", maxHeight: "420px", objectFit: "contain", borderRadius: "8px", display: "block", background: isDark ? "rgba(0,0,0,0.2)" : "rgba(0,0,0,0.05)" }}
              loading="lazy"
            />
          </button>
        </div>
      </div>

      {popupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          onClick={closePopup}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(0,0,0,0.9)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            cursor: "zoom-out",
          }}
        >
          <button
            type="button"
            onClick={closePopup}
            aria-label="Close"
            style={{
              position: "absolute",
              top: "16px",
              right: "16px",
              width: "40px",
              height: "40px",
              borderRadius: "50%",
              border: `1px solid ${COLORS.border}`,
              background: "rgba(255,255,255,0.1)",
              color: "#fff",
              fontSize: "20px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ×
          </button>
          <img
            src={src}
            alt={alt}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "100%",
              maxHeight: "90vh",
              objectFit: "contain",
              borderRadius: "8px",
              cursor: "default",
            }}
          />
        </div>
      )}
    </>
  )
})
