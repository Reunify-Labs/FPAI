"use client"

import { useThemeColors } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"

export function FeedbackView() {
  const COLORS = useThemeColors()
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", padding: "40px" }}>
      <div style={{ textAlign: "center", maxWidth: "400px" }}>
        <div
          style={{
            width: "64px",
            height: "64px",
            borderRadius: "16px",
            background: "rgba(255,255,255,0.05)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "0 auto 20px",
          }}
        >
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={COLORS.iconDefault} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14z" />
            <path d="M7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" />
          </svg>
        </div>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: "24px", fontWeight: 600, color: COLORS.textPrimary, marginBottom: "10px" }}>
          Feedback
        </h2>
        <p style={{ color: COLORS.textTertiary, fontSize: "15px", fontFamily: FONTS.sans, lineHeight: 1.6 }}>
          Share your thoughts and help us improve. Feedback form coming soon.
        </p>
      </div>
    </div>
  )
}
