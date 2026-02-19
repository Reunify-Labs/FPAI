"use client"

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { submitWaitlistSignup } from "@/lib/api"

const WAITLIST_EVENT = "open-waitlist-modal"

type WaitlistPayload = {
  source?: string
}

type WaitlistEntry = {
  entryId?: string
  name: string
  email: string
  field: string
  isStudent: boolean
  source?: string
  createdAt: string
}

export function openWaitlistModal(payload?: WaitlistPayload) {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(WAITLIST_EVENT, { detail: payload ?? {} }))
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const fontSans = "var(--font-source-sans), 'Source Sans 3', sans-serif"
const fontMono = "var(--font-ar-one-sans), 'AR One Sans', sans-serif"

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: "48px",
  borderRadius: "12px",
  borderWidth: "1px",
  borderStyle: "solid",
  borderColor: "rgba(255,255,255,0.2)",
  background: "rgba(255,255,255,0.05)",
  color: "#FFFFFF",
  fontSize: "15px",
  padding: "0 16px",
  boxSizing: "border-box",
  outline: "none",
  fontFamily: fontSans,
  transition: "border-color 0.2s, background 0.2s",
}
const labelStyle: React.CSSProperties = {
  display: "block",
  marginBottom: "6px",
  fontFamily: fontSans,
  fontSize: "14px",
  fontWeight: 500,
  color: "rgba(255,255,255,0.95)",
}

