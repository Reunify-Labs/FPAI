"use client"

import { Suspense } from "react"
import { AppContentRouter } from "@/components/app/AppContentRouter"
import ChatInput from "@/components/app/ChatInput"
import { useThemeColors } from "@/context/ThemeContext"

function SuspenseFallback() {
  const COLORS = useThemeColors()
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", background: COLORS.bg, position: "relative", overflow: "hidden" }}>
      <div style={{ flex: 1, minHeight: 0, background: COLORS.bg }} />
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: "6px", pointerEvents: "none", zIndex: 10 }}>
        <div style={{ pointerEvents: "auto" }}>
          <ChatInput />
        </div>
      </div>
    </div>
  )
}

export default function AppPage() {
  return (
    <Suspense fallback={<SuspenseFallback />}>
      <AppContentRouter />
    </Suspense>
  )
}
