"use client"

import React, { useState } from "react"
import { FONTS } from "@/lib/constants"
import { getFileTypeLabel, isImageFile } from "@/lib/fileUtils"
import type { AttachedFile } from "@/types/file"
import type { ThemeColors } from "@/context/ThemeContext"
import { ErrorBoundary } from "@/components/app/ErrorBoundary"
import { FileViewerOverlay } from "./FileViewerOverlay"

/* ═══════════════════════════════════════════════════════════
 *  FileAttachmentCard — styled like image 1: icon, name, type.
 *  Click opens FileViewerOverlay.
 * ═══════════════════════════════════════════════════════════ */

interface FileAttachmentCardProps {
  file: AttachedFile
  COLORS: ThemeColors
  onRemove?: () => void
  onRetry?: () => void
  /** When false, no remove button (e.g. in sent messages) */
  removable?: boolean
}

export function FileAttachmentCard({ file, COLORS, onRemove, onRetry, removable = true }: FileAttachmentCardProps) {
  const [viewerOpen, setViewerOpen] = useState(false)

  const typeLabel = getFileTypeLabel(file.name)
  const isImage = file.dataUrl && (file.type.startsWith("image/") || isImageFile({ name: file.name } as File))
  const prepStatus = file.prepareStatus
  const prepLabel =
    prepStatus === "local_selected"
      ? "Queued..."
      : prepStatus === "uploading_s3"
      ? "Uploading..."
      : prepStatus === "preparing_index"
        ? "Preparing..."
        : prepStatus === "ready"
          ? "Ready"
          : prepStatus === "failed"
            ? "Failed"
            : undefined
  const prepColor =
    prepStatus === "failed" ? COLORS.danger : prepStatus === "ready" ? COLORS.accent : COLORS.textTertiary

  const prepIndicator = prepStatus ? (
    prepStatus === "ready" ? (
      <svg width="14" height="14" viewBox="0 0 14 14" aria-label="Attachment ready">
        <circle cx="7" cy="7" r="6" fill="none" stroke={COLORS.accent} strokeWidth="1.5" />
        <path
          d="M4 7.3l1.8 1.9L10 5"
          fill="none"
          stroke={COLORS.accent}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ) : prepStatus === "failed" ? (
      <svg width="14" height="14" viewBox="0 0 14 14" aria-label="Attachment failed">
        <circle cx="7" cy="7" r="6" fill="none" stroke={COLORS.danger} strokeWidth="1.5" />
        <path
          d="M7 4.1v3.7M7 10.2h.01"
          fill="none"
          stroke={COLORS.danger}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ) : (
      <svg width="14" height="14" viewBox="0 0 14 14" aria-label="Attachment processing">
        <circle cx="7" cy="7" r="5.3" fill="none" stroke={COLORS.borderLight} strokeWidth="1.5" />
        <path
          d="M7 1.7a5.3 5.3 0 0 1 4.6 2.6"
          fill="none"
          stroke={COLORS.textTertiary}
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <animateTransform
            attributeName="transform"
            type="rotate"
            from="0 7 7"
            to="360 7 7"
            dur="0.9s"
            repeatCount="indefinite"
          />
        </path>
      </svg>
    )
  ) : null

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setViewerOpen(true)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setViewerOpen(true) } }}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          padding: "10px 14px",
          background: COLORS.hover,
          border: `1px solid ${COLORS.border}`,
          borderRadius: "10px",
          cursor: "pointer",
          transition: "background 0.15s, border-color 0.15s",
          maxWidth: "280px",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = COLORS.active
          e.currentTarget.style.borderColor = COLORS.borderLight
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = COLORS.hover
          e.currentTarget.style.borderColor = COLORS.border
        }}
      >
        {/* Icon — document or image thumbnail */}
        <div
          style={{
            width: "40px",
            height: "40px",
            borderRadius: "8px",
            background: COLORS.modalBg,
            border: `1px solid ${COLORS.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            overflow: "hidden",
          }}
        >
          {isImage && file.dataUrl ? (
            <img
              src={file.dataUrl}
              alt=""
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={COLORS.textTertiary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
          )}
        </div>

        {/* Name + type */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p
            style={{
              fontFamily: FONTS.sans,
              fontSize: "13px",
              fontWeight: 600,
              color: COLORS.textPrimary,
              margin: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {file.name}
          </p>
          <p
            style={{
              fontFamily: FONTS.sans,
              fontSize: "11px",
              color: COLORS.textTertiary,
              margin: "2px 0 0",
            }}
          >
            {typeLabel}
          </p>
          {prepLabel && (
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "2px" }}>
              {prepIndicator}
              <p
                style={{
                  fontFamily: FONTS.sans,
                  fontSize: "11px",
                  fontWeight: 600,
                  color: prepColor,
                  margin: 0,
                }}
              >
                {prepLabel}
              </p>
            </div>
          )}
        </div>

        {/* Open / Remove */}
        <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
          <span
            style={{
              fontFamily: FONTS.sans,
              fontSize: "11px",
              fontWeight: 600,
              color: COLORS.accent,
            }}
          >
            Open
          </span>
          {prepStatus === "failed" && onRetry && (
            <button
              onClick={(e) => { e.stopPropagation(); onRetry() }}
              aria-label="Retry file preparation"
              style={{
                background: "none",
                border: "none",
                padding: "2px 4px",
                cursor: "pointer",
                color: COLORS.accent,
                fontFamily: FONTS.sans,
                fontSize: "11px",
                fontWeight: 600,
              }}
            >
              Retry
            </button>
          )}
          {removable && onRemove && (
            <button
              onClick={(e) => { e.stopPropagation(); onRemove() }}
              aria-label="Remove file"
              style={{
                background: "none",
                border: "none",
                padding: "4px",
                cursor: "pointer",
                color: COLORS.textTertiary,
                display: "flex",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = COLORS.danger }}
              onMouseLeave={(e) => { e.currentTarget.style.color = COLORS.textTertiary }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <ErrorBoundary
        key={viewerOpen ? "open" : "closed"}
        fallback={
          viewerOpen ? (
            <div
              role="dialog"
              aria-modal="true"
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 99999,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(0,0,0,0.75)",
              }}
              onClick={() => setViewerOpen(false)}
            >
              <div
                style={{
                  background: COLORS.modalBg,
                  border: `1px solid ${COLORS.border}`,
                  borderRadius: "16px",
                  padding: "24px",
                  maxWidth: "400px",
                  textAlign: "center",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <p style={{ fontFamily: FONTS.sans, fontSize: "15px", color: COLORS.textPrimary, margin: "0 0 16px" }}>
                  Could not preview this file.
                </p>
                <button
                  onClick={() => setViewerOpen(false)}
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: "14px",
                    fontWeight: 600,
                    padding: "8px 20px",
                    borderRadius: "8px",
                    border: "none",
                    background: COLORS.accent,
                    color: "#000",
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          ) : null
        }
      >
        <FileViewerOverlay
          file={file}
          open={viewerOpen}
          onClose={() => setViewerOpen(false)}
          COLORS={COLORS}
        />
      </ErrorBoundary>
    </>
  )
}
