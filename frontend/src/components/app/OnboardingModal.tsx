"use client"

import { useEffect, useMemo, useRef, useState, useCallback } from "react"
import { useIsDark, useThemeColors } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"
import type { UpdateUserMemoryInput } from "@/lib/api"
import {
  ONBOARDING_GOALS,
  ONBOARDING_GOAL_LABELS,
  ONBOARDING_ROLES,
  ONBOARDING_ROLE_LABELS,
  ONBOARDING_SOURCES,
  ONBOARDING_SOURCE_LABELS,
  ONBOARDING_TUTORIAL_SLIDES,
  type OnboardingGoal,
  type OnboardingRole,
  type OnboardingSource,
} from "@/lib/onboarding"

/* ═══════════════════════════════════════════════════════════
 *  OnboardingModal — 3-step immersive onboarding
 *
 *  Step 0: Welcome + Identity (name, nickname)
 *  Step 1: Personalize (goals, role, source, background)
 *  Step 2: Discover (3 video tutorial slides)
 *
 *  Design: Apple/Ive-inspired — generous whitespace, smooth
 *  crossfades, single CTA per step, accent color sparingly.
 * ═══════════════════════════════════════════════════════════ */

type OnboardingModalMode = "onboarding" | "tutorial"

interface OnboardingModalProps {
  initialMemory?: Record<string, unknown>
  submitting?: boolean
  errorMessage?: string | null
  onSubmit?: (payload: UpdateUserMemoryInput) => Promise<void>
  mode?: OnboardingModalMode
  open?: boolean
  onClose?: () => void
}

function readString(memory: Record<string, unknown>, key: string): string {
  const value = memory[key]
  return typeof value === "string" ? value : ""
}

function readGoals(memory: Record<string, unknown>): OnboardingGoal[] {
  const raw = memory.onboarding_goals
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => String(item || "").trim().toLowerCase())
    .filter((item): item is OnboardingGoal => ONBOARDING_GOALS.includes(item as OnboardingGoal))
}

function readSource(memory: Record<string, unknown>): OnboardingSource | "" {
  const raw = readString(memory, "discovery_source").toLowerCase()
  return ONBOARDING_SOURCES.includes(raw as OnboardingSource) ? (raw as OnboardingSource) : ""
}

function readRole(memory: Record<string, unknown>): OnboardingRole | "" {
  const raw = readString(memory, "user_role").toLowerCase()
  return ONBOARDING_ROLES.includes(raw as OnboardingRole) ? (raw as OnboardingRole) : ""
}

const TOTAL_STEPS = 3
const TOTAL_SLIDES = ONBOARDING_TUTORIAL_SLIDES.length

