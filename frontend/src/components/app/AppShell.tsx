"use client"

import { lazy, Suspense, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Sidebar } from "@/components/app/Sidebar"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import { ChatProvider, useChat } from "@/context/ChatContext"
import { ThemeProvider, useThemeColors, type ThemeColors } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"

const GoldenGuideModal = lazy(() => import("@/components/app/GoldenGuideModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const SearchModal = lazy(() => import("@/components/app/SearchModal")) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>
const DeleteConfirmModal = lazy(() => import("@/components/app/DeleteConfirmModal").then((m) => ({ default: m.DeleteConfirmModal }))) as React.LazyExoticComponent<React.ComponentType<{ COLORS: ThemeColors }>>

function AuthGate({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const router = useRouter()
  const { user, loading, openLoginModal } = useAuth()

  useEffect(() => {
    if (!loading && !user) {
      openLoginModal("Sign in to access the app.")
      setTimeout(() => router.replace("/"), 50)
    }
  }, [loading, user, openLoginModal, router])

  if (loading || !user) {
    return <div style={{ position: "fixed", inset: 0, zIndex: 60, background: COLORS.bg }} />
  }

  return <>{children}</>
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const COLORS = useThemeColors()
  const { state } = useChat()
  const { guideOpen, searchOpen } = state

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
