"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { DiagramData } from "@/types/block"

interface DiagramBlockProps {
  data: DiagramData
  variant?: BlockVariant
  COLORS: ThemeColors
}

/** Format diagram type for display */
function formatDiagramType(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Diagram block — renders structured diagrams (timeline, flowchart, venn, etc.).
 *  Phase 1: structural placeholder showing type + metadata.
 *  Phase 2/3: Mermaid-based or custom SVG rendering per diagram type. */
export const DiagramBlock = React.memo(function DiagramBlock({
  data,
  variant = "view",
  COLORS,
}: DiagramBlockProps) {
  const margin = variant === "card" ? "8px 0" : "16px 0"
  const padding = variant === "card" ? "24px 16px" : "40px 24px"

  const nodeCount = data.nodes?.length ?? 0
  const edgeCount = data.edges?.length ?? 0
  const itemCount = data.items?.length ?? 0
  const setCount = data.sets?.length ?? 0

  const metaParts: string[] = []
  if (nodeCount > 0) metaParts.push(`${nodeCount} nodes`)
  if (edgeCount > 0) metaParts.push(`${edgeCount} edges`)
  if (itemCount > 0) metaParts.push(`${itemCount} items`)
  if (setCount > 0) metaParts.push(`${setCount} sets`)

  return (
    <div
      style={{
        margin,
        padding,
        background: "rgba(255,255,255,0.02)",
        border: `1px dashed ${COLORS.border}`,
        borderRadius: "12px",
        textAlign: "center",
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
        {data.interactive ? "Interactive " : ""}
        {formatDiagramType(data.diagramType)} Diagram
      </span>
      {data.title && (
        <p
          style={{
            fontFamily: FONTS.sans,
            fontSize: variant === "card" ? "13px" : "16px",
            fontWeight: 500,
            color: COLORS.textPrimary,
            margin: "8px 0 0",
          }}
        >
          {data.title}
        </p>
      )}
      {metaParts.length > 0 && (
        <p
          style={{
            fontFamily: FONTS.sans,
            fontSize: "12px",
            color: COLORS.textTertiary,
            margin: "6px 0 0",
          }}
        >
          {metaParts.join(" · ")}
        </p>
      )}
      {data.mermaidCode && (
        <div
          style={{
            marginTop: "12px",
            padding: "8px 12px",
            background: "rgba(0,0,0,0.1)",
            borderRadius: "6px",
            textAlign: "left",
          }}
        >
          <pre
            style={{
              fontFamily: FONTS.mono,
              fontSize: "11px",
              color: COLORS.textSecondary,
              margin: 0,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {data.mermaidCode}
          </pre>
        </div>
      )}
    </div>
  )
})
