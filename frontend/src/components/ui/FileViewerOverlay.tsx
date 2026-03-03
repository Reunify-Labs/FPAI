"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { FONTS } from "@/lib/constants"
import { getFileTypeLabel, isImageFile, SUPPORTED_EXTENSIONS } from "@/lib/fileUtils"
import type { AttachedFile } from "@/types/file"
import type { ThemeColors } from "@/context/ThemeContext"
import { fetchDocumentDownloadUrl } from "@/lib/api"

/* ═══════════════════════════════════════════════════════════
 *  FileViewerOverlay — center overlay with X to close.
 *  Shows image, code, JSON, CSV/Excel, or file info.
 *  Topmost z-index so it appears above everything.
 *  XLSX loaded dynamically to avoid Next.js client-side errors.
 * ═══════════════════════════════════════════════════════════ */

/* PDF rendered via iframe; these decoded as UTF-8 text */
const TEXT_VIEWABLE_EXT = new Set([
  "doc", "docx", "txt", "rtf", "md", "tex",
  "csv", "tsv", "xlsx", "xls",
  ...SUPPORTED_EXTENSIONS.code,
])

async function parseExcelToCsv(base64: string): Promise<string | null> {
  try {
    const XLSX = await import("xlsx")
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const wb = XLSX.read(bytes.buffer, { type: "array" })
    const firstSheet = wb.SheetNames[0]
    if (!firstSheet) return null
    const ws = wb.Sheets[firstSheet]
    return XLSX.utils.sheet_to_csv(ws)
  } catch {
    return null
  }
}

function base64ToUtf8(base64: string): string {
  try {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return new TextDecoder().decode(bytes)
  } catch {
    return ""
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      inQuotes = !inQuotes
    } else if (inQuotes) {
      cell += c
    } else if (c === "," || c === "\t") {
      row.push(cell.trim())
      cell = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++
      row.push(cell.trim())
      cell = ""
      rows.push(row)
      row = []
    } else {
      cell += c
    }
  }
  row.push(cell.trim())
  rows.push(row)
  return rows
}

interface FileViewerOverlayProps {
  file: AttachedFile
  open: boolean
  onClose: () => void
  COLORS: ThemeColors
}

