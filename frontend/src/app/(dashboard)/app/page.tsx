"use client"

import { Suspense } from "react"
import { AppContentRouter } from "@/components/app/AppContentRouter"
import { useThemeColors } from "@/context/ThemeContext"

function SuspenseFallback() {
  const COLORS = useThemeColors()
  return <div style={{ flex: 1, minHeight: 0, background: COLORS.bg }} />
}

export default function AppPage() {
  return (
    <Suspense fallback={<SuspenseFallback />}>
      <AppContentRouter />
    </Suspense>
  )
}
