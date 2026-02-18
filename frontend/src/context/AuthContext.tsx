"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth"
import { FONTS } from "@/lib/constants"
import { firebaseAuth, firebaseConfigured, googleAuthProvider } from "@/lib/firebaseClient"

interface AuthContextValue {
  user: User | null
  loading: boolean
  isConfigured: boolean
  openLoginModal: (reason?: string) => void
  closeLoginModal: () => void
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>
  signOutUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function AuthModal({
  open,
  reason,
  onClose,
}: {
  open: boolean
  reason: string
  onClose: () => void
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signin")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setPassword("")
    setError(null)
  }, [open, mode])

  if (!open) return null

  const submitEmail = async () => {
    if (!firebaseAuth) {
      setError("Firebase is not configured. Missing NEXT_PUBLIC_FIREBASE_* environment variables.")
      return
    }
    if (!email.trim() || !password) {
      setError("Email and password are required.")
      return
    }

    setBusy(true)
    setError(null)
    try {
      if (mode === "signup") {
        await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password)
      } else {
        await signInWithEmailAndPassword(firebaseAuth, email.trim(), password)
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Authentication failed.")
    } finally {
      setBusy(false)
    }
  }

  const submitGoogle = async () => {
    if (!firebaseAuth) {
      setError("Firebase is not configured. Missing NEXT_PUBLIC_FIREBASE_* environment variables.")
      return
    }

    setBusy(true)
    setError(null)
    try {
      await signInWithPopup(firebaseAuth, googleAuthProvider)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google sign-in failed.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.72)",
        padding: "16px",
      }}
    >
      <div
        style={{
          width: "min(420px, 94vw)",
          borderRadius: "16px",
          border: "1px solid rgba(255,255,255,0.12)",
          background: "rgba(14,14,14,0.98)",
          boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
          padding: "20px",
          color: "#fff",
          fontFamily: FONTS.sans,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 600 }}>Sign in required</h2>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "rgba(255,255,255,0.65)",
              fontSize: "20px",
              cursor: "pointer",
              lineHeight: 1,
            }}
            aria-label="Close login dialog"
          >
            ×
          </button>
        </div>

        <p style={{ margin: "0 0 16px", fontSize: "13px", color: "rgba(255,255,255,0.72)" }}>
          {reason || "Please sign in to continue."}
        </p>

        <button
          type="button"
          onClick={() => void submitGoogle()}
          disabled={busy}
          style={{
            width: "100%",
            border: "1px solid rgba(255,255,255,0.16)",
            borderRadius: "10px",
            background: "rgba(255,255,255,0.06)",
            color: "#fff",
            padding: "10px 12px",
            fontSize: "14px",
            cursor: busy ? "default" : "pointer",
            opacity: busy ? 0.6 : 1,
          }}
        >
          Continue with Google
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", margin: "14px 0" }}>
          <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.12)" }} />
          <span style={{ fontSize: "12px", color: "rgba(255,255,255,0.45)" }}>or</span>
          <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.12)" }} />
        </div>

        <input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          type="email"
          autoComplete="email"
          style={{
            width: "100%",
            borderRadius: "10px",
            border: "1px solid rgba(255,255,255,0.16)",
            background: "rgba(0,0,0,0.45)",
            color: "#fff",
            padding: "10px 12px",
            fontSize: "14px",
            marginBottom: "10px",
            outline: "none",
          }}
        />
        <input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          style={{
            width: "100%",
            borderRadius: "10px",
            border: "1px solid rgba(255,255,255,0.16)",
            background: "rgba(0,0,0,0.45)",
            color: "#fff",
            padding: "10px 12px",
            fontSize: "14px",
            marginBottom: "10px",
            outline: "none",
          }}
        />

        {error ? (
          <p style={{ margin: "0 0 10px", color: "#ff8d8d", fontSize: "12px", lineHeight: 1.4 }}>{error}</p>
        ) : null}

        <button
          type="button"
          onClick={() => void submitEmail()}
          disabled={busy}
          style={{
            width: "100%",
            border: "none",
            borderRadius: "10px",
            background: "#C47500",
            color: "#fff",
            padding: "10px 12px",
            fontSize: "14px",
            fontWeight: 600,
            cursor: busy ? "default" : "pointer",
            opacity: busy ? 0.6 : 1,
          }}
        >
          {mode === "signup" ? "Create account" : "Sign in with email"}
        </button>

        <button
          type="button"
          onClick={() => setMode((m) => (m === "signin" ? "signup" : "signin"))}
          style={{
            marginTop: "10px",
            background: "transparent",
            border: "none",
            color: "rgba(255,255,255,0.75)",
            fontSize: "13px",
            cursor: "pointer",
            width: "100%",
          }}
        >
          {mode === "signin" ? "Need an account? Create one" : "Already have an account? Sign in"}
        </button>
      </div>
    </div>
  )
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(() => Boolean(firebaseAuth && firebaseConfigured))
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginReason, setLoginReason] = useState("Please sign in to continue.")

  useEffect(() => {
    if (!firebaseAuth || !firebaseConfigured) return

    const unsub = onAuthStateChanged(firebaseAuth, (nextUser) => {
      setUser(nextUser)
      setLoading(false)
    })

    return () => unsub()
  }, [])

  const openLoginModal = useCallback((reason?: string) => {
    setLoginReason(reason || "Please sign in to continue.")
    setLoginOpen(true)
  }, [])

  const closeLoginModal = useCallback(() => setLoginOpen(false), [])

  const signOutUser = useCallback(async () => {
    if (!firebaseAuth) return
    await signOut(firebaseAuth)
  }, [])

  const getIdToken = useCallback(async (forceRefresh = false) => {
    if (!firebaseAuth?.currentUser) return null
    return firebaseAuth.currentUser.getIdToken(forceRefresh)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isConfigured: firebaseConfigured,
      openLoginModal,
      closeLoginModal,
      getIdToken,
      signOutUser,
    }),
    [user, loading, openLoginModal, closeLoginModal, getIdToken, signOutUser],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthModal open={loginOpen} reason={loginReason} onClose={closeLoginModal} />
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>")
  return ctx
}
