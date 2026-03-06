"use client"

import { memo } from "react"
import { createPortal } from "react-dom"
import { useChat } from "@/context/ChatContext"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { CloseIcon } from "./Icons"
import { FONTS } from "@/lib/constants"
import { useExp1 } from "@/context/ThemeContext"
import type { ThemeColors } from "@/context/ThemeContext"

/* ——— Guide step data (static, never re-creates) ——— */
const STEPS = [
  {
    title: "Create a New Block",
    desc: "Start with any question or topic. This becomes your main block — the root of your knowledge tree.",
    iconPath: "M12 8v8M8 12h8",
    iconCircle: true,
  },
  {
    title: "Go Deeper with Subblocks",
    desc: "Click any concept within a block to create a subblock. Dive as deep as you need — each layer builds on the one above.",
    iconPaths: ["M12 2L2 7l10 5 10-5-10-5z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"],
  },
  {
    title: "Search & Revisit",
    desc: "Use Search to find any block across your history. Your understanding compounds over time.",
    iconCircle: true,
    iconCircleR: 8,
    iconCircleCx: 11,
    iconCircleCy: 11,
    iconPath: "M21 21l-4.35-4.35",
  },
  {
    title: "First-Principle Reasoning",
    desc: "Polaris Union reasons from fundamental truths — no surface-level answers. Every explanation is grounded and structured.",
    iconPaths: ["M12 20h9", "M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"],
  },
]

function StepIcon({ step, accent }: { step: (typeof STEPS)[number]; accent: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      {step.iconCircle && (
        <circle cx={step.iconCircleCx ?? 12} cy={step.iconCircleCy ?? 12} r={step.iconCircleR ?? 10} />
      )}
      {step.iconPath && <path d={step.iconPath} />}
      {step.iconPaths?.map((d, i) => <path key={i} d={d} />)}
    </svg>
  )
}

const GoldenGuideModal = memo(function GoldenGuideModal({ COLORS }: { COLORS: ThemeColors }) {
  const { closeGuide } = useChat()
  useEscapeKey(closeGuide)
  const exp1 = useExp1()

  const isDark = COLORS.textPrimary === "#FFFFFF"
  const backdropBg = isDark ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.4)"

  const content = (
    <>
      {/* Backdrop */}
      <div
        onClick={closeGuide}
        role="presentation"
        style={{
          position: "fixed",
          inset: 0,
          background: backdropBg,
          zIndex: 200,
          backdropFilter: exp1.active ? (exp1.glass || "blur(40px) saturate(1.6)") : "blur(4px)",
        }}
      />
      {/* Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Golden Guide"
        {...(exp1.active ? { "data-exp1-popup": "" } : {})}
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "520px",
          maxWidth: "90vw",
          maxHeight: "85vh",
          overflowY: "auto",
          background: COLORS.modalBg,
          border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.borderLight}`,
          borderRadius: exp1.active ? "20px" : "16px",
          padding: "36px 32px 32px",
          zIndex: 201,
          ...(exp1.active ? {
            backdropFilter: exp1.glass || "blur(40px) saturate(1.6)",
            transition: "all 0.5s cubic-bezier(0.22,1,0.36,1)",
            boxShadow: "0 8px 40px rgba(0,0,0,0.4), 0 0 1px rgba(212,168,83,0.1)",
            animation: "exp1FadeIn 0.5s cubic-bezier(0.22,1,0.36,1) both",
          } : {}),
        }}
      >
        {/* Close */}
        <button
          onClick={closeGuide}
          style={{
            position: "absolute",
            top: "16px",
            right: "16px",
            background: "none",
            border: "none",
            color: COLORS.textTertiary,
            cursor: "pointer",
            padding: "4px",
            display: "flex",
            transition: "color 0.2s",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = exp1.active ? "rgba(212,168,83,0.9)" : COLORS.textPrimary)}
          onMouseLeave={(e) => (e.currentTarget.style.color = COLORS.textTertiary)}
          aria-label="Close guide"
        >
          <CloseIcon />
        </button>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "8px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: COLORS.accentDim,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={COLORS.accent} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
            </svg>
          </div>
          <h2 style={{ fontFamily: FONTS.sans, fontSize: "22px", fontWeight: 600, color: COLORS.textPrimary, margin: 0 }}>
            Golden Guide
          </h2>
        </div>
        <p style={{ fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, margin: "0 0 28px", lineHeight: 1.5 }}>
          Learn how to use First Principle in a few simple steps.
        </p>

        {/* Steps */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          {STEPS.map((step, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                gap: "16px",
                padding: "16px",
                borderRadius: exp1.active ? "14px" : "12px",
                background: COLORS.hover,
                border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
                ...(exp1.active ? { transition: "all 0.5s cubic-bezier(0.22,1,0.36,1)" } : {}),
              }}
            >
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "10px",
                  background: COLORS.accentDim,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <StepIcon step={step} accent={COLORS.accent} />
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ fontFamily: FONTS.sans, fontSize: "15px", fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 4px" }}>
                  {step.title}
                </p>
                <p style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.iconDefault, margin: 0, lineHeight: 1.5 }}>
                  {step.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  )

  if (typeof document === "undefined") return null
  return createPortal(content, document.body)
})

export default GoldenGuideModal