export function FileViewerOverlay({ file, open, onClose, COLORS }: FileViewerOverlayProps) {
  const [textContent, setTextContent] = useState<string | null>(null)
  const [remotePdfUrl, setRemotePdfUrl] = useState<string | null>(null)
  const [isFetchingPdfUrl, setIsFetchingPdfUrl] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    if (open) document.addEventListener("keydown", handler)
    return () => document.removeEventListener("keydown", handler)
  }, [open, onClose])

  useEffect(() => {
    if (!open || !file || !file.name) return
    setDownloadError(null)
    setTextContent(null)
    const ext = (file.name || "").split(".").pop()?.toLowerCase() ?? ""
    const previewText = String(file.previewText || "").trim()
    if (previewText) {
      setTextContent(previewText)
      return
    }
    const base64 = file.base64 ?? (file.dataUrl?.startsWith("data:") ? file.dataUrl.split(",")[1] : null)
    if (!base64) return
    if (["xlsx", "xls"].includes(ext)) {
      void parseExcelToCsv(base64).then(setTextContent)
      return
    }
    if (ext === "pdf") return /* PDF rendered via iframe, not text */
    if (!TEXT_VIEWABLE_EXT.has(ext)) return
    setTextContent(base64ToUtf8(base64))
  }, [open, file])

  const fileName = file?.name || "file"
  const isImage = file?.dataUrl && (file.type?.startsWith("image/") || isImageFile({ name: fileName }))
  const typeLabel = file ? getFileTypeLabel(fileName) : ""
  const ext = fileName.split(".").pop()?.toLowerCase() ?? ""
  const isPdf = ext === "pdf"
  const pdfBase64 = file?.base64 ?? (file?.dataUrl?.includes(",") ? file.dataUrl.split(",")[1] : null)
  const pdfDataUrl = isPdf && pdfBase64
    ? (file?.dataUrl?.startsWith("data:application/pdf") ? file.dataUrl : `data:application/pdf;base64,${pdfBase64}`)
    : null
  const pdfSource = pdfDataUrl || remotePdfUrl
  const isCsv = ["csv", "tsv"].includes(ext) || ["xlsx", "xls"].includes(ext)
  const isJson = ext === "json"
  const isCode = (SUPPORTED_EXTENSIONS.code as readonly string[]).includes(ext)

  const csvRows = useMemo(() => {
    if (!open || !file) return null
    if (!isCsv || !textContent) return null
    return parseCsv(textContent)
  }, [isCsv, textContent, open, file])

  const jsonFormatted = useMemo(() => {
    if (!open || !file) return null
    if (!isJson || !textContent) return null
    try {
      return JSON.stringify(JSON.parse(textContent), null, 2)
    } catch {
      return textContent
    }
  }, [isJson, textContent, open, file])

  const isDocView = isPdf || ["doc", "docx", "txt", "rtf", "md", "tex"].includes(ext)
  const docContentHeight = isDocView ? "calc(94vh - 90px)" : "70vh"

  const renderTextContent = () => {
    if (csvRows && csvRows.length > 0) {
      return (
        <div style={{ overflow: "auto", maxHeight: docContentHeight, width: "100%" }}>
          <table style={{ borderCollapse: "collapse", fontFamily: FONTS.mono, fontSize: "13px", width: "100%" }}>
            <tbody>
              {csvRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      style={{
                        padding: "6px 12px",
                        border: `1px solid ${COLORS.border}`,
                        color: COLORS.textPrimary,
                        whiteSpace: "pre",
                      }}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    if (jsonFormatted !== null) {
      return (
        <pre
          style={{
            margin: 0,
            fontFamily: FONTS.mono,
            fontSize: isDocView ? "15px" : "13px",
            lineHeight: 1.5,
            color: COLORS.textPrimary,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            textAlign: "left",
            width: "100%",
            maxHeight: docContentHeight,
            overflow: "auto",
          }}
        >
          {jsonFormatted}
        </pre>
      )
    }
    if ((isCode || TEXT_VIEWABLE_EXT.has(ext)) && textContent) {
      return (
        <pre
          style={{
            margin: 0,
            fontFamily: FONTS.mono,
            fontSize: isDocView ? "15px" : "13px",
            lineHeight: 1.5,
            color: COLORS.textPrimary,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            textAlign: "left",
            width: "100%",
            maxHeight: docContentHeight,
            overflow: "auto",
          }}
        >
          {textContent}
        </pre>
      )
    }
    return null
  }

  const hasTextView = (csvRows && csvRows.length > 0) || jsonFormatted !== null || (textContent && (isCode || TEXT_VIEWABLE_EXT.has(ext) || isPdf))

  useEffect(() => {
    if (!open || !file || !isPdf) return
    if (pdfDataUrl) {
      setRemotePdfUrl(null)
      setIsFetchingPdfUrl(false)
      return
    }
    if (!file.s3_key) {
      setRemotePdfUrl(null)
      setIsFetchingPdfUrl(false)
      return
    }

    let cancelled = false
    setRemotePdfUrl(null)
    setIsFetchingPdfUrl(true)
    void fetchDocumentDownloadUrl({
      s3_key: file.s3_key,
      s3_bucket: file.s3_bucket,
      session_id: file.session_id,
      name: file.name,
      type: file.type,
      disposition: "inline",
    })
      .then((url) => {
        if (cancelled) return
        setRemotePdfUrl(url)
      })
      .catch(() => {
        if (cancelled) return
        setDownloadError("Could not load PDF preview. You can still download the file.")
      })
      .finally(() => {
        if (cancelled) return
        setIsFetchingPdfUrl(false)
      })

    return () => { cancelled = true }
  }, [open, file, isPdf, pdfDataUrl])

  const handleDownload = useCallback(async () => {
    setDownloadError(null)

    if (file.dataUrl || file.url) {
      const href = file.dataUrl || file.url || ""
      const anchor = document.createElement("a")
      anchor.href = href
      anchor.download = file.name || "document"
      anchor.target = "_blank"
      anchor.rel = "noopener noreferrer"
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
      return
    }

    if (!file.s3_key) {
      setDownloadError("Download link is unavailable for this file.")
      return
    }

    setIsDownloading(true)
    try {
      const url = await fetchDocumentDownloadUrl({
        s3_key: file.s3_key,
        s3_bucket: file.s3_bucket,
        session_id: file.session_id,
        name: file.name,
        type: file.type,
        disposition: "attachment",
      })
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.target = "_blank"
      anchor.rel = "noopener noreferrer"
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
    } catch {
      setDownloadError("Failed to generate download link. Please try again.")
    } finally {
      setIsDownloading(false)
    }
  }, [file])

  if (!open) return null

  const overlay = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="File viewer"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.75)",
        backdropFilter: "blur(4px)",
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        style={{
          position: "relative",
          width: isDocView ? "96vw" : "90vw",
          maxWidth: isDocView ? "1400px" : "90vw",
          minWidth: isDocView ? "min(900px, 96vw)" : "min(600px, 90vw)",
          height: isDocView ? "94vh" : "90vh",
          maxHeight: "94vh",
          background: COLORS.modalBg,
          border: `1px solid ${COLORS.borderLight}`,
          borderRadius: "16px",
          boxShadow: "0 24px 64px rgba(0,0,0,0.5)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: filename + X */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 20px",
            borderBottom: `1px solid ${COLORS.border}`,
            flexShrink: 0,
          }}
        >
          <div>
            <p style={{ fontFamily: FONTS.sans, fontSize: "15px", fontWeight: 600, color: COLORS.textPrimary, margin: 0 }}>
              {fileName}
            </p>
            <p style={{ fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary, margin: "2px 0 0" }}>
              {typeLabel}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <button
              onClick={() => void handleDownload()}
              disabled={isDownloading}
              aria-label="Download file"
              style={{
                borderRadius: "10px",
                background: COLORS.hover,
                border: `1px solid ${COLORS.border}`,
                cursor: isDownloading ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: COLORS.textSecondary,
                padding: "0 12px",
                height: "36px",
                fontFamily: FONTS.sans,
                fontSize: "12px",
                fontWeight: 600,
                opacity: isDownloading ? 0.65 : 1,
                transition: "background 0.15s, color 0.15s",
              }}
              onMouseEnter={(e) => {
                if (isDownloading) return
                e.currentTarget.style.background = COLORS.active
                e.currentTarget.style.color = COLORS.textPrimary
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = COLORS.hover
                e.currentTarget.style.color = COLORS.textSecondary
              }}
            >
              {isDownloading ? "Preparing..." : "Download"}
            </button>

            <button
              onClick={onClose}
              aria-label="Close"
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                background: COLORS.hover,
                border: `1px solid ${COLORS.border}`,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: COLORS.textSecondary,
                transition: "background 0.15s, color 0.15s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = COLORS.active
                e.currentTarget.style.color = COLORS.textPrimary
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = COLORS.hover
                e.currentTarget.style.color = COLORS.textSecondary
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>
        {downloadError && (
          <div style={{ padding: "8px 20px 0", color: COLORS.danger, fontFamily: FONTS.sans, fontSize: "12px", flexShrink: 0 }}>
            {downloadError}
          </div>
        )}

        {/* Content — doc view: minimal padding, max space for main content */}
        <div
          style={{
            flex: 1,
            overflow: "hidden",
            padding: isDocView ? "12px" : "24px",
            display: "flex",
            alignItems: hasTextView ? "flex-start" : "center",
            justifyContent: hasTextView ? "flex-start" : "center",
            minHeight: "200px",
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          {isImage && file.dataUrl ? (
            <img
              src={file.dataUrl}
              alt={file.name}
              style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }}
            />
          ) : isPdf && pdfSource ? (
            <iframe
              src={pdfSource}
              title={file.name}
              style={{
                flex: 1,
                width: "100%",
                minWidth: 0,
                height: "100%",
                minHeight: "400px",
                border: "none",
                borderRadius: "8px",
              }}
            />
          ) : isPdf && isFetchingPdfUrl ? (
            <div style={{ color: COLORS.textTertiary, fontFamily: FONTS.sans, fontSize: "14px" }}>
              Loading PDF preview...
            </div>
          ) : hasTextView ? (
            renderTextContent()
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "12px",
                color: COLORS.textTertiary,
                fontFamily: FONTS.sans,
                fontSize: "14px",
              }}
            >
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ opacity: 0.5 }}>
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
              </svg>
              <p style={{ margin: 0 }}>Preview not available for this file type.</p>
              <p style={{ margin: 0, fontSize: "12px" }}>Download to view.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )

  if (typeof document === "undefined") return null
  return createPortal(overlay, document.body)
}
