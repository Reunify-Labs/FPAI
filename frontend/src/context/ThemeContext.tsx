"use client"

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react"
import type { CSSProperties } from "react"

/* ═══════════════════════════════════════════════════════════
 *  Theme system — supports dark / light / system preferences.
 *  Persists choice in localStorage.  Applied ONLY to the /app
 *  page — landing / about / team etc. stay dark always.
 * ═══════════════════════════════════════════════════════════ */

export type ThemePreference = "dark" | "light" | "system"
export type ResolvedTheme = "dark" | "light"

interface ThemeContextValue {
  preference: ThemePreference
  resolved: ResolvedTheme
  setPreference: (pref: ThemePreference) => void
}

const STORAGE_KEY = "fp-theme-preference"

const ThemeContext = createContext<ThemeContextValue>({
  preference: "dark",
  resolved: "dark",
  setPreference: () => {},
})

export function useTheme() {
  return useContext(ThemeContext)
}

/* ── Color palettes ── */

export interface ThemeColors {
  bg: string
  sidebarBg: string
  modalBg: string
  border: string
  borderLight: string
  borderMedium: string
  textPrimary: string
  textSecondary: string
  textTertiary: string
  textDimmed: string
  textMuted: string
  accent: string
  accentDim: string
  hover: string
  active: string
  danger: string
  iconDefault: string
  iconActive: string
}

export const DARK_COLORS: ThemeColors = {
  bg: "#000000",
  sidebarBg: "#0A0A0A",
  modalBg: "#0E0E0E",
  border: "rgba(255,255,255,0.06)",
  borderLight: "rgba(255,255,255,0.1)",
  borderMedium: "rgba(255,255,255,0.12)",
  textPrimary: "#FFFFFF",
  textSecondary: "rgba(255,255,255,0.6)",
  textTertiary: "rgba(255,255,255,0.4)",
  textDimmed: "rgba(255,255,255,0.35)",
  textMuted: "rgba(255,255,255,0.55)",
  accent: "#C47500",
  accentDim: "rgba(196,117,0,0.12)",
  hover: "rgba(255,255,255,0.04)",
  active: "rgba(255,255,255,0.08)",
  danger: "#ff6b6b",
  iconDefault: "rgba(255,255,255,0.5)",
  iconActive: "#FFFFFF",
}

export const LIGHT_COLORS: ThemeColors = {
  bg: "#FFFFFF",
  sidebarBg: "#F5F5F5",
  modalBg: "#F0F0F0",
  border: "rgba(0,0,0,0.08)",
  borderLight: "rgba(0,0,0,0.1)",
  borderMedium: "rgba(0,0,0,0.14)",
  textPrimary: "#1A1A1A",
  textSecondary: "rgba(0,0,0,0.6)",
  textTertiary: "rgba(0,0,0,0.4)",
  textDimmed: "rgba(0,0,0,0.35)",
  textMuted: "rgba(0,0,0,0.55)",
  accent: "#C47500",
  accentDim: "rgba(196,117,0,0.10)",
  hover: "rgba(0,0,0,0.04)",
  active: "rgba(0,0,0,0.08)",
  danger: "#e53e3e",
  iconDefault: "rgba(0,0,0,0.45)",
  iconActive: "#1A1A1A",
}

/** Returns the color palette matching the current theme.
 *  Must be called within a ThemeProvider. */
export function useThemeColors(): ThemeColors {
  const { resolved } = useTheme()
  return resolved === "dark" ? DARK_COLORS : LIGHT_COLORS
}

/** Convenience: returns `true` when resolved theme is dark */
export function useIsDark(): boolean {
  return useTheme().resolved === "dark"
}

/** Logo / icon filter: inverts to white for dark mode, keeps dark for light */
export function useLogoFilter(): CSSProperties {
  const dark = useIsDark()
  return dark
    ? { filter: "brightness(0) invert(1)", opacity: 0.9 }
    : { filter: "none", opacity: 0.9 }
}

/* ── Helpers ── */

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "dark"
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark"
}

function resolve(pref: ThemePreference): ResolvedTheme {
  if (pref === "system") return getSystemTheme()
  return pref
}

/* ── Provider ── */

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  /* Always start as "dark" on the server/first render — avoids hydration mismatch.
     Real preference is applied in the mount effect below. */
  const [preference, setPreferenceState] = useState<ThemePreference>("dark")
  const [resolved, setResolved] = useState<ResolvedTheme>("dark")

  /* Hydrate from localStorage after first render (client-only) */
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === "dark" || stored === "light" || stored === "system") {
      setPreferenceState(stored)
      setResolved(resolve(stored))
    }
  }, [])

  /* React to preference changes */
  useEffect(() => {
    setResolved(resolve(preference))
  }, [preference])

  /* Listen for OS theme changes when preference is "system" */
  useEffect(() => {
    if (preference !== "system") return
    const mq = window.matchMedia("(prefers-color-scheme: light)")
    const handler = () => setResolved(resolve("system"))
    mq.addEventListener("change", handler)
    return () => mq.removeEventListener("change", handler)
  }, [preference])

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref)
    setResolved(resolve(pref))
    localStorage.setItem(STORAGE_KEY, pref)
  }, [])

  const value = useMemo(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference],
  )

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  )
}
