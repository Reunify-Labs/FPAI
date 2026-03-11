"use client"

import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { useScrollbarOnScroll } from "@/hooks/useScrollbarOnScroll"
import { FONTS } from "@/lib/constants"
import { deleteUserDocument, fetchUserDocuments, fetchUserStatus, type UserDocument, type UserStorageUsage } from "@/lib/api"
import { RefreshIcon } from "@/components/app/Icons"
import { getFileTypeLabel, SUPPORTED_EXTENSIONS } from "@/lib/fileUtils"
import { logHiddenError, toUserFacingError } from "@/lib/userFacingErrors"
import { FileViewerOverlay } from "@/components/ui/FileViewerOverlay"
import type { AttachedFile } from "@/types/file"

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

/** Convert a UserDocument to an AttachedFile for the viewer overlay */
function docToAttachedFile(doc: UserDocument): AttachedFile {
  const ext = (doc.name || "").split(".").pop()?.toLowerCase() ?? ""
  const isTextViewable = [
    "txt", "md", "tex", "csv", "tsv", "rtf",
    ...(SUPPORTED_EXTENSIONS.code as readonly string[]),
  ].includes(ext)

  // For text-viewable files, encode preview_text as base64 so the viewer can render it
  let base64: string | undefined
  if (isTextViewable && doc.preview_text) {
    try {
      base64 = btoa(unescape(encodeURIComponent(doc.preview_text)))
    } catch {
      // ignore encoding errors
    }
  }

  return {
    id: doc.s3_key ?? doc.name,
    name: doc.name,
    type: doc.type || "application/octet-stream",
    base64,
    previewText: doc.preview_text || undefined,
    s3_key: doc.s3_key || undefined,
    s3_bucket: doc.s3_bucket || undefined,
    session_id: doc.session_id || undefined,
  }
}

