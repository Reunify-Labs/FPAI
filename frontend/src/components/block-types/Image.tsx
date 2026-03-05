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

/** Image block — media + optional title/caption + popup/lightbox on click. */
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
      <figure style={{ margin }}>
        <div
          style={{
            padding: "24px",
            background: "rgba(128,128,128,0.1)",
            borderRadius: "12px",
            color: COLORS.textTertiary,
            fontFamily: FONTS.sans,
            fontSize: "13px",
          }}
        >
          Image failed to load
        </div>
        {caption && (
          <figcaption
            style={{
              fontFamily: FONTS.sans,
              fontSize: "13px",
              color: COLORS.textTertiary,
              marginTop: "6px",
              fontStyle: "italic",
            }}
          >
            {caption}
          </figcaption>
        )}
      </figure>
    )
  }

  return (
    <>
      <figure style={{ margin }}>
        {onAnalyze && variant !== "card" ? (
          <div style={{ marginBottom: "8px", display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={onAnalyze}
              style={{
                fontFamily: FONTS.sans,
                fontSize: "12px",
                fontWeight: 500,
                padding: "6px 12px",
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
        <button
          type="button"
          onClick={() => setPopupOpen(true)}
          style={{
            padding: 0,
            border: "none",
            background: "none",
            cursor: "pointer",
            display: "block",
            width: "100%",
            textAlign: "left",
          }}
          aria-label="View image full size"
        >
          <img
            src={src}
            alt={alt}
            onError={() => setFailed(true)}
            style={{ maxWidth: "100%", borderRadius: "12px", display: "block" }}
            loading="lazy"
          />
        </button>
        {(caption || alt) && (
          <figcaption
            style={{
              fontFamily: FONTS.sans,
              fontSize: "13px",
              color: COLORS.textTertiary,
              marginTop: "6px",
              fontStyle: "italic",
            }}
          >
            {caption || alt}
          </figcaption>
        )}
      </figure>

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
