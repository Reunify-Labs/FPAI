/* ═══════════════════════════════════════════════════════════
 *  Shared constants — design tokens, placeholder text,
 *  and config values used across the app interface.
 * ═══════════════════════════════════════════════════════════ */

/* ——— Design tokens ——— */
export const COLORS = {
  bg: "#000000",
  sidebarBg: "#0A0A0A",
  modalBg: "#0E0E0E",
  border: "rgba(255,255,255,0.06)",
  borderLight: "rgba(255,255,255,0.1)",
  borderMedium: "rgba(255,255,255,0.12)",
  textPrimary: "#FFFFFF",
  textSecondary: "rgba(255,255,255,0.6)",
  textTertiary: "rgba(255,255,255,0.4)",
  textDimmed: "rgba(255,255,255,0.35)",
  textMuted: "rgba(255,255,255,0.55)",
  accent: "#C47500",
  accentDim: "rgba(196,117,0,0.12)",
  hover: "rgba(255,255,255,0.04)",
  active: "rgba(255,255,255,0.08)",
  danger: "#ff6b6b",
  iconDefault: "rgba(255,255,255,0.5)",
  iconActive: "#FFFFFF",
} as const

export const FONTS = {
  sans: "var(--font-source-sans), 'Source Sans 3', sans-serif",
  mono: "var(--font-ar-one-sans), 'AR One Sans', sans-serif",
  serif: "var(--font-merriweather), 'Merriweather', Georgia, 'Times New Roman', serif",
} as const

/** Chat input row height in px — determines single-line height and max expansion */
export const ROW_HEIGHT = 30

/** Max visible text lines before scrolling */
export const MAX_INPUT_LINES = 2

/** Sidebar widths */
export const SIDEBAR_WIDTH_EXPANDED = 260
export const SIDEBAR_WIDTH_COLLAPSED = 56
/** Below this width, sidebar shows icons only (collapsed display) */
export const SIDEBAR_ICON_ONLY_THRESHOLD = 80

/** Transition presets */
export const EASE_OUT = "cubic-bezier(0.4, 0, 0.2, 1)"

/* ——— Placeholder questions for typewriter ——— */
export const PLACEHOLDERS = [
  /* AI / ML */
  "How to build an LLM from scratch?",
  "How does a robot arm work?",
  "What is scaling law?",
  "How does backpropagation actually work?",
  "What is retrieval augmented generation?",
  "How do transformers process language?",
  "Why is RLHF important for alignment?",
  "How to fine-tune an open-source model?",
  "What makes diffusion models generate images?",
  "I want to create multiple voice agents.",
  "How does mixture of experts reduce compute?",
  "What is mechanistic interpretability?",
  "How do vision transformers see images?",
  "Explain chain-of-thought prompting.",
  "How does DPO differ from RLHF?",
  "What is test-time compute scaling?",
  "How do multimodal models fuse vision and text?",
  "What is KV-cache and why does it matter?",
  "How does LoRA make fine-tuning efficient?",
  "What are state space models like Mamba?",

  /* Computer Science / Engineering */
  "How does TCP/IP work under the hood?",
  "How to design a distributed database?",
  "What is the CAP theorem?",
  "How does a compiler turn code into machine instructions?",
  "What makes Rust memory-safe without a GC?",

  /* Physics */
  "Explain the physics of nuclear fusion.",
  "How to build Starship?",
  "What is quantum entanglement really?",
  "How does general relativity bend spacetime?",
  "What is the Standard Model of particle physics?",

  /* Mathematics */
  "What is the Riemann Hypothesis?",
  "How does gradient descent find minimums?",
  "What are eigenvalues used for in real life?",
  "How does Fourier transform decompose signals?",

  /* Bioengineering / Biotech */
  "How does CRISPR-Cas9 edit genes?",
  "What are mRNA vaccines and how do they work?",
  "How do brain-computer interfaces read neurons?",

  /* Aerospace */
  "How does ion propulsion work?",
  "What makes reusable rockets economically viable?",

  /* General */
  "I want to build a robot that does my dishes.",
  "I want to build an autopilot system for my car.",
  "How does the GPS work?",
  "What is quantum computing?",
  "Tell me about the future of interface for human and AI.",
  "What is the future of AI?",
] as const

/* ——— External links ——— */
export const DISCORD_URL = "https://discord.gg/Wej5NcxNFK"

/* ——— ID generation ——— */
let _idCounter = 0
export function generateId(): string {
  return `${Date.now().toString(36)}-${(++_idCounter).toString(36)}`
}
