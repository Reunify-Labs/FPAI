"use client"

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react"

/** Delay before showing unauthenticated overlay/redirect so auth persistence can restore (avoids sidebar flash). */
const AUTH_SETTLE_MS = 220
import { usePathname } from "next/navigation"
import { Sidebar } from "@/components/app/Sidebar"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import { ChatProvider, useChat } from "@/context/ChatContext"
import { ThemeProvider, useThemeColors, type ThemeColors } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { ShellLayoutProvider } from "@/context/ShellLayoutContext"
import OnboardingModal from "@/components/app/OnboardingModal"
import { fetchUserMemory, fetchUserStatus, updateUserMemory, type UpdateUserMemoryInput } from "@/lib/api"
import { trackFrontendEvent } from "@/lib/frontendAnalytics"
import { getSettingsCache, setSettingsCache } from "@/lib/settingsCache"

const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const SearchModal = lazy(() => import("@/components/app/SearchModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const DeleteConfirmModal = lazy(() => import("@/components/app/DeleteConfirmModal").then((m) => ({ default: m.DeleteConfirmModal }))) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>

function hasCompletedOnboarding(memory: Record<string, unknown>): boolean {
  const completedAt = memory.onboarding_completed_at
  return typeof completedAt === "string" && completedAt.trim().length > 0
}

function readCachedOnboardingSnapshot(): { required: boolean; memory: Record<string, unknown> } {
  const cached = getSettingsCache()
  const memory = cached?.memory ?? {}
  return {
    required: !hasCompletedOnboarding(memory),
    memory,
  }
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { user, loading } = useAuth()
  const [showUnauthOverlay, setShowUnauthOverlay] = useState(false)
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (loading || user) {
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current)
        settleTimerRef.current = null
      }
      setShowUnauthOverlay(false)
      return
    }
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null
      setShowUnauthOverlay(true)
      try { sessionStorage.setItem("fp-auth-redirect", window.location.pathname) } catch {}
      window.location.href = "/"
    }, AUTH_SETTLE_MS)
    return () => {
      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current)
        settleTimerRef.current = null
      }
    }
  }, [loading, user])

  const renderGateStatus = (message: string) => (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: COLORS.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <span
        style={{
          color: COLORS.textSecondary,
          fontSize: "14px",
          fontFamily: "var(--font-geist-sans), sans-serif",
          letterSpacing: "0.01em",
        }}
      >
        {message}
      </span>
    </div>
  )

  // Always render the shell (sidebar, main, topbar, input) so it stays visible and cached.
  // Only show redirect overlay after auth has "settled" as unauthenticated (short delay
  // so Firebase persistence can restore the session and we don't flash-hide the sidebar).
  return (
    <>
      {children}
      {showUnauthOverlay ? renderGateStatus("Redirecting to sign-in...") : null}
    </>
  )
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { state } = useChat()
  const { user, loading } = useAuth()
  const pathname = usePathname()
  const { guideOpen, searchOpen } = state
  const cachedOnboarding = useRef(readCachedOnboardingSnapshot())
  const prefetchedRef = useRef(false)
  const [onboardingRequired, setOnboardingRequired] = useState(cachedOnboarding.current.required)
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false)
  const [onboardingError, setOnboardingError] = useState<string | null>(null)
  const [memorySnapshot, setMemorySnapshot] = useState<Record<string, unknown>>(cachedOnboarding.current.memory)

  useEffect(() => {
    if (user) return
    prefetchedRef.current = false
    setOnboardingRequired(false)
    setOnboardingError(null)
    setOnboardingSubmitting(false)
    setMemorySnapshot({})
  }, [user])

  useEffect(() => {
    if (loading || !user) return
    if (prefetchedRef.current) return
    prefetchedRef.current = true
    void Promise.all([fetchUserMemory(), fetchUserStatus()])
      .then(([memoryRes, statusRes]) => {
        setSettingsCache({
          memory: memoryRes.memory,
          hasMemory: memoryRes.hasMemory,
          tokenUsage: statusRes.usage,
          storageUsage: statusRes.storage,
        })
        setMemorySnapshot(memoryRes.memory)
        setOnboardingRequired(!hasCompletedOnboarding(memoryRes.memory))
      })
      .catch(() => {})
  }, [loading, user])

  const handleOnboardingSubmit = useCallback(async (payload: UpdateUserMemoryInput) => {
    setOnboardingSubmitting(true)
    setOnboardingError(null)
    try {
      const response = await updateUserMemory(payload)
      setMemorySnapshot(response.memory)
      setSettingsCache({
        memory: response.memory,
        hasMemory: response.hasMemory,
      })
      setOnboardingRequired(!hasCompletedOnboarding(response.memory))
    } catch (error) {
      setOnboardingError(error instanceof Error ? error.message : "Failed to save onboarding")
    } finally {
      setOnboardingSubmitting(false)
    }
  }, [])

  useEffect(() => {
    if (loading || !user) return
    trackFrontendEvent({
      name: "navigation.page_view",
      surface: "app_shell",
      pagePath: pathname || "/app",
      outcome: "success",
    })
  }, [loading, user, pathname])

  return (
    <AuthGate>
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 50,
          display: "flex",
          background: COLORS.bg,
        }}
      >
        <Suspense fallback={null}>
          {guideOpen && <GoldenGuideModal COLORS={COLORS} />}
          {searchOpen && <SearchModal COLORS={COLORS} />}
          <DeleteConfirmModal COLORS={COLORS} />
        </Suspense>

        {!loading && user && onboardingRequired && (
          <OnboardingModal
            mode="onboarding"
            initialMemory={memorySnapshot}
            submitting={onboardingSubmitting}
            errorMessage={onboardingError}
            onSubmit={handleOnboardingSubmit}
          />
        )}

        <Sidebar />

        <main
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            background: COLORS.bg,
          }}
        >
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", background: COLORS.bg, contain: "paint" }}>
            <ErrorBoundary>{children}</ErrorBoundary>
          </div>
        </main>
      </div>
    </AuthGate>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ChatProvider>
        <ShellLayoutProvider inShell={true}>
          <ShellInner>{children}</ShellInner>
        </ShellLayoutProvider>
      </ChatProvider>
    </ThemeProvider>
  )
}
