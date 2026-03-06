"use client"

import { useState, useMemo, useEffect, useCallback } from "react"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { ThemeToggle } from "@/components/app/ThemeToggle"
import OnboardingModal from "@/components/app/OnboardingModal"
import { FONTS } from "@/lib/constants"
import { readProfileCache } from "@/lib/profileCache"
import { fetchUserMemory, updateUserMemory } from "@/lib/api"

export function ProfileView() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const { user } = useAuth()

  /* Use cached profile so page shows immediately (same as New Block / Blocks). Only changes on refresh. */
  const cached = useMemo(() => readProfileCache(), [])

  const email = user?.email ?? cached?.email ?? ""
  const displayName = user?.displayName?.trim() ?? cached?.displayName ?? ""
  const photoURL = user?.photoURL ?? cached?.photoURL ?? ""
  const derivedFirstName = useMemo(() => displayName.split(/\s+/).filter(Boolean)[0] ?? "", [displayName])
  const derivedLastName = useMemo(() => displayName.split(/\s+/).filter(Boolean).slice(1).join(" "), [displayName])

  const [firstName, setFirstName] = useState(derivedFirstName)
  const [lastName, setLastName] = useState(derivedLastName)
  const [nickname, setNickname] = useState("")
  const [loadingMemory, setLoadingMemory] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)
  const [tutorialOpen, setTutorialOpen] = useState(false)

  useEffect(() => {
    if (!firstName && derivedFirstName) setFirstName(derivedFirstName)
    if (!lastName && derivedLastName) setLastName(derivedLastName)
  }, [derivedFirstName, derivedLastName, firstName, lastName])

  useEffect(() => {
    let cancelled = false
    setLoadingMemory(true)
    setError(null)

    void fetchUserMemory()
      .then((result) => {
        if (cancelled) return
        const memory = result.memory || {}
        const memFirst = typeof memory.first_name === "string" ? memory.first_name : ""
        const memLast = typeof memory.last_name === "string" ? memory.last_name : ""
        const memNick = typeof memory.nickname === "string" ? memory.nickname : ""

        if (memFirst) setFirstName(memFirst)
        if (memLast) setLastName(memLast)
        if (typeof memory.nickname === "string") setNickname(memNick)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : "Failed to load profile")
      })
      .finally(() => {
        if (!cancelled) setLoadingMemory(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const visibleName = `${firstName} ${lastName}`.trim() || displayName || email.split("@")[0] || "Builder"
  const initials = (visibleName || "U")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || "")
    .join("")

  const saveProfile = useCallback(async () => {
    const normalizedFirst = firstName.trim()
    const normalizedLast = lastName.trim()
    const normalizedNick = nickname.trim()

    if (!normalizedFirst) {
      setError("First name is required.")
      return
    }
    if (!normalizedLast) {
      setError("Last name is required.")
      return
    }

    setSaving(true)
    setError(null)
    setSavedMessage(null)

    try {
      const result = await updateUserMemory({
        first_name: normalizedFirst,
        last_name: normalizedLast,
        nickname: normalizedNick,
        preferred_name: normalizedNick || normalizedFirst,
      })
      const memory = result.memory || {}
      setFirstName(typeof memory.first_name === "string" ? memory.first_name : normalizedFirst)
      setLastName(typeof memory.last_name === "string" ? memory.last_name : normalizedLast)
      setNickname(typeof memory.nickname === "string" ? memory.nickname : normalizedNick)
      setSavedMessage("Profile updated.")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile")
    } finally {
      setSaving(false)
    }
  }, [firstName, lastName, nickname])

  const fieldStyle: React.CSSProperties = {
    width: "100%",
    height: "42px",
    borderRadius: exp1.active ? "12px" : "10px",
    border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
    background: exp1.active ? "rgba(18,18,24,0.5)" : isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)",
    color: COLORS.textPrimary,
    fontSize: "14px",
    fontFamily: FONTS.sans,
    padding: "0 14px",
    outline: "none",
    boxSizing: "border-box" as const,
    transition: exp1.active ? `all 0.5s ${exp1.ease}` : "border-color 0.2s",
    ...(exp1.active ? { backdropFilter: "blur(20px) saturate(1.4)", WebkitBackdropFilter: "blur(20px) saturate(1.4)" } : {}),
  }

  const labelStyle: React.CSSProperties = {
    margin: "0 0 6px",
    fontFamily: FONTS.sans,
    fontSize: "12px",
    fontWeight: 500,
    color: COLORS.textTertiary,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  }

  return (
    <div style={{ padding: "40px 40px 60px", maxWidth: "560px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column", overflowY: "auto" }}>
      <h2 style={{ fontFamily: FONTS.sans, fontSize: "24px", fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 4px" }}>
        Your Profile
      </h2>
      <p style={{ margin: "0 0 32px", fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, lineHeight: 1.5 }}>
        Manage your identity and preferences on First Principle.
      </p>

      {/* Avatar + identity */}
      <div style={{ display: "flex", alignItems: "center", gap: "16px", marginBottom: "28px" }}>
        <div
          data-exp1-avatar={exp1.active ? "" : undefined}
          style={{
            width: "56px",
            height: "56px",
            borderRadius: "999px",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: exp1.active ? "rgba(212,168,83,0.08)" : isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
            border: `1px solid ${exp1.active ? "rgba(212,168,83,0.15)" : COLORS.border}`,
            flexShrink: 0,
            color: COLORS.textPrimary,
            fontFamily: FONTS.sans,
            fontSize: "18px",
            fontWeight: 700,
            transition: exp1.active ? `all 0.5s ${exp1.ease}` : undefined,
          }}
        >
          {photoURL ? (
            <img src={photoURL} alt="Avatar" width={56} height={56} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            initials
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {visibleName}
          </p>
          {email && (
            <p style={{ margin: "2px 0 0", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {email}
            </p>
          )}
        </div>
      </div>

      {/* Account fields */}
      <div style={{ display: "flex", flexDirection: "column", gap: "18px", marginBottom: "32px" }}>
        <div>
          <p style={labelStyle}>First Name</p>
          <input
            value={firstName}
            onChange={(e) => { setFirstName(e.target.value); setSavedMessage(null) }}
            placeholder="First name"
            style={fieldStyle}
          />
        </div>

        <div>
          <p style={labelStyle}>Last Name</p>
          <input
            value={lastName}
            onChange={(e) => { setLastName(e.target.value); setSavedMessage(null) }}
            placeholder="Last name"
            style={fieldStyle}
          />
        </div>

        <div>
          <p style={labelStyle}>Nickname (Optional)</p>
          <input
            value={nickname}
            onChange={(e) => { setNickname(e.target.value); setSavedMessage(null) }}
            placeholder="What should AI call you?"
            style={fieldStyle}
          />
        </div>

        <div>
          <p style={labelStyle}>Email</p>
          <input
            value={email}
            style={{ ...fieldStyle, color: COLORS.textSecondary, cursor: "default" }}
            readOnly
            tabIndex={-1}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button
            onClick={() => { void saveProfile() }}
            disabled={saving || loadingMemory}
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{
              border: exp1.active ? "1px solid rgba(212,168,83,0.2)" : "none",
              borderRadius: exp1.active ? "10px" : "8px",
              background: exp1.active ? "rgba(212,168,83,0.8)" : COLORS.textPrimary,
              color: exp1.active ? "rgba(18,18,24,0.9)" : COLORS.bg,
              fontFamily: FONTS.sans,
              fontSize: "13px",
              fontWeight: 700,
              padding: "9px 14px",
              cursor: saving || loadingMemory ? "not-allowed" : "pointer",
              opacity: saving || loadingMemory ? 0.65 : 1,
              transition: exp1.active ? `all 0.5s ${exp1.ease}` : undefined,
            }}
          >
            {saving ? "Saving..." : "Save Profile"}
          </button>
          <button
            type="button"
            onClick={() => setTutorialOpen(true)}
            data-exp1-icon-btn={exp1.active ? "" : undefined}
            style={{
              borderRadius: exp1.active ? "10px" : "8px",
              border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
              background: exp1.active ? "rgba(255,255,255,0.03)" : "transparent",
              color: COLORS.textPrimary,
              fontFamily: FONTS.sans,
              fontSize: "13px",
              fontWeight: 600,
              padding: "9px 14px",
              cursor: "pointer",
              transition: exp1.active ? `all 0.5s ${exp1.ease}` : undefined,
            }}
          >
            Replay platform tutorial
          </button>
          {loadingMemory && (
            <span style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
              Loading saved profile...
            </span>
          )}
        </div>

        {error && (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.danger }}>
            {error}
          </p>
        )}
        {savedMessage && !error && (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
            {savedMessage}
          </p>
        )}
      </div>

      {/* Appearance */}
      <div style={{ marginBottom: "32px" }}>
        <p style={{ ...labelStyle, marginBottom: "10px" }}>Appearance</p>
        <ThemeToggle />
      </div>

      {tutorialOpen && (
        <OnboardingModal
          mode="tutorial"
          onClose={() => setTutorialOpen(false)}
        />
      )}

    </div>
  )
}
