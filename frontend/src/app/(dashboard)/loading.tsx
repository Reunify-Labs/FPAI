"use client"

import { useThemeColors } from "@/context/ThemeContext"

/**
 * Dashboard loading fallback — creates a Suspense boundary for page transitions.
 * Prevents the "black flash" when navigating between dashboard routes by
 * showing the theme-matched background while the new page chunk loads.
 */
export default function DashboardLoading() {
  const COLORS = useThemeColors()
  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        background: COLORS.bg,
      }}
    />
  )
}
