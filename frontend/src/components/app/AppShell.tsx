"use client"

import { lazy, Suspense, useEffect } from "react"
import { Sidebar } from "@/components/app/Sidebar"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import { RouteStatusSurface } from "@/components/app/RouteStatusSurface"
import { ChatProvider, useChat } from "@/context/ChatContext"
import { ThemeProvider, useThemeColors, type ThemeColors } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"

const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const SearchModal = lazy(() => import("@/components/app/SearchModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const DeleteConfirmModal = lazy(() => import("@/components/app/DeleteConfirmModal").then((m) => ({ default: m.DeleteConfirmModal }))) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>

function AuthGate({ children, skipSkeleton }: { children: React.ReactNode; skipSkeleton?: boolean }) {
  const COLORS = useThemeColors()
  const { user, loading, openLoginModal, isConfigured } = useAuth()

  useEffect(() => {
    if (!loading && !user) {
      openLoginModal("Sign in to access the app.")
    }
  }, [loading, user, openLoginModal])

  const gateShellStyle: React.CSSProperties = {
    position: "fixed",
    inset: 0,
    zIndex: 50,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: COLORS.bg,
    padding: "24px",
  }

  if (loading) {
    return <div style={{ position: "fixed", inset: 0, zIndex: 60, background: COLORS.bg }} />
  }

  if (!user) {
    return (
      <RouteStatusSurface
        colors={COLORS}
        title="Sign in required"
        message="Please sign in to access your sessions and chats."
        detail={!isConfigured ? "Firebase auth is not configured in this environment." : null}
        actionLabel="Open Login"
        onAction={() => openLoginModal("Sign in to access the app.")}
        tone="neutral"
        shellStyle={gateShellStyle}
      />
    )
  }

  return <>{children}</>
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { state } = useChat()
  const { guideOpen, searchOpen } = state

  return (
    <AuthGate skipSkeleton>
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
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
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
        <ShellInner>{children}</ShellInner>
      </ChatProvider>
    </ThemeProvider>
  )
}
