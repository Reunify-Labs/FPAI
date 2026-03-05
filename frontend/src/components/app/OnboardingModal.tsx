"use client"

import { useEffect, useMemo, useRef, useState } from "react"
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

function readOnboardingGoals(memory: Record<string, unknown>): OnboardingGoal[] {
  const raw = memory.onboarding_goals
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => String(item || "").trim().toLowerCase())
    .filter((item): item is OnboardingGoal => ONBOARDING_GOALS.includes(item as OnboardingGoal))
}

function readOnboardingSource(memory: Record<string, unknown>): OnboardingSource | "" {
  const raw = readString(memory, "discovery_source").toLowerCase()
  return ONBOARDING_SOURCES.includes(raw as OnboardingSource) ? (raw as OnboardingSource) : ""
}

function readOnboardingRole(memory: Record<string, unknown>): OnboardingRole | "" {
  const raw = readString(memory, "user_role").toLowerCase()
  return ONBOARDING_ROLES.includes(raw as OnboardingRole) ? (raw as OnboardingRole) : ""
}

const ONBOARDING_STEPS = ["Welcome", "Identity", "Personalize", "Tutorial"]
const ONBOARDING_DRAFT_KEY = "fpai:onboarding-draft:v1"

interface OnboardingDraft {
  firstName: string
  lastName: string
  nickname: string
  goals: OnboardingGoal[]
  source: OnboardingSource | ""
  sourceOther: string
  role: OnboardingRole | ""
  background: string
  currentStep: number
  currentTutorialSlide: number
  savedAt: number
}

function readOnboardingDraft(): OnboardingDraft | null {
  if (typeof window === "undefined") return null
  try {
    const raw = sessionStorage.getItem(ONBOARDING_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft>
    const step = Number(parsed.currentStep)
    const slide = Number(parsed.currentTutorialSlide)
    return {
      firstName: String(parsed.firstName || ""),
      lastName: String(parsed.lastName || ""),
      nickname: String(parsed.nickname || ""),
      goals: Array.isArray(parsed.goals)
        ? parsed.goals
            .map((item) => String(item || "").trim().toLowerCase())
            .filter((item): item is OnboardingGoal => ONBOARDING_GOALS.includes(item as OnboardingGoal))
        : [],
      source: ONBOARDING_SOURCES.includes(String(parsed.source || "").toLowerCase() as OnboardingSource)
        ? (String(parsed.source || "").toLowerCase() as OnboardingSource)
        : "",
      sourceOther: String(parsed.sourceOther || ""),
      role: ONBOARDING_ROLES.includes(String(parsed.role || "").toLowerCase() as OnboardingRole)
        ? (String(parsed.role || "").toLowerCase() as OnboardingRole)
        : "",
      background: String(parsed.background || ""),
      currentStep: Number.isFinite(step) ? Math.max(0, Math.min(3, step)) : 0,
      currentTutorialSlide: Number.isFinite(slide) ? Math.max(0, Math.min(ONBOARDING_TUTORIAL_SLIDES.length - 1, slide)) : 0,
      savedAt: Number(parsed.savedAt) || 0,
    }
  } catch {
    return null
  }
}

function writeOnboardingDraft(draft: Omit<OnboardingDraft, "savedAt">): void {
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(
      ONBOARDING_DRAFT_KEY,
      JSON.stringify({
        ...draft,
        savedAt: Date.now(),
      } satisfies OnboardingDraft),
    )
  } catch {
    // ignore draft persistence errors
  }
}

