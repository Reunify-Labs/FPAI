import type { MediaItem, MediaType } from "@/types/block"

const URL_RE = /\bhttps?:\/\/[^\s<>()]+/gi
/* Single-line: ![alt](url) */
const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/gi
/* Multi-line: ![alt] followed by optional whitespace/newline then (url) */
const MARKDOWN_IMAGE_MULTILINE_RE = /!\[([^\]]*)\]\s*\(\s*(https?:\/\/[^\s)]+)\s*\)/gi
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg)$/i
const VIDEO_EXT_RE = /\.(mp4|webm|ogg|mov|m4v)$/i
const IMAGE_HINT_RE = /(?:^|[\/_.-])(image|photo|pic|png|jpe?g|webp|gif|bmp|avif|jfif)(?:$|[\/_.-])/i

function hasImageHints(parsed: URL): boolean {
  const pathname = parsed.pathname.toLowerCase()
  if (pathname.includes("/image/")) return true

  const query = parsed.searchParams
  const formatHint = `${query.get("format") || ""} ${query.get("fm") || ""} ${query.get("ext") || ""}`.toLowerCase()
  if (/(png|jpe?g|webp|gif|bmp|avif|jfif|svg)/i.test(formatHint)) return true

  const combined = `${pathname}${parsed.search}`.toLowerCase()
  return IMAGE_HINT_RE.test(combined)
}

function stripTrailingPunctuation(raw: string): string {
  // Common cases: markdown `(...url...)`, sentence punctuation, list punctuation
  return raw.replace(/[),.;:]+$/g, "")
}

function classifyMedia(url: string): { type: MediaType; source: string } | null {
  const source = url.trim()
  if (!source) return null

  try {
    const parsed = new URL(source)
    const host = parsed.hostname.toLowerCase()
    if (host.includes("youtube.com") || host.includes("youtu.be")) {
      return { type: "video", source }
    }

    const pathname = parsed.pathname.toLowerCase()
    const fullUrl = source.toLowerCase()
    if (VIDEO_EXT_RE.test(pathname)) return { type: "video", source }
    if (pathname.includes("animations/") || fullUrl.includes("x-amz-signature") || fullUrl.includes("_async")) {
      return { type: "video", source }
    }
    if (IMAGE_EXT_RE.test(pathname)) return { type: "image", source }
    if (hasImageHints(parsed)) return { type: "image", source }
  } catch {
    // ignore invalid urls
  }

  return null
}

function classifyMarkdownImage(url: string): { type: MediaType; source: string } | null {
  const source = url.trim()
  if (!source) return null

  try {
    new URL(source)
  } catch {
    return null
  }

  // Markdown image syntax implies image intent, but keep extension-based video support.
  const classified = classifyMedia(source)
  if (!classified) return { type: "image", source }
  if (classified.type === "video") return classified
  return { type: "image", source }
}

function normalizeLabel(label: string): string {
  return label
    .replace(/^\s*[•*\-]+\s+/, "")
    .replace(/^\s*\d+\.\s+/, "")
    .replace(/\s+/g, " ")
    .replace(/[:\-\u2014]\s*$/g, "")
    .trim()
}

function shouldExtractFromLine(line: string, urlStartIndex: number, url: string): boolean {
  const trimmed = line.trim()
  if (!trimmed) return false
  if (trimmed.startsWith(url)) return true
  if (/^[•*\-]\s+/.test(trimmed)) return true
  const colonIndex = line.indexOf(":")
  return colonIndex >= 0 && colonIndex < urlStartIndex
}

export function extractMediaFromText(
  content: string,
  options?: { idPrefix?: string; maxItems?: number },
): { text: string; media: MediaItem[] } {
  const idPrefix = options?.idPrefix || "msg"
  const maxItems = options?.maxItems ?? 12

  const media: MediaItem[] = []
  const seen = new Set<string>()

  /* Phase 1: Extract markdown images from full content (handles multi-line) */
  const fullContent = String(content || "")
  for (const match of fullContent.matchAll(MARKDOWN_IMAGE_MULTILINE_RE)) {
    if (media.length >= maxItems) break
    const alt = normalizeLabel(match[1] || "")
    const rawUrl = stripTrailingPunctuation(match[2] || "")
    if (!rawUrl) continue
    const classified = classifyMarkdownImage(rawUrl)
    if (!classified) continue
    if (seen.has(classified.source)) continue
    const type: MediaType =
      classified.type === "video" ? classified.type : "image"
    const label = alt || (type === "image" ? "Image" : "Video")
    media.push({
      id: `${idPrefix}-media-${media.length + 1}`,
      type,
      source: classified.source,
      label,
    })
    seen.add(classified.source)
  }

  /* Phase 2: Strip all markdown image syntax from text (never show raw to user) */
  let text = fullContent.replace(MARKDOWN_IMAGE_MULTILINE_RE, "").replace(/\n{3,}/g, "\n\n").trim()

  const keptLines: string[] = []
  let lastHeading = ""
  const lines = text.split("\n")
  for (const rawLine of lines) {
    const line = rawLine || ""
    const trimmed = line.trim()

    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/)
    if (headingMatch) lastHeading = headingMatch[1].trim()

    /* Markdown images already extracted in Phase 1; skip lines that are only markdown image */
    let extractedAny = Array.from(line.matchAll(MARKDOWN_IMAGE_RE)).length > 0

    const matches = Array.from(line.matchAll(URL_RE))
    if (matches.length === 0) {
      if (!extractedAny) keptLines.push(line)
      continue
    }

    for (const match of matches) {
      if (media.length >= maxItems) break
      const rawUrl = stripTrailingPunctuation(match[0] || "")
      const startIndex = match.index ?? line.indexOf(match[0] || "")
      if (!rawUrl) continue

      const classified = classifyMedia(rawUrl)
      if (!classified) continue

      if (!shouldExtractFromLine(line, startIndex, match[0] || rawUrl)) {
        continue
      }

      if (seen.has(classified.source)) {
        extractedAny = true
        continue
      }

      const beforeUrl = line.slice(0, startIndex)
      const afterUrl = line.slice(startIndex + (match[0] || rawUrl).length)
      const candidateLabel = normalizeLabel(`${beforeUrl}${afterUrl}`) || normalizeLabel(beforeUrl) || ""

      let label = candidateLabel
      if (!label) label = normalizeLabel(lastHeading)
      if (!label) label = classified.type === "image" ? "Image" : "Video"

      const type: MediaType =
        classified.type === "video" && /animation/i.test(`${lastHeading} ${candidateLabel}`)
          ? "animation"
          : classified.type

      media.push({
        id: `${idPrefix}-media-${media.length + 1}`,
        type,
        source: classified.source,
        label,
      })

      seen.add(classified.source)
      extractedAny = true
    }

    // If we extracted media from this line, drop the line entirely so the URL text
    // is "replaced" by the media cards.
    if (!extractedAny) {
      keptLines.push(line)
    }
  }

  text = keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim()
  return { text, media }
}

export function mergeMediaItems(...lists: MediaItem[][]): MediaItem[] {
  const merged: MediaItem[] = []
  const seen = new Set<string>()

  for (const list of lists) {
    for (const item of list || []) {
      const sourceKey = item.source?.trim() || item.id
      if (!sourceKey || seen.has(sourceKey)) continue
      seen.add(sourceKey)
      merged.push(item)
    }
  }

  return merged
}
