"use client"

import { useThemeColors } from "@/context/ThemeContext"
import { ThemeToggle } from "@/components/app/ThemeToggle"
import { FONTS } from "@/lib/constants"

export function ProfileView() {
  const COLORS = useThemeColors()
  return (
    <div style={{ padding: "40px", maxWidth: "760px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 8px", flexShrink: 0 }}>
        Profile
      </h2>
      <p style={{ margin: "0 0 24px", fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, lineHeight: 1.5, flexShrink: 0 }}>
        Customize your profile and preferences.
      </p>

      <section
        style={{
          border: `1px solid ${COLORS.border}`,
          borderRadius: "12px",
          background: COLORS.bg,
          padding: "16px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          marginBottom: "24px",
          flexShrink: 0,
        }}
      >
        <h3 style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
          Theme
        </h3>
        <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary, lineHeight: 1.5 }}>
          Choose Dark, Light, or System to match your device. Saved automatically.
        </p>
        <ThemeToggle />
      </section>
    </div>
  )
}
