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

const inputBase =
  "w-full h-12 rounded-xl border bg-white/5 text-white text-[15px] px-4 box-border outline-none transition-all duration-200 font-[inherit] placeholder:text-white/40 " +
  "border-white/20 hover:border-white/30 hover:bg-white/[0.07] focus:border-white/50 focus:bg-white/[0.08] focus:ring-2 focus:ring-white/20"

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="20" height="20" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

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
    <div className="fixed inset-0 z-[2200] flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
      <div
        className="w-[min(420px,94vw)] rounded-2xl border border-white/[0.12] bg-black/80 backdrop-blur-xl p-6 sm:p-8 box-border"
        style={{
          boxShadow:
            "0 0 0 1px rgba(255,255,255,0.06), 0 24px 64px -12px rgba(0,0,0,0.6), 0 0 32px -8px rgba(255,255,255,0.08)",
        }}
      >
        <div className="flex items-center justify-between mb-2">
          <h2 className="m-0 font-[var(--font-source-sans)] text-xl font-semibold text-white">
            Sign in required
          </h2>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-white/20 bg-white/5 text-white/90 text-xl leading-none inline-flex items-center justify-center cursor-pointer transition-colors duration-200 hover:bg-white/10 hover:border-white/30"
            aria-label="Close login dialog"
          >
            ×
          </button>
        </div>

        <p className="m-0 mb-4 font-[var(--font-source-sans)] text-[14px] text-white/70">
          {reason || "Please sign in to continue."}
        </p>

        <button
          type="button"
          onClick={() => void submitGoogle()}
          disabled={busy}
          className="w-full h-12 rounded-xl border border-white/20 bg-white/5 text-white flex items-center justify-center gap-3 px-4 font-[var(--font-source-sans)] text-[15px] transition-all duration-200 hover:border-white/30 hover:bg-white/[0.08] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:border-white/20 disabled:hover:bg-white/5"
        >
          <GoogleIcon className="shrink-0" />
          Continue with Google
        </button>

        <div className="flex items-center gap-3 my-4">
          <div className="flex-1 h-px bg-white/15" />
          <span className="text-[12px] text-white/45 font-[var(--font-source-sans)]">or</span>
          <div className="flex-1 h-px bg-white/15" />
        </div>

        <div className="space-y-3">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            type="email"
            autoComplete="email"
            className={inputBase}
          />
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            className={inputBase}
          />
        </div>

        {error ? (
          <p className="mt-3 mb-0 text-[#ff8d8d] text-[13px] leading-snug">{error}</p>
        ) : null}

        <button
          type="button"
          onClick={() => void submitEmail()}
          disabled={busy}
          className="mt-4 w-full h-12 rounded-full border border-[#BCBCBC] bg-white/90 text-black font-[var(--font-ar-one-sans)] text-[15px] font-semibold transition-all duration-200 hover:bg-white hover:shadow-[0_0_20px_rgba(255,255,255,0.2)] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:bg-white/90 disabled:hover:shadow-none"
        >
          {mode === "signup" ? "Create account" : "Sign in with email"}
        </button>

        <button
          type="button"
          onClick={() => setMode((m) => (m === "signin" ? "signup" : "signin"))}
          className="mt-3 w-full bg-transparent border-0 text-white/75 text-[13px] cursor-pointer font-[var(--font-source-sans)] hover:text-white/95 transition-colors"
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
