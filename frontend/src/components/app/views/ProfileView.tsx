"use client"

import { useState, useMemo, useEffect } from "react"
import { useThemeColors, useIsDark } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { ThemeToggle } from "@/components/app/ThemeToggle"
import { FONTS } from "@/lib/constants"
import { readProfileCache } from "@/lib/profileCache"

export function ProfileView() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const { user } = useAuth()

  /* Use cached profile so page shows immediately (same as New Block / Blocks). Only changes on refresh. */
  const cached = useMemo(() => readProfileCache(), [])

  const email = user?.email ?? cached?.email ?? ""
  const displayName = user?.displayName?.trim() ?? cached?.displayName ?? ""
  const photoURL = user?.photoURL ?? cached?.photoURL ?? ""
  const initials = (displayName || email.split("@")[0] || "U")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || "")
    .join("")

  const [nameValue, setNameValue] = useState(displayName)
  useEffect(() => {
    setNameValue(displayName)
  }, [displayName])

  const fieldStyle: React.CSSProperties = {
    width: "100%",
    height: "42px",
    borderRadius: "10px",
    border: `1px solid ${COLORS.border}`,
    background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)",
    color: COLORS.textPrimary,
    fontSize: "14px",
    fontFamily: FONTS.sans,
    padding: "0 14px",
    outline: "none",
    boxSizing: "border-box" as const,
    transition: "border-color 0.2s",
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
          style={{
            width: "56px",
            height: "56px",
            borderRadius: "999px",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
            border: `1px solid ${COLORS.border}`,
            flexShrink: 0,
            color: COLORS.textPrimary,
            fontFamily: FONTS.sans,
            fontSize: "18px",
            fontWeight: 700,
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
            {displayName || email.split("@")[0] || "Builder"}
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
          <p style={labelStyle}>Display Name</p>
          <input
            value={nameValue}
            onChange={(e) => setNameValue(e.target.value)}
            placeholder="Not set"
            style={fieldStyle}
            readOnly
          />
          <p style={{ margin: "4px 0 0", fontFamily: FONTS.sans, fontSize: "11px", color: COLORS.textTertiary }}>
            Editable name support coming soon.
          </p>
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
      </div>

      {/* Appearance */}
      <div style={{ marginBottom: "32px" }}>
        <p style={{ ...labelStyle, marginBottom: "10px" }}>Appearance</p>
        <ThemeToggle />
      </div>

    </div>
  )
}
