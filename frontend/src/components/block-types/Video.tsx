"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { BlockVariant } from "@/types/block-types"

interface VideoBlockProps {
  src: string
  variant?: BlockVariant
  onError?: () => void
  style?: React.CSSProperties
}

const RETRY_INTERVAL_MS = 5000
const MAX_ASYNC_RETRIES = 240 // up to 20 minutes

function isAsyncVideoSource(src: string): boolean {
  const lower = src.toLowerCase()
  return lower.includes("animations/") || lower.includes("x-amz-signature") || lower.includes("_async")
}

export const AsyncVideo = React.memo(function AsyncVideo({ src, style, onError, ...rest }: VideoBlockProps & React.VideoHTMLAttributes<HTMLVideoElement>) {
  const isAsyncSource = isAsyncVideoSource(src || "")
  const [attemptsBySrc, setAttemptsBySrc] = useState<Record<string, number>>({})
  const [readySrc, setReadySrc] = useState<string | null>(null)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const attempts = attemptsBySrc[src] ?? 0
  const isGenerating = isAsyncSource && readySrc !== src && failedSrc !== src

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  useEffect(() => clearRetryTimer(), [src, clearRetryTimer])

  useEffect(() => () => clearRetryTimer(), [clearRetryTimer])

  const scheduleRetry = useCallback(() => {
    clearRetryTimer()
    retryTimerRef.current = setTimeout(() => {
      setAttemptsBySrc((prev) => ({ ...prev, [src]: (prev[src] ?? 0) + 1 }))
      setFailedSrc((prev) => (prev === src ? null : prev))
    }, RETRY_INTERVAL_MS)
  }, [clearRetryTimer, src])

  const handlePlayable = useCallback(() => {
    clearRetryTimer()
    setReadySrc(src)
    setFailedSrc((prev) => (prev === src ? null : prev))
  }, [clearRetryTimer, src])

  const handleVideoError = useCallback(() => {
    if (isAsyncSource && attempts < MAX_ASYNC_RETRIES) {
      scheduleRetry()
      return
    }
    setFailedSrc(src)
    if (onError) onError()
  }, [attempts, isAsyncSource, onError, scheduleRetry, src])

  const renderSrc = useMemo(() => {
    if (!isAsyncSource) return src
    // Don't mutate signed URLs; changing query params invalidates signature.
    if (src.toLowerCase().includes("x-amz-signature")) return src
    const sep = src.includes("?") ? "&" : "?"
    return `${src}${sep}retry=${attempts}`
  }, [attempts, isAsyncSource, src])

  return (
    <div style={{ position: "relative", width: "100%", minHeight: isGenerating ? "240px" : undefined }}>
      {isGenerating && (
        <div style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(128, 128, 128, 0.1)",
          borderRadius: style?.borderRadius || "8px",
          zIndex: 1,
          pointerEvents: "none",
        }}>
          <span style={{ fontSize: "14px", opacity: 0.7, fontFamily: "sans-serif" }}>
            Rendering video... (this may take a few minutes)
          </span>
        </div>
      )}
      <video
        key={`${src}-${attempts}`}
        src={renderSrc}
        style={{ ...style, width: "100%", opacity: isGenerating ? 0.01 : 1, transition: "opacity 0.2s ease" }}
        preload="metadata"
        onLoadedMetadata={handlePlayable}
        onCanPlay={handlePlayable}
        onCanPlayThrough={handlePlayable}
        onPlaying={handlePlayable}
        onError={handleVideoError}
        {...rest}
      />
    </div>
  )
})

/** Video block — card style matching MediaPlaceholder: video + title + "Open" link. */
export const VideoBlock = React.memo(function VideoBlock({ src, variant = "view" }: VideoBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const isAnimation = src.includes("animations/") || src.includes("_async")
  const typeLabel = isAnimation ? "ANIMATION" : "VIDEO"
  const label = isAnimation ? "Generated animation" : ""
  /* Strip AWS query params from the "Open" link display URL */
  const openUrl = src

  return (
    <div style={{
      margin,
      borderRadius: "12px",
      background: "rgba(255,255,255,0.02)",
      border: "1px solid rgba(255,255,255,0.08)",
      overflow: "hidden",
    }}>
      {/* Header */}
      <div style={{
        display: "flex", alignItems: "center", gap: "8px",
        padding: "10px 12px",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(255,255,255,0.02)",
      }}>
        <span style={{ fontFamily: "var(--font-mono, monospace)", fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.05em", color: "rgba(255,255,255,0.4)" }}>
          {typeLabel}
        </span>
        {label && (
          <span style={{ fontFamily: "var(--font-sans, sans-serif)", fontSize: "12px", color: "rgba(255,255,255,0.6)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>
            {label}
          </span>
        )}
        <a
          href={openUrl}
          target="_blank"
          rel="noreferrer"
          style={{ marginLeft: "auto", fontFamily: "var(--font-sans, sans-serif)", fontSize: "11px", color: "#C47500", textDecoration: "none", flexShrink: 0 }}
        >
          Open
        </a>
      </div>
      {/* Video body */}
      <div style={{ padding: "10px 12px" }}>
        <AsyncVideo
          src={src}
          controls
          style={{ width: "100%", maxHeight: "420px", borderRadius: "8px", background: "rgba(0,0,0,0.3)" }}
        />
      </div>
    </div>
  )
})