export function DocumentsView() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [documents, setDocuments] = useState<UserDocument[]>([])
  const [storageUsage, setStorageUsage] = useState<UserStorageUsage | null>(null)
  const [storageLoading, setStorageLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deletingKey, setDeletingKey] = useState<string | null>(null)
  const [viewerDoc, setViewerDoc] = useState<AttachedFile | null>(null)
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

  const loadStorageUsage = useCallback(async (silent = false) => {
    if (!silent) setStorageLoading(true)
    try {
      const status = await fetchUserStatus()
      setStorageUsage(status.storage)
    } catch (err) {
      logHiddenError("documents.storage.load", err)
    } finally {
      if (!silent) setStorageLoading(false)
    }
  }, [])

  const handleDelete = useCallback(async (doc: UserDocument) => {
    const s3Key = String(doc.s3_key || "").trim()
    if (!s3Key) return
    if (typeof window !== "undefined") {
      const confirmed = window.confirm(`Delete "${doc.name}"? This cannot be undone.`)
      if (!confirmed) return
    }

    const rowKey = doc.s3_bucket && doc.s3_key ? `${doc.s3_bucket}/${doc.s3_key}` : `${doc.name}-${doc.session_id || ""}`
    setDeletingKey(rowKey)
    setActionError(null)
    try {
      const result = await deleteUserDocument({
        s3_key: s3Key,
        s3_bucket: doc.s3_bucket || undefined,
        session_id: doc.session_id || undefined,
      })
      setDocuments((prev) => {
        const next = prev.filter((item) => {
          const itemKey = String(item.s3_key || "").trim()
          const itemBucket = String(item.s3_bucket || "").trim()
          return !(itemKey === s3Key && itemBucket === String(doc.s3_bucket || "").trim())
        })
        writeDocumentsCache(next)
        return next
      })
      setStorageUsage(result.storage)
      if (viewerDoc?.s3_key && viewerDoc.s3_key === s3Key) {
        setViewerDoc(null)
      }
    } catch (err) {
      const mapped = toUserFacingError(err, {
        context: "generic",
        fallback: "We could not delete this document right now. Please try again.",
      })
      logHiddenError("documents.delete", err, {
        template_id: mapped.templateId,
        raw_message: mapped.rawMessage,
      })
      setActionError(mapped.message)
    } finally {
      setDeletingKey(null)
    }
  }, [viewerDoc])

  useEffect(() => {
    const controller = new AbortController()
    const cached = readDocumentsCache()
    if (cached && cached.length > 0) {
      setDocuments(cached)
      setLoading(false)
      // Background refresh — don't show spinner
      void loadDocuments(controller.signal, () => {})
      void loadStorageUsage(true)
    } else {
      void loadDocuments(controller.signal)
      void loadStorageUsage()
    }
    return () => controller.abort()
  }, [loadDocuments, loadStorageUsage])

  const usedBytes = storageUsage?.used_bytes ?? 0
  const reservedBytes = storageUsage?.reserved_bytes ?? 0
  const limitBytes = storageUsage?.limit_bytes ?? 0
  const strictAvailableBytes = Math.max(0, limitBytes - usedBytes - reservedBytes)
  const storagePercent = limitBytes > 0 ? Math.min(100, ((usedBytes + reservedBytes) / limitBytes) * 100) : 0

  return (
    <div style={{ padding: "40px", maxWidth: "960px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "8px", flexShrink: 0 }}>
        <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, margin: 0, flexShrink: 0 }}>
          My documents
        </h2>
        <button
          onClick={() => {
            void loadDocuments()
            void loadStorageUsage()
          }}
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

      {storageUsage && (
        <section
          data-exp1-card={exp1.active ? "" : undefined}
          style={{
            border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
            borderRadius: exp1.active ? "16px" : "12px",
            background: exp1.active ? "rgba(18,18,24,0.5)" : COLORS.hover,
            padding: "12px 14px",
            marginBottom: "12px",
            flexShrink: 0,
            transition: exp1.active ? `all 0.5s ${exp1.ease}` : undefined,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "6px", flexWrap: "wrap" }}>
            <strong style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textPrimary }}>
              Storage
            </strong>
            <span style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
              {storageLoading ? "Refreshing…" : `${formatBytes(strictAvailableBytes)} available`}
            </span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textSecondary, marginBottom: "6px" }}>
            <span>{formatBytes(usedBytes)} used + {formatBytes(reservedBytes)} reserved</span>
            <span>{formatBytes(limitBytes)} limit</span>
          </div>
          <div style={{ height: "6px", width: "100%", background: COLORS.bg, borderRadius: "3px", overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                background: usedBytes + reservedBytes >= limitBytes ? COLORS.danger : COLORS.accent,
                width: `${storagePercent}%`,
                transition: "width 0.3s ease-out",
              }}
            />
          </div>
        </section>
      )}

      {error && (
        <p style={{ margin: "0 0 12px", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.danger, flexShrink: 0 }}>
          {error}
        </p>
      )}
      {actionError && (
        <p style={{ margin: "0 0 12px", fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.danger, flexShrink: 0 }}>
          {actionError}
        </p>
      )}

      <div ref={listScrollRef} data-fp-scrollbar style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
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
          const typeLabel = getFileTypeLabel(doc.name)
          return (
            <article
              key={key}
              data-exp1-card={exp1.active ? "" : undefined}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "14px",
                padding: "14px 16px",
                border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
                borderRadius: exp1.active ? "14px" : "12px",
                background: exp1.active ? "rgba(18,18,24,0.5)" : COLORS.hover,
                minHeight: "72px",
                transition: exp1.active ? `all 0.5s ${exp1.ease}` : "background 0.15s, border-color 0.15s",
                cursor: "default",
              }}
              onMouseEnter={(e) => {
                if (!exp1.active) {
                  e.currentTarget.style.background = COLORS.active
                  e.currentTarget.style.borderColor = COLORS.borderLight
                }
              }}
              onMouseLeave={(e) => {
                if (!exp1.active) {
                  e.currentTarget.style.background = COLORS.hover
                  e.currentTarget.style.borderColor = COLORS.border
                }
              }}
            >
              {/* File icon */}
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "8px",
                  background: COLORS.bg,
                  border: `1px solid ${COLORS.border}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={COLORS.textTertiary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
              </div>

              {/* Name + metadata */}
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
                <p style={{
                  margin: 0, fontFamily: FONTS.sans, fontSize: "14px", fontWeight: 600,
                  color: COLORS.textPrimary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                  {doc.name}
                </p>
                <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
                  {typeLabel} | {formatBytes(doc.size_bytes)} | {formatUpdatedAt(doc.updated_at)}
                </p>
                {indexErrorMessage && (
                  <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "11px", color: COLORS.danger }}>
                    {indexErrorMessage}
                  </p>
                )}
              </div>

              {/* Status badge */}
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
                  flexShrink: 0,
                  background: hasError ? "rgba(255,107,107,0.12)" : COLORS.bg,
                  color: hasError ? COLORS.danger : COLORS.textSecondary,
                  border: `1px solid ${hasError ? "rgba(255,107,107,0.28)" : COLORS.border}`,
                }}
              >
                {status}
              </span>

              {/* Open button */}
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                <button
                  onClick={() => setViewerDoc(docToAttachedFile(doc))}
                  disabled={deletingKey === key}
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: "12px",
                    fontWeight: 600,
                    color: isDark ? "#000" : "#fff",
                    background: COLORS.accent,
                    border: "none",
                    borderRadius: "8px",
                    padding: "7px 16px",
                    cursor: deletingKey === key ? "not-allowed" : "pointer",
                    opacity: deletingKey === key ? 0.6 : 1,
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                    transition: "opacity 0.15s",
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.opacity = deletingKey === key ? "0.6" : "0.85" }}
                  onMouseLeave={(e) => { e.currentTarget.style.opacity = deletingKey === key ? "0.6" : "1" }}
                >
                  Open
                </button>
                {doc.s3_key && (
                  <button
                    onClick={() => void handleDelete(doc)}
                    disabled={deletingKey === key}
                    style={{
                      fontFamily: FONTS.sans,
                      fontSize: "12px",
                      fontWeight: 600,
                      color: COLORS.danger,
                      background: "transparent",
                      border: `1px solid ${COLORS.danger}`,
                      borderRadius: "8px",
                      padding: "7px 12px",
                      cursor: deletingKey === key ? "not-allowed" : "pointer",
                      opacity: deletingKey === key ? 0.6 : 1,
                      flexShrink: 0,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {deletingKey === key ? "Deleting…" : "Delete"}
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {/* File viewer overlay */}
      {viewerDoc && (
        <FileViewerOverlay
          file={viewerDoc}
          open
          onClose={() => setViewerDoc(null)}
          COLORS={COLORS}
        />
      )}
    </div>
  )
}
