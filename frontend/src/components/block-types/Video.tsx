"use client"

import React from "react"
import type { BlockVariant } from "@/types/block-types"

interface VideoBlockProps {
  src: string
  variant?: BlockVariant
}

/** Video block — native video or animation (e.g. Manim). */
export const VideoBlock = React.memo(function VideoBlock({ src, variant = "view" }: VideoBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  return (
    <video
      src={src}
      controls
      style={{ maxWidth: "100%", borderRadius: "12px", margin }}
    />
  )
})
