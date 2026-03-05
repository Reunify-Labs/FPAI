/* ═══════════════════════════════════════════════════════════
 *  Content type catalog — used by the @ picker in all input boxes.
 *  Each type can be requested by the user to force-include in generation.
 *  Types with `variants` show a sub-menu for specific selection.
 * ═══════════════════════════════════════════════════════════ */

export interface ContentTypeVariant {
  id: string
  label: string
}

export interface ContentTypeOption {
  id: string
  label: string
  /** Color used for the chip badge and icon accent */
  color: string
  /** Short category for grouping in search */
  category: "media" | "assessment" | "data" | "embed" | "text" | "interactive"
  comingSoon?: boolean
  /** Sub-options shown in a cascading sub-menu */
  variants?: ContentTypeVariant[]
}

export const CONTENT_TYPE_OPTIONS: ContentTypeOption[] = [
  // ── Assessment ──
  {
    id: "quiz", label: "Quiz", color: "#7C4DFF", category: "assessment",
    variants: [
      { id: "multiple-choice", label: "Multiple Choice" },
      { id: "selection", label: "Selection (Multiple Answers)" },
      { id: "true-false", label: "True / False" },
      { id: "ordering", label: "Ordering / Sequencing" },
      { id: "matching", label: "Matching / Categorizing" },
      { id: "short-answer", label: "Short Answer" },
      { id: "long-answer", label: "Long Answer" },
    ],
  },
  {
    id: "flashcards", label: "Flashcards", color: "#6D4CF5", category: "assessment",
    variants: [
      { id: "vocabulary", label: "Vocabulary" },
      { id: "terminology", label: "Terminology" },
      { id: "concept", label: "Concept" },
      { id: "definition", label: "Definition" },
      { id: "formula", label: "Formula" },
      { id: "date-event", label: "Date / Event" },
    ],
  },

  // ── Media ──
  { id: "images", label: "Images", color: "#00BCD4", category: "media" },
  { id: "animation", label: "Animation Engine", color: "#FF5722", category: "media" },
  { id: "youtube", label: "YouTube Embed", color: "#F44336", category: "embed" },

  // ── Data / Charts ──
  { id: "tables", label: "Tables", color: "#4CAF50", category: "data" },
  {
    id: "graphs", label: "Graphs", color: "#2196F3", category: "data",
    variants: [
      { id: "bar-chart", label: "Bar Chart" },
      { id: "pie-chart", label: "Pie Chart" },
      { id: "line-chart", label: "Line Chart" },
      { id: "scatter-plot", label: "Scatter Plot" },
      { id: "histogram", label: "Histogram" },
      { id: "box-plot", label: "Box Plot" },
      { id: "bubble-chart", label: "Bubble Chart" },
      { id: "area-chart", label: "Area Chart" },
      { id: "stacked-bar", label: "Stacked Bar Chart" },
      { id: "stacked-area", label: "Stacked Area Chart" },
      { id: "donut-chart", label: "Donut Chart" },
      { id: "treemap", label: "Treemap" },
      { id: "sunburst", label: "Sunburst Diagram" },
      { id: "radar-chart", label: "Radar Chart" },
      { id: "word-cloud", label: "Word Cloud" },
      { id: "density-plot", label: "Density Plot" },
      { id: "violin-plot", label: "Violin Plot" },
      { id: "error-bars", label: "Error Bars" },
      { id: "bullet-graph", label: "Bullet Graph" },
      { id: "candlestick", label: "Candlestick Chart" },
      { id: "ohlc", label: "OHLC Chart" },
      { id: "population-pyramid", label: "Population Pyramid" },
    ],
  },

  // ── Code & Math ──
  {
    id: "code", label: "Code", color: "#FF9800", category: "text",
    variants: [
      { id: "python", label: "Python" },
      { id: "javascript", label: "JavaScript" },
      { id: "typescript", label: "TypeScript" },
      { id: "java", label: "Java" },
      { id: "cpp", label: "C / C++" },
      { id: "csharp", label: "C#" },
      { id: "rust", label: "Rust" },
      { id: "go", label: "Go" },
      { id: "sql", label: "SQL" },
      { id: "html-css", label: "HTML / CSS" },
      { id: "shell", label: "Shell / Bash" },
      { id: "r", label: "R" },
      { id: "matlab", label: "MATLAB" },
    ],
  },
  {
    id: "equations", label: "Equations", color: "#9C27B0", category: "text",
    variants: [
      { id: "algebra", label: "Algebra" },
      { id: "calculus", label: "Calculus" },
      { id: "linear-algebra", label: "Linear Algebra" },
      { id: "statistics", label: "Statistics" },
      { id: "physics", label: "Physics" },
      { id: "chemistry", label: "Chemistry" },
      { id: "geometry", label: "Geometry" },
      { id: "trigonometry", label: "Trigonometry" },
    ],
  },

  // ── Text blocks ──
  { id: "quote", label: "Quote", color: "#795548", category: "text" },
  { id: "definition", label: "Definition", color: "#607D8B", category: "text" },
  { id: "translation", label: "Translation", color: "#009688", category: "text" },

  // ── Embeds ──
  { id: "social-embed", label: "Social Post Embed (X)", color: "#1DA1F2", category: "embed" },

  // ── Coming soon ──
  { id: "diagram", label: "Diagram", color: "#8BC34A", category: "interactive", comingSoon: true },
  { id: "simulation", label: "2D/3D Simulation", color: "#E91E63", category: "interactive", comingSoon: true },
]