export function WaitlistModal() {
  const [isOpen, setIsOpen] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [field, setField] = useState("")
  const [isStudent, setIsStudent] = useState(false)
  const [source, setSource] = useState<string | undefined>(undefined)
  const [copied, setCopied] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const shareUrl = "https://fpai.reunifylabs.com/"

  const copyShareLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // fallback for older browsers
      const textArea = document.createElement("textarea")
      textArea.value = shareUrl
      document.body.appendChild(textArea)
      textArea.select()
      document.execCommand("copy")
      document.body.removeChild(textArea)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }, [])

  const closeModal = useCallback(() => {
    setIsOpen(false)
  }, [])

  useEffect(() => {
    const openHandler = (event: Event) => {
      const customEvent = event as CustomEvent<WaitlistPayload>
      setSource(customEvent.detail?.source)
      setIsSubmitted(false)
      setCopied(false)
      setName("")
      setEmail("")
      setField("")
      setIsStudent(false)
      setIsSubmitting(false)
      setSubmitError(null)
      setIsOpen(true)
    }

    window.addEventListener(WAITLIST_EVENT, openHandler)
    return () => window.removeEventListener(WAITLIST_EVENT, openHandler)
  }, [])

  useEffect(() => {
    if (!isOpen) return
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeModal()
    }
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", keyHandler)
    return () => {
      document.body.style.overflow = ""
      window.removeEventListener("keydown", keyHandler)
    }
  }, [isOpen, closeModal])

  const canSubmit = useMemo(() => {
    const trimmedEmail = email.trim()
    return (
      name.trim().length > 0 &&
      trimmedEmail.length > 0 &&
      EMAIL_REGEX.test(trimmedEmail) &&
      field.trim().length > 0
    )
  }, [name, email, field])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit || isSubmitting) return

    setIsSubmitting(true)
    setSubmitError(null)

    const pagePath = typeof window !== "undefined" ? window.location.pathname : undefined

    try {
      const result = await submitWaitlistSignup({
        name,
        email,
        field,
        isStudent,
        source,
        pagePath,
      })

      const entry: WaitlistEntry = {
        entryId: result.entryId || undefined,
        name: name.trim(),
        email: email.trim(),
        field: field.trim(),
        isStudent,
        source,
        createdAt: result.createdAt || new Date().toISOString(),
      }

      if (typeof window !== "undefined") {
        try {
          const stored = window.localStorage.getItem("fpai_waitlist_entries")
          const parsed = stored ? (JSON.parse(stored) as WaitlistEntry[]) : []
          parsed.push(entry)
          window.localStorage.setItem("fpai_waitlist_entries", JSON.stringify(parsed))
        } catch {
          // Ignore local cache failures; backend is source of truth.
        }
      }

      setIsSubmitted(true)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Failed to join waitlist. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Waitlist sign up"
      onClick={closeModal}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 120,
        background: "rgba(0,0,0,0.7)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        cursor: "pointer",
      }}
    >
      <div
        data-fpai-modal
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          width: "min(520px, calc(100vw - 32px))",
          cursor: "default",
          borderRadius: "16px",
          border: "1px solid rgba(255,255,255,0.12)",
          background: "rgba(0,0,0,0.8)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          padding: "28px 32px 32px",
          boxSizing: "border-box",
          boxShadow:
            "0 0 0 1px rgba(255,255,255,0.06), 0 24px 64px -12px rgba(0,0,0,0.6), 0 0 32px -8px rgba(255,255,255,0.08)",
        }}
      >
        <button
          type="button"
          onClick={closeModal}
          aria-label="Close"
          style={{
            position: "absolute",
            right: "16px",
            top: "16px",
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
        >
          ×
        </button>

        <h3
          style={{
            fontFamily: fontSans,
            fontSize: "clamp(22px, 3vw, 28px)",
            lineHeight: 1.25,
            fontWeight: 600,
            margin: 0,
            color: "#FFFFFF",
          }}
        >
          Join the Waitlist
        </h3>
        <p
          style={{
            fontFamily: fontSans,
            fontSize: "14px",
            lineHeight: 1.5,
            margin: "6px 0 0 0",
            color: "rgba(255,255,255,0.7)",
          }}
        >
          Get priority invites and receive latest update.
        </p>

        {isSubmitted ? (
          <div style={{ marginTop: "28px" }}>
            <p
              style={{
                margin: 0,
                fontFamily: fontSans,
                fontSize: "15px",
                lineHeight: 1.5,
                color: "rgba(255,255,255,0.95)",
              }}
            >
              You&apos;re on the list. We&apos;ll reach out when access opens.
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                void copyShareLink()
              }}
              style={{
                marginTop: "16px",
                padding: "10px 20px",
                borderRadius: "12px",
                border: "1px solid rgba(255,255,255,0.2)",
                background: "rgba(255,255,255,0.05)",
                color: "rgba(255,255,255,0.95)",
                fontFamily: fontSans,
                fontSize: "14px",
                fontWeight: 500,
                cursor: "pointer",
                transition: "background 0.2s, border-color 0.2s",
              }}
            >
              {copied ? "Copied!" : "Copy link"}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ marginTop: "28px" }}>
            <div style={{ marginBottom: "20px" }}>
              <label htmlFor="waitlist-name" style={labelStyle}>
                Name
              </label>
              <input
                id="waitlist-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                style={inputStyle}
                required
              />
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label htmlFor="waitlist-email" style={labelStyle}>
                Email
              </label>
              <input
                id="waitlist-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                style={{
                  ...inputStyle,
                  borderColor:
                    email.trim().length > 0 && !EMAIL_REGEX.test(email.trim())
                      ? "rgba(255,141,141,0.6)"
                      : "rgba(255,255,255,0.2)",
                }}
                required
              />
              {email.trim().length > 0 && !EMAIL_REGEX.test(email.trim()) && (
                <p
                  style={{
                    margin: "6px 0 0 0",
                    fontFamily: fontSans,
                    fontSize: "12px",
                    color: "#ff8d8d",
                  }}
                >
                  Please enter a valid email address
                </p>
              )}
            </div>

            <div style={{ marginBottom: "20px" }}>
              <label htmlFor="waitlist-field" style={labelStyle}>
                Field
              </label>
              <input
                id="waitlist-field"
                type="text"
                value={field}
                onChange={(e) => setField(e.target.value)}
                placeholder="CS, Math, Biology, Engineering..."
                style={inputStyle}
                required
              />
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "16px 0",
                cursor: "pointer",
              }}
            >
              <span style={{ position: "relative", width: 20, height: 20, flexShrink: 0 }}>
                <input
                  type="checkbox"
                  checked={isStudent}
                  onChange={(e) => setIsStudent(e.target.checked)}
                  aria-label="I'm a student"
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 1,
                    opacity: 0,
                    margin: 0,
                    width: "100%",
                    height: "100%",
                    cursor: "pointer",
                  }}
                />
                <span
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: "6px",
                    borderWidth: "1px",
                    borderStyle: "solid",
                    borderColor: "rgba(255,255,255,0.2)",
                    backgroundColor: isStudent ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.05)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: fontSans,
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#FFFFFF",
                    lineHeight: 1,
                    pointerEvents: "none",
                    transition: "background-color 0.2s, border-color 0.2s",
                  }}
                >
                  {isStudent ? "✓" : ""}
                </span>
              </span>
              <span style={{ fontFamily: fontSans, fontSize: "14px", color: "rgba(255,255,255,0.9)" }}>
                I&apos;m a student (optional)
              </span>
            </label>

            {submitError ? (
              <p style={{ margin: "10px 0 0", fontFamily: fontSans, fontSize: "13px", color: "#ff9f9f", lineHeight: 1.5 }}>
                {submitError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={!canSubmit || isSubmitting}
              style={{
                marginTop: "24px",
                width: "100%",
                height: "48px",
                borderRadius: "999px",
                border: "1px solid #BCBCBC",
                background: canSubmit && !isSubmitting ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.2)",
                color: canSubmit && !isSubmitting ? "#000000" : "rgba(0,0,0,0.5)",
                fontFamily: fontMono,
                fontSize: "14px",
                fontWeight: 600,
                cursor: canSubmit && !isSubmitting ? "pointer" : "not-allowed",
                transition: "background 0.2s, box-shadow 0.2s",
              }}
            >
              {isSubmitting ? "Joining..." : "Join Waitlist"}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
