const ALLOWED_EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"])

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const value = String(rawUrl || "").trim()
  if (!value) return null

  try {
    const parsed = new URL(value)
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) return null
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.hostname) return null
    return parsed.toString()
  } catch {
    return null
  }
}
