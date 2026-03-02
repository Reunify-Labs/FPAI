"use client"

import { memo } from "react"
import { createPortal } from "react-dom"
import { useChat } from "@/context/ChatContext"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { FONTS } from "@/lib/constants"
import type { ThemeColors } from "@/context/ThemeContext"

const DeleteConfirmModal = memo(function DeleteConfirmModal({ COLORS }: { COLORS: ThemeColors }) {
  const { deleteConfirmTarget, closeDeleteConfirm, deleteConversation } = useChat()

  useEscapeKey(closeDeleteConfirm)

  const handleConfirm = () => {
    if (!deleteConfirmTarget) return
    deleteConversation(deleteConfirmTarget.id)
    closeDeleteConfirm()
  }

  if (!deleteConfirmTarget) return null

  const isDark = COLORS.textPrimary === "#FFFFFF"
  const backdropBg = isDark ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.4)"

  const content = (
    <>
      {/* Backdrop — fade in */}
      <div
        onClick={closeDeleteConfirm}
        role="presentation"
        style={{
          position: "fixed",
          inset: 0,
          background: backdropBg,
          zIndex: 200,
          backdropFilter: "blur(4px)",
          animation: "fpDeleteBackdropIn 0.2s ease-out forwards",
        }}
      />
      {/* Dialog — scale + fade in */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fp-delete-title"
        aria-describedby="fp-delete-desc"
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "400px",
          maxWidth: "90vw",
          background: COLORS.modalBg,
          border: `1px solid ${COLORS.borderLight}`,
          borderRadius: "16px",
          padding: "24px",
          zIndex: 201,
          boxShadow: "0 24px 48px rgba(0,0,0,0.3)",
          animation: "fpDeleteDialogIn 0.25s cubic-bezier(0.34, 1.56, 0.64, 1) forwards",
        }}
      >
        <h2
          id="fp-delete-title"
          style={{
            fontFamily: FONTS.sans,
            fontSize: "18px",
            fontWeight: 600,
            color: COLORS.textPrimary,
            margin: "0 0 8px 0",
          }}
        >
          Delete session?
        </h2>
        <p
          id="fp-delete-desc"
          style={{
            fontFamily: FONTS.sans,
            fontSize: "14px",
            color: COLORS.textSecondary,
            margin: "0 0 24px 0",
            lineHeight: 1.5,
          }}
        >
          &quot;{deleteConfirmTarget.title}&quot; will be permanently deleted. This cannot be undone.
        </p>
        <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
          <button
            onClick={closeDeleteConfirm}
            style={{
              fontFamily: FONTS.sans,
              fontSize: "14px",
              fontWeight: 500,
              color: COLORS.textSecondary,
              background: COLORS.hover,
              border: "none",
              borderRadius: "8px",
              padding: "10px 20px",
              cursor: "pointer",
              transition: "background 0.15s, color 0.15s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = COLORS.borderLight
              e.currentTarget.style.color = COLORS.textPrimary
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = COLORS.hover
              e.currentTarget.style.color = COLORS.textSecondary
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            style={{
              fontFamily: FONTS.sans,
              fontSize: "14px",
              fontWeight: 500,
              color: "#fff",
              background: COLORS.danger,
              border: "none",
              borderRadius: "8px",
              padding: "10px 20px",
              cursor: "pointer",
              transition: "opacity 0.15s, transform 0.1s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.opacity = "0.9"
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = "1"
            }}
          >
            Delete
          </button>
        </div>
      </div>
    </>
  )

  return createPortal(content, document.body)
})

export { DeleteConfirmModal }
