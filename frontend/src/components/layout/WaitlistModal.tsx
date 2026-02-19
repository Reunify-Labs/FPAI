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
      className="fixed inset-0 z-[120] flex items-center justify-center px-4"
    >
      <button
        aria-label="Close waitlist modal"
        onClick={closeModal}
        className="absolute inset-0 bg-black/70 backdrop-blur-md"
      />

      <div
        className="relative w-full max-w-xl rounded-3xl border border-white/20 bg-black/65 p-6 sm:p-8 shadow-[0_0_32px_rgba(255,255,255,0.2)] backdrop-blur-xl"
      >
        <button
          type="button"
          onClick={closeModal}
          aria-label="Close"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 text-white/80 transition-colors hover:text-white"
        >
          ×
        </button>

        <h3
          className="text-white"
          style={{
            fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif",
            fontSize: "32px",
            lineHeight: "1.1",
            fontWeight: 600,
            margin: 0,
          }}
        >
          Join the Waitlist
        </h3>
        <p
          className="mt-3 text-white/70"
          style={{ fontFamily: "var(--font-source-sans), 'Source Sans 3', sans-serif", fontSize: "16px" }}
        >
          Early access for builders learning from first principles.
        </p>

        {isSubmitted ? (
          <div className="mt-8 rounded-2xl border border-white/15 bg-white/5 p-4 text-white/85">
            You&apos;re on the list. We&apos;ll reach out when access opens.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1 block text-sm text-white/75">Name</label>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-white/35 focus:border-white/40"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-sm text-white/75">Email</label>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-white/35 focus:border-white/40"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-sm text-white/75">Field</label>
              <input
                type="text"
                value={field}
                onChange={(event) => setField(event.target.value)}
                placeholder="CS, Math, Biology, Engineering..."
                className="w-full rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-white/35 focus:border-white/40"
                required
              />
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm text-white/80">
              <input
                type="checkbox"
                checked={isStudent}
                onChange={(event) => setIsStudent(event.target.checked)}
                className="h-4 w-4 accent-white"
              />
              I&apos;m a student (optional)
            </label>

            <button
              type="submit"
              disabled={!canSubmit}
              className="mt-2 inline-flex h-11 w-full items-center justify-center rounded-full border border-[#BCBCBC] bg-white/85 text-sm font-semibold text-black transition-all hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Join Waitlist
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
