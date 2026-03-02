"use client"

import React, { useState } from "react"
import type { BlockVariant } from "@/types/block-types"

interface VideoBlockProps {
  src: string
  variant?: BlockVariant
  onError?: () => void
  style?: React.CSSProperties
}

export const AsyncVideo = React.memo(function AsyncVideo({ src, style, onError, ...rest }: VideoBlockProps & React.VideoHTMLAttributes<HTMLVideoElement>) {
  const [attempts, setAttempts] = useState(0)
  const [isGenerating, setIsGenerating] = useState(
    src?.includes("animations/") || src?.includes("X-Amz-Signature") || src?.includes("_async")
  )

  return (
    <div style={{ position: "relative", width: "100%" }}>
      {isGenerating && (
        <div style={{
          height: "150px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(128, 128, 128, 0.1)",
          borderRadius: style?.borderRadius || "8px",
          margin: style?.margin || "8px 0"
        }}>
          <span style={{ fontSize: "14px", opacity: 0.7, fontFamily: "sans-serif" }}>
            Rendering video... (this may take a few minutes)
          </span>
        </div>
      )}
      <video
        key={`${src}-${attempts}`}
        src={src}
        style={{ ...style, display: isGenerating ? "none" : "block", width: "100%" }}
        onCanPlay={() => setIsGenerating(false)}
        onError={(e) => {
          // If it's an async background task, keep retrying for up to 10 minutes (120 * 5s)
          if ((src?.includes("animations/") || src?.includes("X-Amz-Signature") || src?.includes("_async")) && attempts < 120) {
            setTimeout(() => setAttempts(a => a + 1), 5000)
          } else {
            setIsGenerating(false)
            if (onError) onError()
          }
        }}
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