export default function OnboardingModal({
  initialMemory = {},
  submitting = false,
  errorMessage = null,
  onSubmit,
  mode = "onboarding",
  open = true,
  onClose,
}: OnboardingModalProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const panelRef = useRef<HTMLDivElement | null>(null)

  const isOnboarding = mode === "onboarding"

  const initial = useMemo(() => ({
    firstName: readString(initialMemory, "first_name"),
    lastName: readString(initialMemory, "last_name"),
    nickname: readString(initialMemory, "nickname"),
    goals: readGoals(initialMemory),
    source: readSource(initialMemory),
    sourceOther: readString(initialMemory, "discovery_source_other"),
    role: readRole(initialMemory),
    background: readString(initialMemory, "background_level"),
  }), [initialMemory])

  const [firstName, setFirstName] = useState(initial.firstName)
  const [lastName, setLastName] = useState(initial.lastName)
  const [nickname, setNickname] = useState(initial.nickname)
  const [goals, setGoals] = useState<OnboardingGoal[]>(initial.goals)
  const [source, setSource] = useState<OnboardingSource | "">(initial.source)
  const [sourceOther, setSourceOther] = useState(initial.sourceOther)
  const [role, setRole] = useState<OnboardingRole | "">(initial.role)
  const [background, setBackground] = useState(initial.background)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [step, setStep] = useState(isOnboarding ? 0 : 2)
  const [slide, setSlide] = useState(0)
  const [transitioning, setTransitioning] = useState(false)

  /* Focus trap */
  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    panel?.focus()
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !panel) return
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ),
      )
      if (!focusables.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    }
    document.addEventListener("keydown", trap)
    return () => document.removeEventListener("keydown", trap)
  }, [open])

  const clearError = useCallback(() => setFieldError(null), [])

  const animateStep = useCallback((next: number) => {
    setTransitioning(true)
    setTimeout(() => { setStep(next); setTransitioning(false) }, 200)
  }, [])

  const goNext = useCallback(() => {
    if (submitting) return
    if (isOnboarding && step === 0) {
      if (!firstName.trim()) { setFieldError("First name is required."); return }
      if (!lastName.trim()) { setFieldError("Last name is required."); return }
      clearError()
      animateStep(1)
    } else if (isOnboarding && step === 1) {
      if (!role) { setFieldError("Please select your role."); return }
      if (!goals.length) { setFieldError("Please select at least one goal."); return }
      if (!source) { setFieldError("Please tell us how you found us."); return }
      if (source === "others" && !sourceOther.trim()) { setFieldError("Please specify."); return }
      clearError()
      animateStep(2)
    }
  }, [submitting, isOnboarding, step, firstName, lastName, role, goals, source, sourceOther, clearError, animateStep])

  const goBack = useCallback(() => {
    if (submitting || step === 0) return
    clearError()
    animateStep(step - 1)
  }, [submitting, step, clearError, animateStep])

  const finish = useCallback(async () => {
    if (!onSubmit || submitting) return
    clearError()
    const trimmedBackground = background.trim()
    await onSubmit({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      nickname: nickname.trim(),
      preferred_name: nickname.trim() || firstName.trim(),
      onboarding_goals: goals,
      discovery_source: source,
      discovery_source_other: source === "others" ? sourceOther.trim() : "",
      user_role: role,
      ...(trimmedBackground ? { background_level: trimmedBackground } : {}),
      complete_onboarding: true,
    })
  }, [onSubmit, submitting, firstName, lastName, nickname, goals, source, sourceOther, role, background, clearError])

  const handleKey = useCallback(async (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName.toLowerCase()
    if (e.key === "Escape" && !isOnboarding) { onClose?.(); return }
    if (step === 2 || !isOnboarding) {
      if (e.key === "ArrowLeft" && tag !== "input" && tag !== "textarea") { e.preventDefault(); setSlide((p) => Math.max(0, p - 1)) }
      if (e.key === "ArrowRight" && tag !== "input" && tag !== "textarea") { e.preventDefault(); setSlide((p) => Math.min(TOTAL_SLIDES - 1, p + 1)) }
    }
    if (e.key === "Enter" && !e.shiftKey && tag !== "textarea") {
      e.preventDefault()
      if (step < 2) goNext()
      else await finish()
    }
  }, [isOnboarding, step, goNext, finish, onClose])

  if (!open) return null

  const accent = "#C47500"
  const accentBg = isDark ? "rgba(196,117,0,0.12)" : "rgba(196,117,0,0.08)"

  const chipStyle = (active: boolean): React.CSSProperties => ({
    borderRadius: "999px",
    border: active ? `1.5px solid ${accent}` : `1px solid ${isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.1)"}`,
    background: active ? accentBg : "transparent",
    color: active ? (isDark ? "#fff" : "#000") : COLORS.textSecondary,
    fontFamily: FONTS.sans,
    fontSize: "14px",
    fontWeight: active ? 600 : 400,
    padding: "10px 18px",
    cursor: submitting ? "not-allowed" : "pointer",
    transition: "all 250ms cubic-bezier(0.4, 0, 0.2, 1)",
    outline: "none",
  })

  const currentSlide = ONBOARDING_TUTORIAL_SLIDES[slide]

  /* ── Step renderers ── */

  const renderStep0 = () => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "48px", maxWidth: "440px", margin: "0 auto" }}>
      {/* Logo / brand mark */}
      <div style={{
        width: "72px", height: "72px", borderRadius: "20px",
        background: `linear-gradient(135deg, ${accent}, #E8A020)`,
        display: "flex", alignItems: "center", justifyContent: "center",
        boxShadow: `0 8px 32px ${accent}40`,
      }}>
        <span style={{ fontSize: "30px", fontWeight: 800, color: "#fff", fontFamily: FONTS.mono }}>FP</span>
      </div>

      <div style={{ textAlign: "center" }}>
        <h1 style={{
          margin: "0 0 16px", fontFamily: FONTS.sans, fontSize: "34px", fontWeight: 700,
          color: COLORS.textPrimary, lineHeight: 1.2, letterSpacing: "-0.02em",
        }}>
          Welcome to First Principle
        </h1>
        <p style={{
          margin: 0, fontFamily: FONTS.sans, fontSize: "17px", fontWeight: 400,
          color: COLORS.textSecondary, lineHeight: 1.65, maxWidth: "40ch", marginInline: "auto",
        }}>
          Learn anything from the ground up. We just need a few details to personalize your experience.
        </p>
      </div>

      {/* Name fields */}
      <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "20px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
          <input
            value={firstName}
            onChange={(e) => { setFirstName(e.target.value); clearError() }}
            placeholder="First name"
            aria-label="First name"
            style={inputStyle(COLORS, isDark)}
          />
          <input
            value={lastName}
            onChange={(e) => { setLastName(e.target.value); clearError() }}
            placeholder="Last name"
            aria-label="Last name"
            style={inputStyle(COLORS, isDark)}
          />
        </div>
        <input
          value={nickname}
          onChange={(e) => { setNickname(e.target.value); clearError() }}
          placeholder="Nickname (optional) — what should we call you?"
          aria-label="Nickname"
          style={inputStyle(COLORS, isDark)}
        />
      </div>
    </div>
  )

  const renderStep1 = () => (
    <div style={{ display: "flex", flexDirection: "column", gap: "40px", maxWidth: "560px", margin: "0 auto" }}>
      <div style={{ textAlign: "center" }}>
        <h2 style={{
          margin: "0 0 12px", fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 700,
          color: COLORS.textPrimary, letterSpacing: "-0.01em",
        }}>
          Make it yours
        </h2>
        <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", color: COLORS.textSecondary, lineHeight: 1.65 }}>
          This helps us tailor explanations to your world. The model will keep learning from your chats over time.
        </p>
      </div>

      {/* Role */}
      <div style={{ paddingBottom: "8px" }}>
        <p style={sectionLabel(COLORS)}>I am a...</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", justifyContent: "center", marginTop: "14px" }}>
          {ONBOARDING_ROLES.map((r) => (
            <button key={r} type="button" onClick={() => { if (!submitting) { setRole(r); clearError() } }} style={chipStyle(role === r)}>
              {ONBOARDING_ROLE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      {/* Goals */}
      <div style={{ paddingBottom: "8px" }}>
        <p style={sectionLabel(COLORS)}>I want to...</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", justifyContent: "center", marginTop: "14px" }}>
          {ONBOARDING_GOALS.map((g) => (
            <button key={g} type="button" onClick={() => {
              if (submitting) return
              clearError()
              setGoals((prev) => prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g])
            }} style={chipStyle(goals.includes(g))}>
              {ONBOARDING_GOAL_LABELS[g]}
            </button>
          ))}
        </div>
      </div>

      {/* How did you find us */}
      <div style={{ paddingBottom: "8px" }}>
        <p style={sectionLabel(COLORS)}>How did you find us?</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", justifyContent: "center", marginTop: "14px" }}>
          {ONBOARDING_SOURCES.map((s) => (
            <button key={s} type="button" onClick={() => {
              if (submitting) return
              setSource(s)
              if (s !== "others") setSourceOther("")
              clearError()
            }} style={chipStyle(source === s)}>
              {ONBOARDING_SOURCE_LABELS[s]}
            </button>
          ))}
        </div>
        {source === "others" && (
          <input
            value={sourceOther}
            onChange={(e) => { setSourceOther(e.target.value); clearError() }}
            placeholder="Please specify..."
            style={{ ...inputStyle(COLORS, isDark), marginTop: "14px", maxWidth: "320px", marginInline: "auto", display: "block" }}
          />
        )}
      </div>

      {/* Background */}
      <div style={{ textAlign: "center", paddingBottom: "8px" }}>
        <p style={sectionLabel(COLORS)}>Background (optional)</p>
        <textarea
          value={background}
          onChange={(e) => { setBackground(e.target.value); clearError() }}
          placeholder="Optional: share your experience level. The model will also learn from your chats."
          style={{
            ...inputStyle(COLORS, isDark),
            minHeight: "88px",
            resize: "vertical" as const,
            maxWidth: "100%",
            marginTop: "14px",
          }}
        />
      </div>
    </div>
  )

  const renderStep2 = () => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "32px", maxWidth: "620px", margin: "0 auto", width: "100%" }}>
      {/* Video area */}
      <div style={{
        width: "100%",
        borderRadius: "18px",
        overflow: "hidden",
        background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)",
        border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)"}`,
        aspectRatio: "16 / 9",
        position: "relative",
      }}>
        {currentSlide.mediaType === "video" ? (
          <video
            key={currentSlide.id}
            autoPlay
            muted
            loop
            playsInline
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
              animation: "fpOnboardFadeIn 400ms ease-out",
            }}
          >
            <source src={currentSlide.src} />
          </video>
        ) : (
          <img
            key={currentSlide.id}
            src={currentSlide.src}
            alt={currentSlide.alt}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
              animation: "fpOnboardFadeIn 400ms ease-out",
            }}
          />
        )}
      </div>

      {/* Text */}
      <div key={currentSlide.id} style={{ textAlign: "center", animation: "fpOnboardFadeUp 400ms ease-out" }}>
        <h2 style={{
          margin: "0 0 10px", fontFamily: FONTS.sans, fontSize: "24px", fontWeight: 700,
          color: COLORS.textPrimary, letterSpacing: "-0.01em",
        }}>
          {currentSlide.title}
        </h2>
        <p style={{
          margin: 0, fontFamily: FONTS.sans, fontSize: "16px", color: COLORS.textSecondary,
          lineHeight: 1.65, maxWidth: "46ch", marginInline: "auto",
        }}>
          {currentSlide.description}
        </p>
      </div>

      {/* Slide dots */}
      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
        {ONBOARDING_TUTORIAL_SLIDES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSlide(i)}
            aria-label={`Tutorial ${i + 1}`}
            style={{
              width: i === slide ? "28px" : "10px",
              height: "10px",
              borderRadius: "999px",
              border: "none",
              background: i === slide ? accent : (isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.12)"),
              cursor: "pointer",
              transition: "all 300ms cubic-bezier(0.4, 0, 0.2, 1)",
              padding: 0,
            }}
          />
        ))}
      </div>
    </div>
  )

  /* ── Tutorial-only mode (Golden Guide button or Profile) ── */
  const renderTutorialOnly = () => (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", alignItems: "center", justifyContent: "center", padding: "40px 32px" }}>
        {renderStep2()}
      </div>
      <div style={{ padding: "20px 36px 24px", display: "flex", justifyContent: "flex-end" }}>
        <button type="button" onClick={() => onClose?.()} style={primaryBtnStyle(accent)}>
          {slide >= TOTAL_SLIDES - 1 ? "Done" : "Close"}
        </button>
      </div>
    </div>
  )

  /* ── Main return ── */
  return (
    <>
      <style>{`
        @keyframes fpOnboardFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes fpOnboardFadeUp {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fpOnboardScaleIn {
          from { opacity: 0; transform: scale(0.97); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: isOnboarding ? 2500 : 2300,
          background: isDark ? "rgba(0,0,0,0.8)" : "rgba(255,255,255,0.8)",
          backdropFilter: "blur(24px)",
          WebkitBackdropFilter: "blur(24px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px",
          animation: "fpOnboardFadeIn 300ms ease-out",
        }}
        onMouseDown={(e) => {
          if (!isOnboarding && e.currentTarget === e.target) onClose?.()
        }}
      >
        <div
          ref={panelRef}
          tabIndex={-1}
          onKeyDown={(e) => void handleKey(e)}
          role="dialog"
          aria-modal="true"
          aria-label={isOnboarding ? "Onboarding" : "Tutorial"}
          style={{
            width: "min(720px, 94vw)",
            maxHeight: "min(92vh, 840px)",
            borderRadius: "28px",
            border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}`,
            background: isDark ? "rgba(14,14,14,0.98)" : "rgba(255,255,255,0.98)",
            boxShadow: isDark
              ? "0 32px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04)"
              : "0 32px 80px rgba(0,0,0,0.12), 0 0 0 1px rgba(0,0,0,0.04)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            outline: "none",
            animation: "fpOnboardScaleIn 400ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          {!isOnboarding ? (
            renderTutorialOnly()
          ) : (
            <>
              {/* Content */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: "auto",
                  padding: step === 2 ? "40px 36px 28px" : "56px 44px 32px",
                  display: "flex",
                  alignItems: step === 2 ? "flex-start" : "center",
                  justifyContent: "center",
                  opacity: transitioning ? 0 : 1,
                  transform: transitioning ? "translateY(6px)" : "translateY(0)",
                  transition: "opacity 200ms ease-out, transform 200ms ease-out",
                }}
              >
                {step === 0 && renderStep0()}
                {step === 1 && renderStep1()}
                {step === 2 && renderStep2()}
              </div>

              {/* Footer */}
              <div style={{
                padding: "20px 36px 24px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "16px",
                borderTop: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}`,
              }}>
                {/* Left: dots */}
                <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                  {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
                    <div
                      key={i}
                      style={{
                        width: i === step ? "20px" : "6px",
                        height: "6px",
                        borderRadius: "999px",
                        background: i === step ? accent : (isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.12)"),
                        transition: "all 300ms cubic-bezier(0.4, 0, 0.2, 1)",
                      }}
                    />
                  ))}
                </div>

                {/* Center: error */}
                {(fieldError || errorMessage) && (
                  <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.danger, flex: 1, textAlign: "center" }}>
                    {fieldError || errorMessage}
                  </p>
                )}

                {/* Right: buttons */}
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  {step > 0 && (
                    <button
                      type="button"
                      onClick={goBack}
                      disabled={submitting}
                      style={ghostBtnStyle(COLORS, isDark, submitting)}
                    >
                      Back
                    </button>
                  )}

                  {step < 2 && (
                    <button
                      type="button"
                      onClick={goNext}
                      disabled={submitting}
                      style={primaryBtnStyle(accent)}
                    >
                      {step === 0 ? "Continue" : "Next"}
                    </button>
                  )}

                  {step === 2 && (
                    <button
                      type="button"
                      onClick={() => void finish()}
                      disabled={submitting}
                      style={primaryBtnStyle(accent)}
                    >
                      {submitting ? "Saving..." : "Get started"}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}

/* ── Shared style helpers ── */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function inputStyle(COLORS: any, isDark: boolean): React.CSSProperties {
  return {
    width: "100%",
    boxSizing: "border-box",
    borderRadius: "14px",
    border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)"}`,
    background: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)",
    color: COLORS.textPrimary,
    fontSize: "16px",
    fontFamily: FONTS.sans,
    padding: "14px 18px",
    outline: "none",
    transition: "border-color 200ms ease",
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sectionLabel(COLORS: any): React.CSSProperties {
  return {
    margin: 0,
    fontFamily: FONTS.sans,
    fontSize: "12px",
    fontWeight: 600,
    color: COLORS.textTertiary,
    textTransform: "uppercase" as const,
    letterSpacing: "0.08em",
    textAlign: "center" as const,
  }
}

function primaryBtnStyle(accent: string): React.CSSProperties {
  return {
    border: "none",
    borderRadius: "12px",
    background: accent,
    color: "#fff",
    fontFamily: FONTS.sans,
    fontSize: "14px",
    fontWeight: 600,
    padding: "10px 22px",
    cursor: "pointer",
    transition: "all 200ms ease",
    outline: "none",
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ghostBtnStyle(COLORS: any, isDark: boolean, disabled: boolean): React.CSSProperties {
  return {
    borderRadius: "12px",
    border: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}`,
    background: "transparent",
    color: COLORS.textSecondary,
    fontFamily: FONTS.sans,
    fontSize: "14px",
    fontWeight: 500,
    padding: "10px 18px",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    transition: "all 200ms ease",
    outline: "none",
  }
}
