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

const inputBase =
  "w-full h-12 rounded-xl border bg-white/5 text-white text-base px-4 box-border outline-none transition-all duration-200 font-[inherit] placeholder:text-white/40 " +
  "border-white/20 hover:border-white/30 hover:bg-white/[0.07] focus:border-white/50 focus:bg-white/[0.08] focus:ring-2 focus:ring-white/20"

const labelBase =
  "block mb-2 font-[inherit] text-[15px] font-medium text-white/95"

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
      className="fixed inset-0 z-[120]"
    >
      <button
        aria-label="Close waitlist modal"
        onClick={closeModal}
        className="absolute inset-0 border-0 cursor-pointer bg-black/70 backdrop-blur-md"
      />

      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(520px,calc(100vw-32px))] rounded-2xl border border-white/[0.12] bg-black/80 backdrop-blur-xl p-6 sm:p-8 box-border"
        style={{
          boxShadow:
            "0 0 0 1px rgba(255,255,255,0.06), 0 24px 64px -12px rgba(0,0,0,0.6), 0 0 32px -8px rgba(255,255,255,0.08)",
        }}
      >
        <button
          type="button"
          onClick={closeModal}
          aria-label="Close"
          className="absolute right-4 top-4 w-9 h-9 rounded-full border border-white/20 bg-white/5 text-white/90 text-xl leading-none inline-flex items-center justify-center cursor-pointer transition-colors duration-200 hover:bg-white/10 hover:border-white/30"
        >
          ×
        </button>

        <h3
          className="font-[var(--font-source-sans)] text-[clamp(26px,3.5vw,36px)] leading-tight font-semibold m-0 text-white"
        >
          Join the Waitlist
        </h3>
        <p
          className="font-[var(--font-source-sans)] text-[15px] sm:text-[16px] leading-relaxed mt-1.5 text-white/70"
        >
          Early access for builders learning from first principles.
        </p>

        {isSubmitted ? (
          <div
            className="mt-6 rounded-xl border border-white/15 bg-white/[0.06] px-5 py-4 text-white/95 font-[var(--font-source-sans)] text-[15px]"
          >
            You&apos;re on the list. We&apos;ll reach out when access opens.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="waitlist-name" className={labelBase}>
                Name
              </label>
              <input
                id="waitlist-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className={inputBase}
                required
              />
            </div>

            <div>
              <label htmlFor="waitlist-email" className={labelBase}>
                Email
              </label>
              <input
                id="waitlist-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputBase}
                required
              />
            </div>

            <div>
              <label htmlFor="waitlist-field" className={labelBase}>
                Field
              </label>
              <input
                id="waitlist-field"
                type="text"
                value={field}
                onChange={(e) => setField(e.target.value)}
                placeholder="CS, Math, Biology, Engineering..."
                className={inputBase}
                required
              />
            </div>

            <label
              className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 cursor-pointer transition-colors duration-200 hover:bg-white/[0.06] hover:border-white/20"
            >
              <input
                type="checkbox"
                checked={isStudent}
                onChange={(e) => setIsStudent(e.target.checked)}
                className="w-5 h-5 shrink-0 rounded-md border-2 border-white/30 bg-white/5 cursor-pointer transition-colors checked:bg-white/25 checked:border-white/50 focus:ring-2 focus:ring-white/20 focus:ring-offset-0 focus:outline-none"
              />
              <span className="font-[var(--font-source-sans)] text-[15px] text-white/90">
                I&apos;m a student (optional)
              </span>
            </label>

            <button
              type="submit"
              disabled={!canSubmit}
              className={`
                mt-2 w-full h-12 rounded-full border font-[var(--font-ar-one-sans)] text-[15px] font-semibold transition-all duration-200
                ${canSubmit
                  ? "border-[#BCBCBC] bg-white/90 text-black cursor-pointer hover:bg-white hover:shadow-[0_0_20px_rgba(255,255,255,0.2)]"
                  : "border-white/20 bg-white/20 text-black/50 cursor-not-allowed"
                }
              `}
            >
              Join Waitlist
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
