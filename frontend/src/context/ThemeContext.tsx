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
 *  Theme system — dark / light preferences.
 *  Persists choice in localStorage. Applied ONLY to the /app
 *  page — landing / about / team etc. stay dark always.
 * ═══════════════════════════════════════════════════════════ */

export type ThemePreference = "dark" | "light" | "system" | "exp1"
export type ResolvedTheme = "dark" | "light" | "exp1"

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
  sidebarBg: "#000000",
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

/* ── Exp1 theme — Ive/Jobs-era Apple: deep blacks, frosted glass, warm accents ── */
export const EXP1_COLORS: ThemeColors = {
  bg: "#0A0A0C",
  sidebarBg: "rgba(12,12,16,0.72)",
  modalBg: "rgba(18,18,24,0.85)",
  border: "rgba(255,255,255,0.05)",
  borderLight: "rgba(255,255,255,0.08)",
  borderMedium: "rgba(255,255,255,0.10)",
  textPrimary: "rgba(255,255,255,0.95)",
  textSecondary: "rgba(255,255,255,0.55)",
  textTertiary: "rgba(255,255,255,0.32)",
  textDimmed: "rgba(255,255,255,0.24)",
  textMuted: "rgba(255,255,255,0.44)",
  accent: "#D4A853",
  accentDim: "rgba(212,168,83,0.10)",
  hover: "rgba(255,255,255,0.035)",
  active: "rgba(255,255,255,0.06)",
  danger: "#E8655A",
  iconDefault: "rgba(255,255,255,0.38)",
  iconActive: "rgba(255,255,255,0.92)",
}

/* ── Exp1 theme overrides — extra styling tokens beyond colors ── */
export interface Exp1Overrides {
  /** Whether the Exp1 theme is active */
  active: boolean
  /** Frosted glass backdrop-filter */
  glass: string
  /** Elevated glass (modals, popovers) */
  glassElevated: string
  /** Primary border radius for cards / containers */
  radius: string
  /** Smaller radius for buttons / chips */
  radiusSm: string
  /** Ambient shadow — subtle depth cue */
  shadow: string
  /** Elevated shadow — modals and floating panels */
  shadowElevated: string
  /** Default transition for interactive elements */
  transition: string
  /** Spring-like ease curve */
  ease: string
  /** Subtle background noise texture (CSS) */
  noise: string
  /** Input box background */
  inputBg: string
  /** Sidebar glass background */
  sidebarGlass: string
  /** Card / surface background */
  surfaceBg: string
}

const EXP1_INACTIVE: Exp1Overrides = {
  active: false,
  glass: "none",
  glassElevated: "none",
  radius: "12px",
  radiusSm: "8px",
  shadow: "none",
  shadowElevated: "none",
  transition: "all 0.2s cubic-bezier(0.4,0,0.2,1)",
  ease: "cubic-bezier(0.4,0,0.2,1)",
  noise: "none",
  inputBg: "transparent",
  sidebarGlass: "transparent",
  surfaceBg: "transparent",
}

const EXP1_ACTIVE: Exp1Overrides = {
  active: true,
  glass: "blur(40px) saturate(1.6)",
  glassElevated: "blur(60px) saturate(1.8)",
  radius: "20px",
  radiusSm: "12px",
  shadow: "0 1px 3px rgba(0,0,0,0.4), 0 8px 24px rgba(0,0,0,0.2)",
  shadowElevated: "0 4px 16px rgba(0,0,0,0.5), 0 24px 64px rgba(0,0,0,0.35)",
  transition: "all 0.5s cubic-bezier(0.22,1,0.36,1)",
  ease: "cubic-bezier(0.22,1,0.36,1)",
  noise: "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.03'/%3E%3C/svg%3E\")",
  inputBg: "rgba(255,255,255,0.03)",
  sidebarGlass: "rgba(12,12,16,0.72)",
  surfaceBg: "rgba(255,255,255,0.025)",
}

/** Returns the color palette matching the current theme.
 *  Must be called within a ThemeProvider. */
export function useThemeColors(): ThemeColors {
  const { resolved } = useTheme()
  if (resolved === "exp1") return EXP1_COLORS
  return resolved === "dark" ? DARK_COLORS : LIGHT_COLORS
}

/** Convenience: returns `true` when resolved theme is dark (exp1 is also dark-based) */
export function useIsDark(): boolean {
  const { resolved } = useTheme()
  return resolved === "dark" || resolved === "exp1"
}

/** Returns Exp1 style overrides (inactive no-ops when not in exp1 mode) */
export function useExp1(): Exp1Overrides {
  const { resolved } = useTheme()
  return resolved === "exp1" ? EXP1_ACTIVE : EXP1_INACTIVE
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
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function readStoredPreference(): ThemePreference {
  if (typeof window === "undefined") return "dark"
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === "dark" || stored === "light" || stored === "system" || stored === "exp1") return stored
  } catch {}
  return "dark"
}

/* ── Provider ── */

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  /* Read the stored preference on the client; default to dark on server render. */
  const [preference, setPreferenceState] = useState<ThemePreference>(() => readStoredPreference())
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme())
  const resolved: ResolvedTheme = preference === "system" ? systemTheme : preference === "exp1" ? "exp1" : preference

  /* React to preference changes and system theme changes */
  useEffect(() => {
    if (preference !== "system") return
    const syncSystemTheme = () => setSystemTheme(getSystemTheme())
    syncSystemTheme()
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const handler = () => setSystemTheme(getSystemTheme())
    mq.addEventListener("change", handler)
    return () => mq.removeEventListener("change", handler)
  }, [preference])

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref)
    if (pref === "system") {
      setSystemTheme(getSystemTheme())
    }
    try {
      localStorage.setItem(STORAGE_KEY, pref)
    } catch {}
  }, [])

  const value = useMemo(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference],
  )

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  )
}
