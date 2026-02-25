/* ═══════════════════════════════════════════════════════════
 *  Shared model options — used by Hero, ChatInput, SessionView.
 *  Only GPT-5.2 is enabled; others show "Coming soon".
 * ═══════════════════════════════════════════════════════════ */

export const MODEL_OPTIONS = [
  { id: "gpt" as const, label: "GPT 5.2", enabled: true },
  { id: "polaris" as const, label: "Polaris Union", enabled: false },
  { id: "grok" as const, label: "Grok 4.1 Fast", enabled: false },
  { id: "gemini" as const, label: "Gemini 3.1 Pro", enabled: false },
  { id: "claude" as const, label: "Claude Sonnet 4.6", enabled: false },
] as const

export type ModelOptionId = (typeof MODEL_OPTIONS)[number]["id"]

export const DEFAULT_MODEL_ID: ModelOptionId = "gpt"
export const DEFAULT_MODEL_LABEL = "GPT 5.2"
