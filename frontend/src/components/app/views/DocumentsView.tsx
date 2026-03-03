"use client"

import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react"
import { useThemeColors } from "@/context/ThemeContext"
import { useScrollbarOnScroll } from "@/hooks/useScrollbarOnScroll"
import { FONTS } from "@/lib/constants"
import { fetchUserDocuments, type UserDocument } from "@/lib/api"
import { RefreshIcon } from "@/components/app/Icons"
import { getFileTypeLabel } from "@/lib/fileUtils"
import { logHiddenError, toUserFacingError } from "@/lib/userFacingErrors"

const DOCUMENTS_CACHE_KEY = "fpai:documents-cache:v1"

function readDocumentsCache(): UserDocument[] | null {
  if (typeof window === "undefined") return null
  try {
    const raw = sessionStorage.getItem(DOCUMENTS_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as UserDocument[]
    if (!Array.isArray(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

function writeDocumentsCache(docs: UserDocument[]): void {
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(DOCUMENTS_CACHE_KEY, JSON.stringify(docs))
  } catch {
    // ignore
  }
}

function formatBytes(size?: number | null): string {
  if (!Number.isFinite(size) || !size || size <= 0) return "-"
  const units = ["B", "KB", "MB", "GB"]
  let value = size
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const fixed = value >= 10 || unitIndex === 0 ? 0 : 1
  return `${value.toFixed(fixed)} ${units[unitIndex]}`
}

function formatUpdatedAt(value?: string | null): string {
  if (!value) return "Unknown time"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Unknown time"
  return date.toLocaleString()
}

function statusLabel(status?: string | null): string {
  const normalized = String(status || "").trim()
  if (!normalized) return "unknown"
  return normalized.replace(/_/g, " ")
}

export function DocumentsView() {
  const COLORS = useThemeColors()
  const [documents, setDocuments] = useState<UserDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const loggedDocumentErrorsRef = useRef<Set<string>>(new Set())
  const listScrollRef = useRef<HTMLDivElement>(null)
  useScrollbarOnScroll(listScrollRef)

  const loadDocuments = useCallback(async (signal?: AbortSignal, setLoadingFn?: (v: SetStateAction<boolean>) => void) => {
    const setLoadingState = setLoadingFn ?? setLoading
    setLoadingState(true)
    setError(null)
    try {
      const data = await fetchUserDocuments({ limit: 200, includePreview: true, signal })
      if (!signal?.aborted) {
        setDocuments(data)
        writeDocumentsCache(data)
        data.forEach((doc, index) => {
          if (!doc.index_error) return
          const key = doc.s3_bucket && doc.s3_key ? `${doc.s3_bucket}/${doc.s3_key}` : `${doc.name}-${index}`
          if (loggedDocumentErrorsRef.current.has(key)) return
          loggedDocumentErrorsRef.current.add(key)
          logHiddenError("documents.index_error", doc.index_error, {
            document_name: doc.name,
            document_key: key,
          })
        })
      }
    } catch (err) {
      if (signal?.aborted) return
      const mapped = toUserFacingError(err, {
        context: "documents_list",
        fallback: "We could not load your documents right now. Please try again.",
      })
      logHiddenError("documents.load", err, {
        template_id: mapped.templateId,
        raw_message: mapped.rawMessage,
      })
      setError(mapped.message)
    } finally {
      if (!signal?.aborted) {
        setLoadingState(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const cached = readDocumentsCache()
    if (cached && cached.length > 0) {
      setDocuments(cached)
      setLoading(false)
      // Background refresh — don't show spinner
      void loadDocuments(controller.signal, () => {})
    } else {
      void loadDocuments(controller.signal)
    }
    return () => controller.abort()
  }, [loadDocuments])

  return (
    <div style={{ padding: "40px", maxWidth: "960px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "8px", flexShrink: 0 }}>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, margin: 0, flexShrink: 0 }}>
          My documents
        </h2>
        <button
          onClick={() => void loadDocuments()}
          disabled={loading}
          aria-label={loading ? "Refreshing" : "Refresh"}
          style={{
            border: `1px solid ${COLORS.border}`,
            borderRadius: "8px",
            background: "transparent",
            color: loading ? COLORS.textTertiary : COLORS.textSecondary,
            padding: "8px",
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.7 : 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <RefreshIcon size={18} />
        </button>
      </div>
      <p style={{ margin: "0 0 18px", fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, lineHeight: 1.5, flexShrink: 0 }}>
        Uploaded non-image files with indexing status and preview.
      </p>

      {error && (
        <p style={{ margin: "0 0 12px", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.danger, flexShrink: 0 }}>
          {error}
        </p>
      )}

      <div ref={listScrollRef} data-fp-scrollbar style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: "10px" }}>
        {!loading && documents.length === 0 && !error && (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary }}>
            No documents found yet.
          </p>
        )}

        {documents.map((doc, index) => {
          const key = doc.s3_bucket && doc.s3_key ? `${doc.s3_bucket}/${doc.s3_key}` : `${doc.name}-${index}`
          const status = statusLabel(doc.index_status)
          const hasError = Boolean(doc.index_error)
          const indexErrorMessage = doc.index_error
            ? toUserFacingError(doc.index_error, { context: "document_index" }).message
            : null
          return (
            <article
              key={key}
              style={{
                border: `1px solid ${COLORS.border}`,
                borderRadius: "12px",
                background: COLORS.hover,
                padding: "14px",
              }}
            >
              <div style={{ display: "flex", gap: "10px", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap" }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: "0 0 4px", fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textPrimary, wordBreak: "break-word" }}>
                    {doc.name}
                  </p>
                  <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
                    {getFileTypeLabel(doc.name)} | {formatBytes(doc.size_bytes)} | {formatUpdatedAt(doc.updated_at)}
                  </p>
                  {doc.session_title && (
                    <p style={{ margin: "4px 0 0", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
                      Session: {doc.session_title}
                    </p>
                  )}
                </div>

                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    borderRadius: "999px",
                    padding: "4px 10px",
                    fontFamily: FONTS.sans,
                    fontSize: "11px",
                    textTransform: "uppercase",
                    letterSpacing: "0.03em",
                    background: hasError ? "rgba(255,107,107,0.12)" : COLORS.bg,
                    color: hasError ? COLORS.danger : COLORS.textSecondary,
                    border: `1px solid ${hasError ? "rgba(255,107,107,0.28)" : COLORS.border}`,
                  }}
                >
                  {status}
                </span>
              </div>

              <div
                style={{
                  marginTop: "10px",
                  borderRadius: "8px",
                  border: `1px solid ${COLORS.border}`,
                  background: COLORS.bg,
                  padding: "10px",
                }}
              >
                {doc.preview_text ? (
                  <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary, lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                    {doc.preview_text}
                  </p>
                ) : (
                  <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary }}>
                    Preview unavailable for this file.
                  </p>
                )}
              </div>

              {indexErrorMessage && (
                <p style={{ margin: "10px 0 0", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.danger }}>
                  {indexErrorMessage}
                </p>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}
