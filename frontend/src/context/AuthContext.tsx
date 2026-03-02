"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth"
import { firebaseAuth, firebaseConfigured, googleAuthProvider } from "@/lib/firebaseClient"
import { AUTH_EXPIRED_EVENT } from "@/lib/authEvents"

interface AuthContextValue {
  user: User | null
  loading: boolean
  isConfigured: boolean
  openLoginModal: (reason?: string, redirectAfterLogin?: string) => void
  closeLoginModal: () => void
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>
  signOutUser: () => Promise<void>
  refreshAccess: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const fontSans = "var(--font-source-sans), 'Source Sans 3', sans-serif"
const fontMono = "var(--font-ar-one-sans), 'AR One Sans', sans-serif"

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: "48px",
  borderRadius: "12px",
  border: "1px solid rgba(255,255,255,0.2)",
  background: "rgba(255,255,255,0.05)",
  color: "#FFFFFF",
  fontSize: "15px",
  padding: "0 16px",
  boxSizing: "border-box",
  outline: "none",
  fontFamily: fontSans,
  marginBottom: "12px",
  transition: "border-color 0.2s, background 0.2s",
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden style={{ flexShrink: 0 }}>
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

function formatAccessMessage(reasonCode: string | null): string | null {
  if (!reasonCode) return null
  const code = reasonCode.trim().toUpperCase()
  if (!code) return null
  if (code === "BETA_ACCESS_REQUIRED") return "Invite required for beta access."
  if (code === "INVITE_INVALID") return "This invite link is invalid."
  if (code === "INVITE_EXPIRED") return "This invite link has expired."
  if (code === "INVITE_ALREADY_USED") return "This invite link has already been used."
  return reasonCode
}

function getErrorReasonCode(error: unknown): string {
  if (error instanceof ApiError) {
    return error.code || error.reasonCode || "ACCESS_CHECK_FAILED"
  }
  if (error instanceof Error && error.message.trim()) return error.message.trim()
  return "ACCESS_CHECK_FAILED"
}

function AuthModal({
  open,
  reason,
  hasInviteToken,
  onClose,
}: {
  open: boolean
  reason: string
  hasInviteToken: boolean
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
  }, [open, mode, hasInviteToken])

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
    if (mode === "signup" && !hasInviteToken) {
      setError("A valid invite link is required to create a beta account.")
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
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.7)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        padding: "16px",
        cursor: "pointer",
      }}
    >
      <div
        data-fpai-modal
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(420px, 94vw)",
          cursor: "default",
          borderRadius: "16px",
          border: "1px solid rgba(255,255,255,0.12)",
          background: "rgba(0,0,0,0.8)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          padding: "24px 32px",
          boxSizing: "border-box",
          boxShadow:
            "0 0 0 1px rgba(255,255,255,0.06), 0 24px 64px -12px rgba(0,0,0,0.6), 0 0 32px -8px rgba(255,255,255,0.08)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
          <h2
            style={{
              margin: 0,
              fontFamily: fontSans,
              fontSize: "20px",
              fontWeight: 600,
              color: "#FFFFFF",
            }}
          >
            Sign in required
          </h2>
          <button
            onClick={onClose}
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.2)",
              background: "rgba(255,255,255,0.05)",
              color: "rgba(255,255,255,0.9)",
              fontSize: "20px",
              lineHeight: 1,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              transition: "background 0.2s, border-color 0.2s",
            }}
            aria-label="Close login dialog"
          >
            ×
          </button>
        </div>

        <p
          style={{
            margin: "0 0 16px 0",
            fontFamily: fontSans,
            fontSize: "14px",
            color: "rgba(255,255,255,0.7)",
          }}
        >
          {reason || "Please sign in to continue."}
        </p>

        <button
          type="button"
          onClick={() => void submitGoogle()}
          disabled={busy}
          style={{
            width: "100%",
            height: "48px",
            borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.2)",
            background: "rgba(255,255,255,0.05)",
            color: "#FFFFFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "12px",
            padding: "0 16px",
            fontFamily: fontSans,
            fontSize: "15px",
            cursor: busy ? "not-allowed" : "pointer",
            opacity: busy ? 0.6 : 1,
            transition: "border-color 0.2s, background 0.2s",
          }}
        >
          <GoogleIcon />
          Continue with Google
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "16px 0" }}>
          <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.15)" }} />
          <span style={{ fontSize: "12px", color: "rgba(255,255,255,0.45)", fontFamily: fontSans }}>or</span>
          <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.15)" }} />
        </div>

        <input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          type="email"
          autoComplete="email"
          style={inputStyle}
        />
        <input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          style={{ ...inputStyle, marginBottom: 0 }}
        />

        {mode === "signup" && !hasInviteToken ? (
          <p style={{ margin: "0 0 10px", color: "#ffcf9a", fontSize: "12px", lineHeight: 1.4 }}>
            Invite link required to create a beta account.
          </p>
        ) : null}

        {error ? (
          <p style={{ margin: "12px 0 0 0", color: "#ff8d8d", fontSize: "13px", lineHeight: 1.4 }}>{error}</p>
        ) : null}

        <button
          type="button"
          onClick={() => void submitEmail()}
          disabled={busy}
          style={{
            marginTop: "16px",
            width: "100%",
            height: "48px",
            borderRadius: "999px",
            border: "1px solid #BCBCBC",
            background: "rgba(255,255,255,0.9)",
            color: "#000000",
            fontFamily: fontMono,
            fontSize: "15px",
            fontWeight: 600,
            cursor: busy ? "not-allowed" : "pointer",
            opacity: busy ? 0.6 : 1,
            transition: "background 0.2s, box-shadow 0.2s",
          }}
        >
          {mode === "signup" ? "Create account" : "Sign in with email"}
        </button>

        <button
          type="button"
          onClick={() => setMode((m) => (m === "signin" ? "signup" : "signin"))}
          style={{
            marginTop: "12px",
            width: "100%",
            background: "transparent",
            border: "none",
            color: "rgba(255,255,255,0.75)",
            fontSize: "13px",
            cursor: "pointer",
            fontFamily: fontSans,
            transition: "color 0.2s",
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
  const [betaAccess, setBetaAccess] = useState(false)
  const [betaLoading, setBetaLoading] = useState(false)
  const [betaReason, setBetaReason] = useState<string | null>(null)
  const [inviteTokenPresent, setInviteTokenPresent] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginReason, setLoginReason] = useState("Please sign in to continue.")
  const [pendingRedirect, setPendingRedirect] = useState<string | null>(null)
  const [authBannerMessage, setAuthBannerMessage] = useState<string | null>(null)
  const authBannerTimerRef = useRef<number | null>(null)

  const syncAccessForCurrentUser = useCallback(async () => {
    const currentUser = firebaseAuth?.currentUser
    if (!currentUser) {
      setBetaAccess(false)
      setBetaReason(null)
      setBetaLoading(false)
      setInviteTokenPresent(Boolean(getInviteToken()))
      return
    }

    const tokenFromHash = captureInviteFromHash()
    const storedInviteToken = tokenFromHash || getInviteToken()
    setInviteTokenPresent(Boolean(storedInviteToken))
    setBetaLoading(true)

    try {
      const access = await fetchAccessStatus()
      if (access.betaAccess) {
        setBetaAccess(true)
        setBetaReason(access.reasonCode)
        return
      }

      if (storedInviteToken) {
        await redeemInviteToken(storedInviteToken)
        await currentUser.getIdToken(true)
        clearInviteToken()
        setInviteTokenPresent(false)

        const refreshed = await fetchAccessStatus()
        setBetaAccess(refreshed.betaAccess)
        setBetaReason(refreshed.reasonCode)
        return
      }

      setBetaAccess(false)
      setBetaReason(access.reasonCode || "BETA_ACCESS_REQUIRED")
    } catch (error) {
      setBetaAccess(false)
      setBetaReason(getErrorReasonCode(error))
    } finally {
      setBetaLoading(false)
    }
  }, [])

  useEffect(() => {
    const token = captureInviteFromHash() || getInviteToken()
    setInviteTokenPresent(Boolean(token))
  }, [])

  useEffect(() => {
    if (!firebaseAuth || !firebaseConfigured) return

    const unsub = onAuthStateChanged(firebaseAuth, (nextUser) => {
      setUser(nextUser)
      setLoading(false)
      if (!nextUser) {
        setBetaAccess(false)
        setBetaReason(null)
        setBetaLoading(false)
        setInviteTokenPresent(Boolean(getInviteToken()))
        return
      }
      void syncAccessForCurrentUser()
    })

    return () => unsub()
  }, [syncAccessForCurrentUser])

  /* Pick up redirect signal from protected pages that bounced us here.
     Only act on it once auth loading is done and user is NOT logged in. */
  const pickedUpRedirectRef = useRef(false)
  useEffect(() => {
    if (loading || pickedUpRedirectRef.current) return
    try {
      const redirect = sessionStorage.getItem("fp-auth-redirect")
      if (redirect) {
        sessionStorage.removeItem("fp-auth-redirect")
        pickedUpRedirectRef.current = true
        if (!user) {
          setPendingRedirect(redirect)
          setLoginReason("Sign in to access the app.")
          setLoginOpen(true)
        } else {
          window.location.href = redirect
        }
      }
    } catch {}
  }, [loading, user])

  const refreshAccess = useCallback(async () => {}, [])

  const openLoginModal = useCallback((reason?: string, redirectAfterLogin?: string) => {
    setLoginReason(reason || "Please sign in to continue.")
    if (redirectAfterLogin) setPendingRedirect(redirectAfterLogin)
    setLoginOpen(true)
  }, [betaReason])

  const closeLoginModal = useCallback(() => setLoginOpen(false), [])

  const dismissAuthBanner = useCallback(() => {
    setAuthBannerMessage(null)
    if (typeof window !== "undefined" && authBannerTimerRef.current != null) {
      window.clearTimeout(authBannerTimerRef.current)
      authBannerTimerRef.current = null
    }
  }, [])

  const showAuthBanner = useCallback((message?: string) => {
    const next = message?.trim() || "Session expired, please sign in again."
    setAuthBannerMessage(next)
    if (typeof window !== "undefined") {
      if (authBannerTimerRef.current != null) {
        window.clearTimeout(authBannerTimerRef.current)
      }
      authBannerTimerRef.current = window.setTimeout(() => {
        setAuthBannerMessage(null)
        authBannerTimerRef.current = null
      }, 9000)
    }
  }, [])

  useEffect(() => {
    if (typeof window === "undefined") return
    const onAuthExpired = (event: Event) => {
      const custom = event as CustomEvent<{ message?: string }>
      showAuthBanner(custom.detail?.message)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired as EventListener)
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired as EventListener)
    }
  }, [showAuthBanner])

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && authBannerTimerRef.current != null) {
        window.clearTimeout(authBannerTimerRef.current)
      }
    }
  }, [])

  /* After successful login, navigate to pending redirect */
  useEffect(() => {
    if (user && pendingRedirect) {
      const dest = pendingRedirect
      setPendingRedirect(null)
      window.location.href = dest
    }
  }, [user, pendingRedirect])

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
      betaAccess,
      betaLoading,
      betaReason,
      openLoginModal,
      closeLoginModal,
      getIdToken,
      signOutUser,
      refreshAccess,
    }),
    [user, loading, betaAccess, betaLoading, betaReason, openLoginModal, closeLoginModal, getIdToken, signOutUser, refreshAccess],
  )

  return (
    <AuthContext.Provider value={value}>
      {children}
      {authBannerMessage ? (
        <div
          style={{
            position: "fixed",
            top: "76px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 2300,
            width: "min(640px, calc(100vw - 24px))",
            borderRadius: "10px",
            border: "1px solid rgba(255, 170, 58, 0.45)",
            background: "rgba(33, 24, 8, 0.94)",
            color: "rgba(255,255,255,0.95)",
            boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
            padding: "10px 12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
          }}
          role="status"
          aria-live="polite"
        >
          <span style={{ fontFamily: fontSans, fontSize: "13px", lineHeight: 1.4 }}>{authBannerMessage}</span>
          <button
            type="button"
            onClick={dismissAuthBanner}
            aria-label="Dismiss session notice"
            style={{
              border: "1px solid rgba(255,255,255,0.24)",
              background: "rgba(255,255,255,0.08)",
              color: "rgba(255,255,255,0.95)",
              borderRadius: "8px",
              width: "28px",
              height: "28px",
              lineHeight: 1,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            ×
          </button>
        </div>
      ) : null}
      <AuthModal open={loginOpen} reason={loginReason} onClose={closeLoginModal} />
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>")
  return ctx
}
