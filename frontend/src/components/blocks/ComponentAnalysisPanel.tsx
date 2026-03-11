"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { Markdownish } from "@/components/ui/RichText"
import type { ThemeColors } from "@/context/ThemeContext"
import { useExp1 } from "@/context/ThemeContext"

interface ComponentAnalysisPanelProps {
  isOpen: boolean
  loading: boolean
  error: string | null
  componentType?: string
  sourceBlockId?: string
  action?: string
  content?: string
  onClose: () => void
  COLORS: ThemeColors
}

export function ComponentAnalysisPanel({
  isOpen,
  loading,
  error,
  componentType,
  sourceBlockId,
  action,
  content,
  onClose,
  COLORS,
}: ComponentAnalysisPanelProps) {
  const exp1 = useExp1()
  return (
    <aside
      aria-label="Component analysis panel"
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        height: "100%",
        width: "min(460px, 85vw)",
        borderLeft: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
        background: exp1.active ? "rgba(14,14,20,0.9)" : COLORS.modalBg,
        transform: isOpen ? "translateX(0)" : "translateX(100%)",
        transition: exp1.active ? `transform 500ms ${exp1.ease}` : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        zIndex: 22,
        display: "flex",
        flexDirection: "column",
        pointerEvents: isOpen ? "auto" : "none",
        ...(exp1.active ? {
          backdropFilter: exp1.glass,
          WebkitBackdropFilter: exp1.glass,
          boxShadow: "-8px 0 40px rgba(0,0,0,0.3), 0 0 1px rgba(212,168,83,0.1)",
        } : {}),
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "14px 16px",
          borderBottom: `1px solid ${COLORS.border}`,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontFamily: FONTS.sans,
              fontSize: "14px",
              fontWeight: 700,
              color: COLORS.textPrimary,
              lineHeight: 1.25,
            }}
          >
            AI Component Analysis
          </div>
          <div
            style={{
              marginTop: "4px",
              fontFamily: FONTS.mono,
              fontSize: "10px",
              color: COLORS.textTertiary,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {componentType || "component"} · {action || "analyze"} · {sourceBlockId || "unknown block"}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close analysis panel"
          style={{
            border: `1px solid ${COLORS.border}`,
            background: "transparent",
            color: COLORS.textSecondary,
            borderRadius: "8px",
            padding: "6px 10px",
            cursor: "pointer",
            fontFamily: FONTS.sans,
            fontSize: "12px",
            fontWeight: 600,
          }}
        >
          Close
        </button>
      </div>

      <div
        data-fp-scrollbar
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          padding: "14px 16px 20px",
        }}
      >
        {loading ? (
          <p
            style={{
              margin: 0,
              fontFamily: FONTS.sans,
              fontSize: "14px",
              lineHeight: 1.7,
              color: COLORS.textSecondary,
            }}
          >
            Analyzing component...
          </p>
        ) : null}

        {!loading && error ? (
          <p
            style={{
              margin: 0,
              fontFamily: FONTS.sans,
              fontSize: "14px",
              lineHeight: 1.7,
              color: COLORS.danger,
            }}
          >
            {error}
          </p>
        ) : null}

        {!loading && !error && content ? <Markdownish content={content} variant="view" /> : null}
      </div>
    </aside>
  )
}

