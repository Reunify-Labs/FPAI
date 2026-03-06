"use client"

import { useEffect, useState } from "react"
import type { CSSProperties } from "react"
import { FONTS } from "@/lib/constants"
import { useIsDark, useThemeColors, useExp1 } from "@/context/ThemeContext"

export type AgentThinkingStatusPhase = "analyzing" | "planning" | "drafting" | "generating"

export interface AgentThinkingStatusProps {
  phase: AgentThinkingStatusPhase
  compact?: boolean
  showSkeleton?: boolean
  className?: string
  style?: CSSProperties
}

const PHASE_LABELS: Record<AgentThinkingStatusPhase, string> = {
  analyzing: "Agent is analyzing your prompt",
  planning: "Agent is planning the response",
  drafting: "Agent is drafting an answer",
  generating: "Agent is generating the final response",
}

function SkeletonLine({
  width,
  compact,
}: {
  width: string
  compact: boolean
}) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  return (
    <div
      aria-hidden="true"
      style={{
        width,
        height: compact ? "8px" : "10px",
        borderRadius: "999px",
        background: isDark
          ? "linear-gradient(90deg, rgba(255,255,255,0.07) 18%, rgba(255,255,255,0.14) 50%, rgba(255,255,255,0.07) 82%)"
          : "linear-gradient(90deg, rgba(0,0,0,0.06) 18%, rgba(0,0,0,0.12) 50%, rgba(0,0,0,0.06) 82%)",
        backgroundSize: "220% 100%",
        animation: "fpSkeletonShimmer 1.2s linear infinite",
        border: `1px solid ${COLORS.border}`,
      }}
    />
  )
}

export function useAgentThinkingPhase({
  active,
  hasStartedGenerating = false,
}: {
  active: boolean
  hasStartedGenerating?: boolean
}): AgentThinkingStatusPhase {
  const [phase, setPhase] = useState<AgentThinkingStatusPhase>("analyzing")

  useEffect(() => {
    const resetTimer = setTimeout(() => {
      if (!active) {
        setPhase("analyzing")
        return
      }
      if (hasStartedGenerating) {
        setPhase("generating")
        return
      }
      setPhase("analyzing")
    }, 0)

    const planningTimer = setTimeout(() => {
      if (!active || hasStartedGenerating) return
      setPhase((prev) => (prev === "analyzing" ? "planning" : prev))
    }, 1200)
    const draftingTimer = setTimeout(() => {
      if (!active || hasStartedGenerating) return
      setPhase((prev) => (prev === "analyzing" || prev === "planning" ? "drafting" : prev))
    }, 3500)

    return () => {
      clearTimeout(resetTimer)
      clearTimeout(planningTimer)
      clearTimeout(draftingTimer)
    }
  }, [active, hasStartedGenerating])

  return phase
}

export function AgentThinkingStatus({
  phase,
  compact = false,
  showSkeleton = true,
  className,
  style,
}: AgentThinkingStatusProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-busy="true"
      className={className}
      style={{
        border: `1px solid ${exp1.active ? "rgba(212,168,83,0.08)" : COLORS.border}`,
        borderRadius: exp1.active ? "16px" : (compact ? "10px" : "12px"),
        background: exp1.active ? "rgba(212,168,83,0.03)" : (isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)"),
        padding: compact ? "10px 12px" : "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: compact ? "6px" : "8px",
        transition: exp1.active ? `all 0.5s ${exp1.ease}` : "opacity 0.2s ease",
        ...(exp1.active ? {
          backdropFilter: exp1.glass,
          WebkitBackdropFilter: exp1.glass,
          animation: "exp1FadeIn 0.5s cubic-bezier(0.22,1,0.36,1) both",
          boxShadow: "0 0 24px rgba(212,168,83,0.04)",
        } : {}),
        ...style,
      }}
    >
      <span
        style={{
          fontFamily: FONTS.mono,
          fontSize: compact ? "10px" : "11px",
          color: COLORS.textTertiary,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
        }}
      >
        Agent is thinking
      </span>
      <span
        style={{
          fontFamily: FONTS.sans,
          fontSize: compact ? "12px" : "13px",
          color: COLORS.textSecondary,
          lineHeight: 1.5,
        }}
      >
        {PHASE_LABELS[phase]}
      </span>
      {showSkeleton && (
        <div style={{ display: "flex", flexDirection: "column", gap: compact ? "6px" : "8px", paddingTop: compact ? "2px" : "4px" }}>
          <SkeletonLine width={compact ? "94%" : "98%"} compact={compact} />
          <SkeletonLine width={compact ? "87%" : "92%"} compact={compact} />
          <SkeletonLine width={compact ? "72%" : "78%"} compact={compact} />
        </div>
      )}
    </div>
  )
}
