"use client"

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { Sidebar } from "@/components/app/Sidebar"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import { ChatProvider, useChat } from "@/context/ChatContext"
import { ThemeProvider, useTheme, useThemeColors, useExp1, type ThemeColors } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { ShellLayoutProvider } from "@/context/ShellLayoutContext"
import OnboardingModal from "@/components/app/OnboardingModal"
import { fetchUserMemory, fetchUserStatus, updateUserMemory, type UpdateUserMemoryInput } from "@/lib/api"
import { trackFrontendEvent } from "@/lib/frontendAnalytics"
import { setSettingsCache } from "@/lib/settingsCache"

const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const SearchModal = lazy(() => import("@/components/app/SearchModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const DeleteConfirmModal = lazy(() => import("@/components/app/DeleteConfirmModal").then((m) => ({ default: m.DeleteConfirmModal }))) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>

function hasCompletedOnboarding(memory: Record<string, unknown>): boolean {
  const completedAt = memory.onboarding_completed_at
  return typeof completedAt === "string" && completedAt.trim().length > 0
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { user, loading } = useAuth()

  useEffect(() => {
    if (!loading && !user) {
      try { sessionStorage.setItem("fp-auth-redirect", window.location.pathname) } catch {}
      window.location.href = "/"
    }
  }, [loading, user])

  if (user) return <>{children}</>
  // First visit, auth loading
  if (loading) return <div style={{ position: "fixed", inset: 0, zIndex: 60, background: COLORS.bg }} />
  // Not authenticated
  if (!user) return <div style={{ position: "fixed", inset: 0, zIndex: 60, background: COLORS.bg }} />
  return <>{children}</>
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { resolved } = useTheme()
  const exp1 = useExp1()
  const { state } = useChat()
  const { user, loading } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const { guideOpen, searchOpen } = state
  const prefetchedRef = useRef(false)
  const onboardingDoneRef = useRef(false)
  const [onboardingChecking, setOnboardingChecking] = useState(true)
  const [onboardingRequired, setOnboardingRequired] = useState(false)
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false)
  const [onboardingError, setOnboardingError] = useState<string | null>(null)
  const [memorySnapshot, setMemorySnapshot] = useState<Record<string, unknown>>({})

  /* Prefetch all dashboard routes on mount so client-side navigation is instant
     (no chunk loading delay = no flash). Like ChatGPT/Claude, pages load from cache. */
  useEffect(() => {
    const routes = ["/app", "/session", "/blocks", "/documents", "/feedback", "/settings", "/profile", "/block-lab"]
    routes.forEach((r) => router.prefetch(r))
  }, [router])

  useEffect(() => {
    if (user) return
    prefetchedRef.current = false
    onboardingDoneRef.current = false
    setOnboardingChecking(true)
    setOnboardingRequired(false)
    setOnboardingError(null)
    setOnboardingSubmitting(false)
    setMemorySnapshot({})
  }, [user])

  useEffect(() => {
    if (loading || !user) return
    if (prefetchedRef.current) return
    prefetchedRef.current = true
    setOnboardingChecking(true)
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
      .finally(() => {
        setOnboardingChecking(false)
        onboardingDoneRef.current = true
      })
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
        data-theme={resolved}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 50,
          display: "flex",
          background: COLORS.bg,
          ...(exp1.active ? {
            backgroundImage: exp1.noise,
            backgroundSize: "256px 256px",
          } : {}),
        }}
      >
        <Suspense fallback={null}>
          {guideOpen && <GoldenGuideModal COLORS={COLORS} />}
          {searchOpen && <SearchModal COLORS={COLORS} />}
          <DeleteConfirmModal COLORS={COLORS} />
        </Suspense>

        {!loading && user && onboardingChecking && !onboardingDoneRef.current && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 2400,
              background: COLORS.bg,
            }}
          />
        )}

        {!loading && user && !onboardingChecking && onboardingRequired && (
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
