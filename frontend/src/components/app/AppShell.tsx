"use client"

import { lazy, Suspense, useEffect, useRef } from "react"
import { Sidebar } from "@/components/app/Sidebar"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import { ChatProvider, useChat } from "@/context/ChatContext"
import { ThemeProvider, useThemeColors, type ThemeColors } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { ShellLayoutProvider } from "@/context/ShellLayoutContext"
import { fetchUserMemory, fetchUserStatus } from "@/lib/api"
import { setSettingsCache } from "@/lib/settingsCache"

const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const SearchModal = lazy(() => import("@/components/app/SearchModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const DeleteConfirmModal = lazy(() => import("@/components/app/DeleteConfirmModal").then((m) => ({ default: m.DeleteConfirmModal }))) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>

function AuthGate({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { user, loading } = useAuth()
  const hadUserRef = useRef(false)
  if (user) hadUserRef.current = true

  useEffect(() => {
    if (!loading && !user) {
      try { sessionStorage.setItem("fp-auth-redirect", window.location.pathname) } catch {}
      window.location.href = "/"
    }
  }, [loading, user])

  // Once authenticated, never show the blank gate — redirect effect handles sign-out
  if (hadUserRef.current) return <>{children}</>
  // First visit, auth loading
  if (loading) return <div style={{ position: "fixed", inset: 0, zIndex: 60, background: COLORS.bg }} />
  // Not authenticated
  if (!user) return <div style={{ position: "fixed", inset: 0, zIndex: 60, background: COLORS.bg }} />
  return <>{children}</>
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { state } = useChat()
  const { user, loading } = useAuth()
  const { guideOpen, searchOpen } = state
  const prefetchedRef = useRef(false)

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
        })
      })
      .catch(() => {})
  }, [loading, user])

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
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", background: COLORS.bg }}>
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
