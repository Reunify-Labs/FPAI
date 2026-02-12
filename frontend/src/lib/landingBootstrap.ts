const LANDING_BOOTSTRAP_KEY = "fpai:landing-bootstrap-question:v1"

interface LandingBootstrapPayload {
  question: string
  createdAt: string
}

export function stashLandingBootstrapQuestion(question: string): void {
  if (typeof window === "undefined") return

  const normalized = question.trim()
  if (!normalized) return

  const payload: LandingBootstrapPayload = {
    question: normalized,
    createdAt: new Date().toISOString(),
  }

  try {
    window.sessionStorage.setItem(LANDING_BOOTSTRAP_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage failures and allow normal navigation fallback.
  }
}

export function consumeLandingBootstrapQuestion(): string | null {
  if (typeof window === "undefined") return null

  try {
    const raw = window.sessionStorage.getItem(LANDING_BOOTSTRAP_KEY)
    if (!raw) return null
    window.sessionStorage.removeItem(LANDING_BOOTSTRAP_KEY)

    const parsed = JSON.parse(raw) as Partial<LandingBootstrapPayload>
    const question = typeof parsed.question === "string" ? parsed.question.trim() : ""
    return question || null
  } catch {
    window.sessionStorage.removeItem(LANDING_BOOTSTRAP_KEY)
    return null
  }
}
