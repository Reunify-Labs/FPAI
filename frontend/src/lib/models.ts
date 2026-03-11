/* ═══════════════════════════════════════════════════════════
 *  Shared model options — used by Hero, ChatInput, SessionView.
 * ═══════════════════════════════════════════════════════════ */

export const MODEL_OPTIONS = [
  { id: "gpt" as const, label: "GPT 5.4", enabled: true },
  { id: "gemini" as const, label: "Gemini 3.1 Pro", enabled: true },
  { id: "claude" as const, label: "Claude Sonnet 4.6", enabled: false },
  { id: "polaris" as const, label: "Polaris Union", enabled: false },
  { id: "grok" as const, label: "Grok 4.1 Fast", enabled: false },
] as const

export type ModelOptionId = (typeof MODEL_OPTIONS)[number]["id"]

export const DEFAULT_MODEL_ID: ModelOptionId = "gpt"
export const DEFAULT_MODEL_LABEL = "GPT 5.4"

/** Map frontend model selector IDs to backend API model names. */
export const MODEL_ID_TO_API: Record<ModelOptionId, string> = {
  gpt: "gpt-5.4",
  gemini: "gemini-3.1-pro-preview",
  claude: "claude-sonnet-4-6",
  polaris: "gpt-5.4",
  grok: "gpt-5.4",
}

/* ── localStorage persistence ── */

const MODEL_STORAGE_KEY = "fp-selected-model"

export function readStoredModel(): ModelOptionId {
  if (typeof window === "undefined") return DEFAULT_MODEL_ID
  try {
    const stored = localStorage.getItem(MODEL_STORAGE_KEY) as ModelOptionId | null
    if (stored && MODEL_OPTIONS.some((m) => m.id === stored && m.enabled)) return stored
  } catch {}
  return DEFAULT_MODEL_ID
}

export function writeStoredModel(id: ModelOptionId): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, id)
  } catch {}
}
