"use client"

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"

const WAITLIST_EVENT = "open-waitlist-modal"

type WaitlistPayload = {
  source?: string
}

type WaitlistEntry = {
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

export function WaitlistModal() {
  const [isOpen, setIsOpen] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [field, setField] = useState("")
  const [isStudent, setIsStudent] = useState(false)
  const [source, setSource] = useState<string | undefined>(undefined)

  const closeModal = useCallback(() => {
    setIsOpen(false)
  }, [])

  useEffect(() => {
    const openHandler = (event: Event) => {
      const customEvent = event as CustomEvent<WaitlistPayload>
      setSource(customEvent.detail?.source)
      setIsSubmitted(false)
      setName("")
      setEmail("")
      setField("")
      setIsStudent(false)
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
    return name.trim().length > 0 && email.trim().length > 0 && field.trim().length > 0
  }, [name, email, field])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit) return

    const entry: WaitlistEntry = {
      name: name.trim(),
      email: email.trim(),
      field: field.trim(),
      isStudent,
      source,
      createdAt: new Date().toISOString(),
    }

    if (typeof window !== "undefined") {
      const stored = window.localStorage.getItem("fpai_waitlist_entries")
      const parsed = stored ? (JSON.parse(stored) as WaitlistEntry[]) : []
      parsed.push(entry)
      window.localStorage.setItem("fpai_waitlist_entries", JSON.stringify(parsed))
    }

    setIsSubmitted(true)
  }

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Waitlist sign up"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 120,
      }}
    >
      <button
        aria-label="Close waitlist modal"
        onClick={closeModal}
        style={{
          position: "absolute",
          inset: 0,
          border: "none",
          background: "rgba(0,0,0,0.72)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          cursor: "pointer",
        }}
      />

      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          width: "min(560px, calc(100vw - 32px))",
          borderRadius: "24px",
          border: "1px solid rgba(255,255,255,0.18)",
          background: "rgba(0,0,0,0.68)",
          boxShadow:
            "0 0 24px rgba(255,255,255,0.22), 0 18px 48px rgba(0,0,0,0.45), inset 0 1px 1px rgba(255,255,255,0.12)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          padding: "24px",
          boxSizing: "border-box",
        }}
      >
        <button
          type="button"
          onClick={closeModal}
          aria-label="Close"
          style={{
            position: "absolute",
            right: "14px",
            top: "14px",
            width: "30px",
            height: "30px",
            borderRadius: "999px",
            border: "1px solid rgba(255,255,255,0.24)",
            background: "rgba(255,255,255,0.03)",
            color: "rgba(255,255,255,0.88)",
            fontSize: "20px",
            lineHeight: 1,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
        >
          ×
        </button>

        <h3
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "clamp(30px, 4vw, 42px)",
            lineHeight: "1.1",
            fontWeight: 600,
            margin: 0,
            color: "#FFFFFF",
          }}
        >
          Join the Waitlist
        </h3>
        <p
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "19px",
            lineHeight: 1.45,
            margin: "10px 0 0 0",
            color: "rgba(255,255,255,0.75)",
          }}
        >
          Early access for builders learning from first principles.
        </p>

        {isSubmitted ? (
          <div
            style={{
              marginTop: "24px",
              borderRadius: "14px",
              border: "1px solid rgba(255,255,255,0.2)",
              background: "rgba(255,255,255,0.05)",
              padding: "14px 16px",
              color: "rgba(255,255,255,0.9)",
            }}
          >
            You&apos;re on the list. We&apos;ll reach out when access opens.
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ marginTop: "18px" }}>
            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "4px",
                  fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                  fontSize: "18px",
                  color: "rgba(255,255,255,0.96)",
                }}
              >
                Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
                style={{
                  width: "100%",
                  height: "44px",
                  borderRadius: "12px",
                  border: "1px solid rgba(255,255,255,0.26)",
                  background: "rgba(255,255,255,0.06)",
                  color: "#FFFFFF",
                  fontSize: "16px",
                  padding: "0 14px",
                  boxSizing: "border-box",
                  outline: "none",
                  fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                }}
                required
              />
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "4px",
                  fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                  fontSize: "18px",
                  color: "rgba(255,255,255,0.96)",
                }}
              >
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                style={{
                  width: "100%",
                  height: "44px",
                  borderRadius: "12px",
                  border: "1px solid rgba(255,255,255,0.26)",
                  background: "rgba(255,255,255,0.06)",
                  color: "#FFFFFF",
                  fontSize: "16px",
                  padding: "0 14px",
                  boxSizing: "border-box",
                  outline: "none",
                  fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                }}
                required
              />
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "4px",
                  fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                  fontSize: "18px",
                  color: "rgba(255,255,255,0.96)",
                }}
              >
                Field
              </label>
              <input
                type="text"
                value={field}
                onChange={(event) => setField(event.target.value)}
                placeholder="CS, Math, Biology, Engineering..."
                style={{
                  width: "100%",
                  height: "44px",
                  borderRadius: "12px",
                  border: "1px solid rgba(255,255,255,0.26)",
                  background: "rgba(255,255,255,0.06)",
                  color: "#FFFFFF",
                  fontSize: "16px",
                  padding: "0 14px",
                  boxSizing: "border-box",
                  outline: "none",
                  fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                }}
                required
              />
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                borderRadius: "12px",
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(255,255,255,0.05)",
                padding: "11px 12px",
                color: "rgba(255,255,255,0.9)",
                fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
                fontSize: "18px",
              }}
            >
              <input
                type="checkbox"
                checked={isStudent}
                onChange={(event) => setIsStudent(event.target.checked)}
                style={{ width: "18px", height: "18px" }}
              />
              I&apos;m a student (optional)
            </label>

            <button
              type="submit"
              disabled={!canSubmit}
              style={{
                marginTop: "14px",
                width: "100%",
                height: "46px",
                borderRadius: "999px",
                border: "1px solid #BCBCBC",
                background: canSubmit ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.28)",
                color: canSubmit ? "#000000" : "rgba(0,0,0,0.55)",
                fontFamily: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
                fontSize: "15px",
                fontWeight: 600,
                cursor: canSubmit ? "pointer" : "not-allowed",
              }}
            >
              Join Waitlist
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
