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

/** Video block — native video or animation (e.g. Manim). */
export const VideoBlock = React.memo(function VideoBlock({ src, variant = "view" }: VideoBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  return (
    <AsyncVideo
      src={src}
      controls
      style={{ maxWidth: "100%", borderRadius: "12px", margin }}
    />
  )
})