function clearOnboardingDraft(): void {
  if (typeof window === "undefined") return
  try {
    sessionStorage.removeItem(ONBOARDING_DRAFT_KEY)
  } catch {
    // ignore cleanup errors
  }
}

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

  const isOnboardingMode = mode === "onboarding"
  const restoredDraft = useMemo(
    () => (isOnboardingMode ? readOnboardingDraft() : null),
    [isOnboardingMode],
  )

  const initial = useMemo(
    () => ({
      firstName: restoredDraft?.firstName ?? readString(initialMemory, "first_name"),
      lastName: restoredDraft?.lastName ?? readString(initialMemory, "last_name"),
      nickname: restoredDraft?.nickname ?? readString(initialMemory, "nickname"),
      goals: restoredDraft?.goals ?? readOnboardingGoals(initialMemory),
      source: restoredDraft?.source ?? readOnboardingSource(initialMemory),
      sourceOther: restoredDraft?.sourceOther ?? readString(initialMemory, "discovery_source_other"),
      role: restoredDraft?.role ?? readOnboardingRole(initialMemory),
      background: restoredDraft?.background ?? readString(initialMemory, "background_level"),
      currentStep: restoredDraft?.currentStep ?? 0,
      currentTutorialSlide: restoredDraft?.currentTutorialSlide ?? 0,
    }),
    [initialMemory, restoredDraft],
  )

  const [firstName, setFirstName] = useState(initial.firstName)
  const [lastName, setLastName] = useState(initial.lastName)
  const [nickname, setNickname] = useState(initial.nickname)
  const [goals, setGoals] = useState<OnboardingGoal[]>(initial.goals)
  const [source, setSource] = useState<OnboardingSource | "">(initial.source)
  const [sourceOther, setSourceOther] = useState(initial.sourceOther)
  const [role, setRole] = useState<OnboardingRole | "">(initial.role)
  const [background, setBackground] = useState(initial.background)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [currentStep, setCurrentStep] = useState(isOnboardingMode ? initial.currentStep : 3)
  const [currentTutorialSlide, setCurrentTutorialSlide] = useState(initial.currentTutorialSlide)

  useEffect(() => {
    if (!open) return
    const previousActiveElement = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    panel?.focus()

    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return
      const root = panelRef.current
      if (!root) return
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (!focusables.length) return

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const target = document.activeElement as HTMLElement | null

      if (!event.shiftKey && target === last) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && target === first) {
        event.preventDefault()
        last.focus()
      }
    }

    document.addEventListener("keydown", trapFocus)
    return () => {
      document.removeEventListener("keydown", trapFocus)
      previousActiveElement?.focus?.()
    }
  }, [open])

  useEffect(() => {
    if (!isOnboardingMode || !open) return
    writeOnboardingDraft({
      firstName,
      lastName,
      nickname,
      goals,
      source,
      sourceOther,
      role,
      background,
      currentStep,
      currentTutorialSlide,
    })
  }, [isOnboardingMode, open, firstName, lastName, nickname, goals, source, sourceOther, role, background, currentStep, currentTutorialSlide])

  if (!open) return null

  const totalSlides = ONBOARDING_TUTORIAL_SLIDES.length
  const tutorialSlide = ONBOARDING_TUTORIAL_SLIDES[currentTutorialSlide]
  const onboardingProgress = isOnboardingMode
    ? Math.round(((currentStep + 1) / ONBOARDING_STEPS.length) * 100)
    : 0

  const fieldStyle: React.CSSProperties = {
    width: "100%",
    borderRadius: "10px",
    border: `1px solid ${COLORS.border}`,
    background: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)",
    color: COLORS.textPrimary,
    fontSize: "14px",
    fontFamily: FONTS.sans,
    padding: "10px 12px",
    outline: "none",
    boxSizing: "border-box",
  }

  const labelStyle: React.CSSProperties = {
    margin: "0 0 6px",
    fontFamily: FONTS.sans,
    fontSize: "12px",
    fontWeight: 600,
    color: COLORS.textTertiary,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  }

  const chipStyle = (active: boolean): React.CSSProperties => ({
    borderRadius: "999px",
    border: `1px solid ${active ? COLORS.accent : COLORS.border}`,
    background: active
      ? (isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)")
      : "transparent",
    color: active ? COLORS.textPrimary : COLORS.textSecondary,
    fontFamily: FONTS.sans,
    fontSize: "13px",
    padding: "8px 12px",
    cursor: submitting ? "not-allowed" : "pointer",
    opacity: submitting ? 0.6 : 1,
    transition: "all 180ms ease",
  })

  const stepDotStyle = (index: number): React.CSSProperties => {
    const active = index === currentStep
    const complete = index < currentStep
    return {
      width: "8px",
      height: "8px",
      borderRadius: "999px",
      background: active || complete ? COLORS.textPrimary : COLORS.border,
      opacity: active ? 1 : complete ? 0.8 : 0.45,
      transition: "all 200ms ease",
    }
  }

  const clearFieldError = () => setFieldError(null)

  const toggleGoal = (goal: OnboardingGoal) => {
    if (submitting) return
    clearFieldError()
    setGoals((prev) => (prev.includes(goal) ? prev.filter((item) => item !== goal) : [...prev, goal]))
  }

  const validateIdentityStep = (): string | null => {
    if (!firstName.trim()) return "First name is required."
    if (!lastName.trim()) return "Last name is required."
    return null
  }

  const validatePersonalizationStep = (): string | null => {
    if (!background.trim()) return "Background and level is required."
    if (!role) return "Please select your role."
    if (!source) return "Please select how you heard about us."
    if (!goals.length) return "Please select at least one goal."
    if (source === "others" && !sourceOther.trim()) return "Please provide where you heard about us."
    return null
  }

  const validateCurrentStep = (): string | null => {
    if (!isOnboardingMode) return null
    if (currentStep === 1) return validateIdentityStep()
    if (currentStep === 2) return validatePersonalizationStep()
    return null
  }

  const goToNextStep = () => {
    if (!isOnboardingMode || submitting) return
    const error = validateCurrentStep()
    if (error) {
      setFieldError(error)
      return
    }
    clearFieldError()
    setCurrentStep((prev) => Math.min(3, prev + 1))
  }

  const goToPreviousStep = () => {
    if (!isOnboardingMode || submitting) return
    clearFieldError()
    setCurrentStep((prev) => Math.max(0, prev - 1))
  }

  const submitOnboarding = async () => {
    if (!isOnboardingMode || submitting || !onSubmit) return

    const identityError = validateIdentityStep()
    if (identityError) {
      setFieldError(identityError)
      setCurrentStep(1)
      return
    }

    const personalizationError = validatePersonalizationStep()
    if (personalizationError) {
      setFieldError(personalizationError)
      setCurrentStep(2)
      return
    }

    clearFieldError()

    const firstNameValue = firstName.trim()
    const lastNameValue = lastName.trim()
    const nicknameValue = nickname.trim()
    const sourceOtherValue = sourceOther.trim()
    const backgroundValue = background.trim()

    await onSubmit({
      first_name: firstNameValue,
      last_name: lastNameValue,
      nickname: nicknameValue,
      preferred_name: nicknameValue || firstNameValue,
      onboarding_goals: goals,
      discovery_source: source,
      discovery_source_other: source === "others" ? sourceOtherValue : "",
      user_role: role,
      background_level: backgroundValue,
      complete_onboarding: true,
    })
    clearOnboardingDraft()
  }

  const handleTutorialBack = () => {
    if (submitting) return
    setCurrentTutorialSlide((prev) => Math.max(0, prev - 1))
  }

  const handleTutorialNext = () => {
    if (submitting) return
    setCurrentTutorialSlide((prev) => Math.min(totalSlides - 1, prev + 1))
  }

  const handleModalKeyDown = async (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    const tagName = target.tagName.toLowerCase()
    const tutorialActive = !isOnboardingMode || currentStep === 3

    if (event.key === "Escape" && !isOnboardingMode) {
      event.preventDefault()
      onClose?.()
      return
    }

    if (tutorialActive && event.key === "ArrowLeft" && tagName !== "input" && tagName !== "textarea") {
      event.preventDefault()
      handleTutorialBack()
      return
    }

    if (tutorialActive && event.key === "ArrowRight" && tagName !== "input" && tagName !== "textarea") {
      event.preventDefault()
      handleTutorialNext()
      return
    }

    if (event.key === "Enter" && isOnboardingMode && !event.shiftKey) {
      if (tagName === "textarea") return

      event.preventDefault()
      if (currentStep < 3) {
        goToNextStep()
      } else {
        await submitOnboarding()
      }
    }
  }

  const renderWelcomeStep = () => (
    <div key="step-welcome" style={{ animation: "fpOnboardingStepIn 220ms ease-out" }}>
      <h2 style={{ margin: "0 0 10px", fontFamily: FONTS.sans, fontSize: "34px", fontWeight: 700, color: COLORS.textPrimary, lineHeight: 1.05 }}>
        Welcome to First Principle
      </h2>
      <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textSecondary, lineHeight: 1.65, maxWidth: "70ch" }}>
        We will personalize your learning setup in a few quick steps, then show you how to get the most out of the platform.
      </p>
    </div>
  )

  const renderIdentityStep = () => (
    <div key="step-identity" style={{ animation: "fpOnboardingStepIn 220ms ease-out" }}>
      <h3 style={{ margin: "0 0 18px", fontFamily: FONTS.sans, fontSize: "22px", fontWeight: 700, color: COLORS.textPrimary }}>
        Tell us about you
      </h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px", marginBottom: "16px" }}>
        <div>
          <p style={labelStyle}>First Name</p>
          <input
            aria-label="First name"
            value={firstName}
            onChange={(e) => {
              setFirstName(e.target.value)
              clearFieldError()
            }}
            style={fieldStyle}
            placeholder="First name"
          />
        </div>
        <div>
          <p style={labelStyle}>Last Name</p>
          <input
            aria-label="Last name"
            value={lastName}
            onChange={(e) => {
              setLastName(e.target.value)
              clearFieldError()
            }}
            style={fieldStyle}
            placeholder="Last name"
          />
        </div>
      </div>

      <div style={{ marginBottom: "12px" }}>
        <p style={labelStyle}>Nickname (Optional)</p>
        <input
          aria-label="Nickname"
          value={nickname}
          onChange={(e) => {
            setNickname(e.target.value)
            clearFieldError()
          }}
          style={fieldStyle}
          placeholder="What should AAI call you?"
        />
      </div>
    </div>
  )

  const renderPersonalizationStep = () => (
    <div key="step-personalization" style={{ animation: "fpOnboardingStepIn 220ms ease-out" }}>
      <h3 style={{ margin: "0 0 18px", fontFamily: FONTS.sans, fontSize: "22px", fontWeight: 700, color: COLORS.textPrimary }}>
        Personalize your experience
      </h3>

      <div style={{ marginBottom: "20px" }}>
        <p style={labelStyle}>Goals (Select one or more)</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "9px" }}>
          {ONBOARDING_GOALS.map((goal) => (
            <button key={goal} type="button" onClick={() => toggleGoal(goal)} style={chipStyle(goals.includes(goal))} aria-pressed={goals.includes(goal)}>
              {ONBOARDING_GOAL_LABELS[goal]}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: "20px" }}>
        <p style={labelStyle}>How Did You Hear About Us? (Select one)</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "9px" }}>
          {ONBOARDING_SOURCES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                if (submitting) return
                setSource(item)
                if (item !== "others") setSourceOther("")
                clearFieldError()
              }}
              style={chipStyle(source === item)}
              aria-pressed={source === item}
            >
              {ONBOARDING_SOURCE_LABELS[item]}
            </button>
          ))}
        </div>
        {source === "others" && (
          <div style={{ marginTop: "10px" }}>
            <input
              aria-label="Other discovery source"
              value={sourceOther}
              onChange={(e) => {
                setSourceOther(e.target.value)
                clearFieldError()
              }}
              style={fieldStyle}
              placeholder="Please specify"
            />
          </div>
        )}
      </div>

      <div style={{ marginBottom: "20px" }}>
        <p style={labelStyle}>Role (Select one)</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "9px" }}>
          {ONBOARDING_ROLES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                if (submitting) return
                setRole(item)
                clearFieldError()
              }}
              style={chipStyle(role === item)}
              aria-pressed={role === item}
            >
              {ONBOARDING_ROLE_LABELS[item]}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p style={labelStyle}>Background and Level</p>
        <textarea
          aria-label="Background and level"
          value={background}
          onChange={(e) => {
            setBackground(e.target.value)
            clearFieldError()
          }}
          style={{ ...fieldStyle, minHeight: "118px", resize: "vertical" as const }}
          placeholder="Share your background and current level. This becomes baseline memory."
        />
      </div>
    </div>
  )

  const renderTutorialContent = (showOnboardingHint: boolean) => (
    <div key="step-tutorial" style={{ animation: "fpOnboardingStepIn 220ms ease-out" }}>
      <h3 style={{ margin: "0 0 8px", fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 700, color: COLORS.textPrimary }}>
        {tutorialSlide.title}
      </h3>
      <p style={{ margin: "0 0 18px", fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textSecondary, lineHeight: 1.6 }}>
        {tutorialSlide.description}
      </p>

      <div
        style={{
          border: `1px solid ${COLORS.border}`,
          borderRadius: "16px",
          background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)",
          padding: "12px",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            borderRadius: "12px",
            overflow: "hidden",
            border: `1px solid ${COLORS.border}`,
            background: isDark ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.92)",
            minHeight: "250px",
          }}
        >
          {tutorialSlide.mediaType === "video" ? (
            <video controls style={{ width: "100%", display: "block" }}>
              <source src={tutorialSlide.src} />
            </video>
          ) : (
            <img src={tutorialSlide.src} alt={tutorialSlide.alt} style={{ width: "100%", display: "block", objectFit: "cover" }} />
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "12px", gap: "10px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {ONBOARDING_TUTORIAL_SLIDES.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                aria-label={`Go to tutorial slide ${index + 1}`}
                aria-current={index === currentTutorialSlide ? "true" : undefined}
                onClick={() => {
                  if (submitting) return
                  setCurrentTutorialSlide(index)
                }}
                style={{
                  width: index === currentTutorialSlide ? "18px" : "8px",
                  height: "8px",
                  border: "none",
                  borderRadius: "999px",
                  cursor: submitting ? "not-allowed" : "pointer",
                  background: index === currentTutorialSlide ? COLORS.textPrimary : COLORS.border,
                  opacity: index === currentTutorialSlide ? 1 : 0.7,
                  transition: "all 180ms ease",
                }}
              />
            ))}
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              onClick={handleTutorialBack}
              disabled={currentTutorialSlide === 0 || submitting}
              style={{
                borderRadius: "10px",
                border: `1px solid ${COLORS.border}`,
                background: "transparent",
                color: COLORS.textPrimary,
                fontFamily: FONTS.sans,
                fontWeight: 600,
                fontSize: "14px",
                padding: "8px 14px",
                cursor: currentTutorialSlide === 0 || submitting ? "not-allowed" : "pointer",
                opacity: currentTutorialSlide === 0 || submitting ? 0.5 : 1,
              }}
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleTutorialNext}
              disabled={currentTutorialSlide >= totalSlides - 1 || submitting}
              style={{
                borderRadius: "10px",
                border: "none",
                background: COLORS.textPrimary,
                color: COLORS.bg,
                fontFamily: FONTS.sans,
                fontWeight: 700,
                fontSize: "14px",
                padding: "8px 14px",
                cursor: currentTutorialSlide >= totalSlides - 1 || submitting ? "not-allowed" : "pointer",
                opacity: currentTutorialSlide >= totalSlides - 1 || submitting ? 0.5 : 1,
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {showOnboardingHint && (
        <p style={{ margin: "14px 0 0", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary }}>
          You can finish now or skip this tutorial and revisit it anytime from Profile.
        </p>
      )}
    </div>
  )

  const renderOnboardingStep = () => {
    if (currentStep === 0) return renderWelcomeStep()
    if (currentStep === 1) return renderIdentityStep()
    if (currentStep === 2) return renderPersonalizationStep()
    return renderTutorialContent(true)
  }

  const isTutorialReplayDone = currentTutorialSlide >= totalSlides - 1

  return (
    <>
      <style>{`
        @keyframes fpOnboardingStepIn {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: isOnboardingMode ? 2500 : 2300,
          background: isDark ? "rgba(0,0,0,0.72)" : "rgba(255,255,255,0.72)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "12px",
        }}
        onMouseDown={(e) => {
          if (isOnboardingMode) return
          if (e.currentTarget === e.target) onClose?.()
        }}
      >
        <div
          ref={panelRef}
          tabIndex={-1}
          onKeyDown={(e) => {
            void handleModalKeyDown(e)
          }}
          role="dialog"
          aria-modal="true"
          aria-label={isOnboardingMode ? "Onboarding wizard" : "Platform tutorial"}
          style={{
            width: "min(840px, 96vw)",
            height: "min(94vh, 840px)",
            borderRadius: "20px",
            border: `1px solid ${COLORS.border}`,
            background: COLORS.modalBg,
            boxShadow: "0 24px 72px rgba(0,0,0,0.35)",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            outline: "none",
          }}
        >
          <div style={{ padding: "18px 22px 14px", borderBottom: `1px solid ${COLORS.border}` }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
              <div>
                <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em", color: COLORS.textTertiary }}>
                  {isOnboardingMode ? `Step ${currentStep + 1} of ${ONBOARDING_STEPS.length}` : "Product Tutorial"}
                </p>
                <p style={{ margin: "4px 0 0", fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
                  {isOnboardingMode ? ONBOARDING_STEPS[currentStep] : `${currentTutorialSlide + 1} / ${totalSlides}`}
                </p>
              </div>
              {!isOnboardingMode && (
                <button
                  type="button"
                  onClick={() => onClose?.()}
                  style={{
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: "10px",
                    background: "transparent",
                    color: COLORS.textPrimary,
                    fontFamily: FONTS.sans,
                    fontSize: "13px",
                    fontWeight: 600,
                    padding: "8px 12px",
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              )}
            </div>
            {isOnboardingMode && (
              <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  {ONBOARDING_STEPS.map((label, index) => (
                    <div key={label} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={stepDotStyle(index)} aria-current={index === currentStep ? "step" : undefined} />
                      <span style={{ fontFamily: FONTS.sans, fontSize: "12px", color: index === currentStep ? COLORS.textPrimary : COLORS.textTertiary }}>
                        {label}
                      </span>
                    </div>
                  ))}
                </div>
                <div
                  aria-label={`Onboarding progress ${onboardingProgress}%`}
                  style={{
                    width: "100%",
                    height: "6px",
                    borderRadius: "999px",
                    background: COLORS.border,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${onboardingProgress}%`,
                      height: "100%",
                      background: COLORS.textPrimary,
                      transition: "width 220ms ease",
                    }}
                  />
                </div>
                <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
                  {restoredDraft ? "Draft restored and auto-saved on this device." : "Auto-saved on this device while you complete setup."}
                </p>
              </div>
            )}
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "24px 22px" }}>
            {isOnboardingMode ? renderOnboardingStep() : renderTutorialContent(false)}
          </div>

          <div
            style={{
              borderTop: `1px solid ${COLORS.border}`,
              padding: "14px 22px",
              position: "sticky",
              bottom: 0,
              background: COLORS.modalBg,
            }}
          >
            {(fieldError || errorMessage) && isOnboardingMode && (
              <p aria-live="polite" style={{ margin: "0 0 10px", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.danger }}>
                {fieldError || errorMessage}
              </p>
            )}

            {isOnboardingMode ? (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <div>
                  {currentStep > 0 ? (
                    <button
                      type="button"
                      onClick={goToPreviousStep}
                      disabled={submitting}
                      style={{
                        borderRadius: "10px",
                        border: `1px solid ${COLORS.border}`,
                        background: "transparent",
                        color: COLORS.textPrimary,
                        fontFamily: FONTS.sans,
                        fontSize: "14px",
                        fontWeight: 600,
                        padding: "9px 14px",
                        cursor: submitting ? "not-allowed" : "pointer",
                        opacity: submitting ? 0.6 : 1,
                      }}
                    >
                      Back
                    </button>
                  ) : null}
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {currentStep < 3 && (
                    <button
                      type="button"
                      onClick={goToNextStep}
                      disabled={submitting}
                      style={{
                        border: "none",
                        borderRadius: "10px",
                        background: COLORS.textPrimary,
                        color: COLORS.bg,
                        fontFamily: FONTS.sans,
                        fontSize: "14px",
                        fontWeight: 700,
                        padding: "10px 16px",
                        cursor: submitting ? "not-allowed" : "pointer",
                        opacity: submitting ? 0.65 : 1,
                      }}
                    >
                      {currentStep === 0 ? "Get Started" : "Next"}
                    </button>
                  )}

                  {currentStep === 3 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          void submitOnboarding()
                        }}
                        disabled={submitting}
                        style={{
                          borderRadius: "10px",
                          border: `1px solid ${COLORS.border}`,
                          background: "transparent",
                          color: COLORS.textPrimary,
                          fontFamily: FONTS.sans,
                          fontSize: "14px",
                          fontWeight: 600,
                          padding: "10px 16px",
                          cursor: submitting ? "not-allowed" : "pointer",
                          opacity: submitting ? 0.65 : 1,
                        }}
                      >
                        {submitting ? "Saving..." : "Skip for now"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void submitOnboarding()
                        }}
                        disabled={submitting}
                        style={{
                          border: "none",
                          borderRadius: "10px",
                          background: COLORS.textPrimary,
                          color: COLORS.bg,
                          fontFamily: FONTS.sans,
                          fontSize: "14px",
                          fontWeight: 700,
                          padding: "10px 16px",
                          cursor: submitting ? "not-allowed" : "pointer",
                          opacity: submitting ? 0.65 : 1,
                        }}
                      >
                        {submitting ? "Saving..." : "Finish onboarding"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <span style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary }}>
                  {isTutorialReplayDone ? "You reached the end of the tutorial." : "Use Back/Next or arrow keys to navigate."}
                </span>
                <button
                  type="button"
                  onClick={() => onClose?.()}
                  style={{
                    border: "none",
                    borderRadius: "10px",
                    background: COLORS.textPrimary,
                    color: COLORS.bg,
                    fontFamily: FONTS.sans,
                    fontSize: "14px",
                    fontWeight: 700,
                    padding: "10px 16px",
                    cursor: "pointer",
                  }}
                >
                  {isTutorialReplayDone ? "Done" : "Close tutorial"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
