"use client"

import { useMemo, useState } from "react"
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
  type OnboardingGoal,
  type OnboardingRole,
  type OnboardingSource,
} from "@/lib/onboarding"

interface OnboardingModalProps {
  initialMemory?: Record<string, unknown>
  submitting?: boolean
  errorMessage?: string | null
  onSubmit: (payload: UpdateUserMemoryInput) => Promise<void>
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

export default function OnboardingModal({
  initialMemory = {},
  submitting = false,
  errorMessage = null,
  onSubmit,
}: OnboardingModalProps) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()

  const initial = useMemo(
    () => ({
      firstName: readString(initialMemory, "first_name"),
      lastName: readString(initialMemory, "last_name"),
      nickname: readString(initialMemory, "nickname"),
      goals: readOnboardingGoals(initialMemory),
      source: readOnboardingSource(initialMemory),
      sourceOther: readString(initialMemory, "discovery_source_other"),
      role: readOnboardingRole(initialMemory),
      background: readString(initialMemory, "background_level"),
    }),
    [initialMemory],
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
  })

  const toggleGoal = (goal: OnboardingGoal) => {
    if (submitting) return
    setFieldError(null)
    setGoals((prev) => (prev.includes(goal) ? prev.filter((item) => item !== goal) : [...prev, goal]))
  }

  const submit = async () => {
    const firstNameValue = firstName.trim()
    const lastNameValue = lastName.trim()
    const nicknameValue = nickname.trim()
    const sourceOtherValue = sourceOther.trim()
    const backgroundValue = background.trim()

    if (!firstNameValue) return setFieldError("First name is required.")
    if (!lastNameValue) return setFieldError("Last name is required.")
    if (!backgroundValue) return setFieldError("Background and level is required.")
    if (!role) return setFieldError("Please select your role.")
    if (!source) return setFieldError("Please select how you heard about us.")
    if (!goals.length) return setFieldError("Please select at least one goal.")
    if (source === "others" && !sourceOtherValue) return setFieldError("Please provide where you heard about us.")

    setFieldError(null)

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
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2500,
        background: isDark ? "rgba(0,0,0,0.72)" : "rgba(255,255,255,0.72)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <div
        style={{
          width: "min(760px, 96vw)",
          maxHeight: "92vh",
          overflowY: "auto",
          borderRadius: "16px",
          border: `1px solid ${COLORS.border}`,
          background: COLORS.modalBg,
          boxShadow: "0 24px 72px rgba(0,0,0,0.35)",
          padding: "22px",
          boxSizing: "border-box",
        }}
      >
        <h2 style={{ margin: "0 0 6px", fontFamily: FONTS.sans, fontSize: "24px", fontWeight: 700, color: COLORS.textPrimary }}>
          Welcome to First Principle
        </h2>
        <p style={{ margin: "0 0 22px", fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, lineHeight: 1.5 }}>
          Complete onboarding to personalize your learning experience.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginBottom: "16px" }}>
          <div>
            <p style={labelStyle}>First Name</p>
            <input value={firstName} onChange={(e) => { setFirstName(e.target.value); setFieldError(null) }} style={fieldStyle} placeholder="First name" />
          </div>
          <div>
            <p style={labelStyle}>Last Name</p>
            <input value={lastName} onChange={(e) => { setLastName(e.target.value); setFieldError(null) }} style={fieldStyle} placeholder="Last name" />
          </div>
        </div>

        <div style={{ marginBottom: "16px" }}>
          <p style={labelStyle}>Nickname (Optional)</p>
          <input value={nickname} onChange={(e) => { setNickname(e.target.value); setFieldError(null) }} style={fieldStyle} placeholder="What should AAI call you?" />
        </div>

        <div style={{ marginBottom: "16px" }}>
          <p style={labelStyle}>Goals (Select one or more)</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {ONBOARDING_GOALS.map((goal) => (
              <button key={goal} type="button" onClick={() => toggleGoal(goal)} style={chipStyle(goals.includes(goal))}>
                {ONBOARDING_GOAL_LABELS[goal]}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: "16px" }}>
          <p style={labelStyle}>How Did You Hear About Us? (Select one)</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {ONBOARDING_SOURCES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  if (submitting) return
                  setSource(item)
                  if (item !== "others") setSourceOther("")
                  setFieldError(null)
                }}
                style={chipStyle(source === item)}
              >
                {ONBOARDING_SOURCE_LABELS[item]}
              </button>
            ))}
          </div>
          {source === "others" && (
            <div style={{ marginTop: "10px" }}>
              <input
                value={sourceOther}
                onChange={(e) => { setSourceOther(e.target.value); setFieldError(null) }}
                style={fieldStyle}
                placeholder="Please specify"
              />
            </div>
          )}
        </div>

        <div style={{ marginBottom: "16px" }}>
          <p style={labelStyle}>Role (Select one)</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {ONBOARDING_ROLES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => { if (!submitting) { setRole(item); setFieldError(null) } }}
                style={chipStyle(role === item)}
              >
                {ONBOARDING_ROLE_LABELS[item]}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: "16px" }}>
          <p style={labelStyle}>Background And Level</p>
          <textarea
            value={background}
            onChange={(e) => { setBackground(e.target.value); setFieldError(null) }}
            style={{ ...fieldStyle, minHeight: "108px", resize: "vertical" as const }}
            placeholder="Share your background and current level. This becomes baseline memory."
          />
        </div>

        {(fieldError || errorMessage) && (
          <p style={{ margin: "0 0 12px", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.danger }}>
            {fieldError || errorMessage}
          </p>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={() => { void submit() }}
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
            {submitting ? "Saving..." : "Complete Onboarding"}
          </button>
        </div>
      </div>
    </div>
  )
}