/** Lookup map for fast access */
export const CONTENT_TYPE_MAP: Record<string, ContentTypeOption> = Object.fromEntries(
  CONTENT_TYPE_OPTIONS.map((t) => [t.id, t]),
)

/** SVG icon paths keyed by content type id (viewBox 0 0 24 24) */
export const CONTENT_TYPE_ICONS: Record<string, string> = {
  quiz: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4",
  flashcards: "M19 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2zM7 7h10M7 12h10M7 17h6",
  images: "M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z",
  animation: "M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664zM21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  youtube: "M22.54 6.42a2.78 2.78 0 00-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 00-1.94 2A29 29 0 001 12a29 29 0 00.46 5.58 2.78 2.78 0 001.94 2C5.12 20 12 20 12 20s6.88 0 8.6-.46a2.78 2.78 0 001.94-2A29 29 0 0023 12a29 29 0 00-.46-5.58zM9.75 15.02V8.98L15.5 12l-5.75 3.02z",
  tables: "M3 10h18M3 14h18M10 3v18M3 6a3 3 0 013-3h12a3 3 0 013 3v12a3 3 0 01-3 3H6a3 3 0 01-3-3V6z",
  graphs: "M3 3v18h18M7 16l4-4 4 4 6-6",
  code: "M16 18l6-6-6-6M8 6l-6 6 6 6",
  equations: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v8M13 18h8",
  quote: "M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V21zM15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 5v3z",
  definition: "M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253",
  translation: "M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129",
  "social-embed": "M23 3a10.9 10.9 0 01-3.14 1.53 4.48 4.48 0 00-7.86 3v1A10.66 10.66 0 013 4s-4 9 5 13a11.64 11.64 0 01-7 2c9 5 20 0 20-11.5a4.5 4.5 0 00-.08-.83A7.72 7.72 0 0023 3z",
  diagram: "M9 17H7A5 5 0 017 7h2M15 7h2a5 5 0 010 10h-2M8 12h8",
  simulation: "M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z",
}

/** Build an auto-prompt when user sends with content types selected but no custom text.
 *  Uses the active block's topic as context so the LLM generates relevant content. */
export function buildContentTypeAutoPrompt(ids: string[], topicHint?: string): string {
  const labels = ids
    .map((id) => CONTENT_TYPE_MAP[id]?.label)
    .filter(Boolean)
  if (labels.length === 0) return ""
  const joined = labels.length === 1
    ? labels[0].toLowerCase()
    : labels.slice(0, -1).map((l) => l.toLowerCase()).join(", ") + " and " + labels[labels.length - 1].toLowerCase()
  if (topicHint) {
    return `Generate ${joined} about "${topicHint}".`
  }
  return `Generate ${joined} based on what we've covered so far.`
}

/** Resolve a stored content type ID (plain or "parent:variant") to display info */
export function resolveContentType(storedId: string): { id: string; label: string; color: string; parentId?: string } | null {
  const colonIdx = storedId.indexOf(":")
  if (colonIdx > 0) {
    const parentId = storedId.slice(0, colonIdx)
    const variantId = storedId.slice(colonIdx + 1)
    const parent = CONTENT_TYPE_MAP[parentId]
    if (!parent) return null
    const variant = parent.variants?.find((v) => v.id === variantId)
    return { id: storedId, label: variant ? variant.label : parent.label, color: parent.color, parentId }
  }
  const opt = CONTENT_TYPE_MAP[storedId]
  if (!opt) return null
  return { id: storedId, label: opt.label, color: opt.color }
}

function isValidContentTypeId(id: string): boolean {
  if (CONTENT_TYPE_MAP[id]) return true
  const colonIdx = id.indexOf(":")
  if (colonIdx <= 0) return false
  const parentId = id.slice(0, colonIdx)
  const variantId = id.slice(colonIdx + 1)
  const parent = CONTENT_TYPE_MAP[parentId]
  if (!parent?.variants) return false
  return parent.variants.some((v) => v.id === variantId)
}

const STORAGE_KEY = "fp-requested-content-types"

export function readStoredContentTypes(): string[] {
  if (typeof window === "undefined") return []
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return []
    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed.filter((id: unknown) => typeof id === "string" && isValidContentTypeId(id as string)) : []
  } catch {
    return []
  }
}

export function writeStoredContentTypes(ids: string[]): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
  } catch {}
}
