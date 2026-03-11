"use client"

import { memo } from "react"
import { createPortal } from "react-dom"
import { useChat } from "@/context/ChatContext"
import { useEscapeKey } from "@/hooks/useEscapeKey"
import { FONTS } from "@/lib/constants"
import { useExp1 } from "@/context/ThemeContext"
import type { ThemeColors } from "@/context/ThemeContext"

const DeleteConfirmModal = memo(function DeleteConfirmModal({ COLORS }: { COLORS: ThemeColors }) {
  const { deleteConfirmTarget, closeDeleteConfirm, deleteConversation } = useChat()
  const exp1 = useExp1()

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
        {...(exp1.active ? { "data-exp1-popup": "" } : {})}
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "400px",
          maxWidth: "90vw",
          background: COLORS.modalBg,
          border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.borderLight}`,
          borderRadius: exp1.active ? "20px" : "16px",
          padding: "24px",
          zIndex: 201,
          backdropFilter: exp1.active ? exp1.glass : undefined,
          WebkitBackdropFilter: exp1.active ? exp1.glass : undefined,
          boxShadow: exp1.active
            ? "0 8px 40px rgba(0,0,0,0.4)"
            : "0 24px 48px rgba(0,0,0,0.3)",
          transition: exp1.active ? "all 0.5s cubic-bezier(0.22,1,0.36,1)" : undefined,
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
              background: exp1.active ? "rgba(255,255,255,0.06)" : COLORS.hover,
              border: exp1.active ? "1px solid rgba(255,255,255,0.08)" : "none",
              borderRadius: exp1.active ? exp1.radiusSm : "8px",
              padding: "10px 20px",
              cursor: "pointer",
              transition: exp1.active ? exp1.transition : "background 0.15s, color 0.15s",
              backdropFilter: exp1.active ? "blur(12px)" : undefined,
            }}
            onMouseEnter={(e) => {
              if (exp1.active) {
                e.currentTarget.style.background = "rgba(212,175,55,0.10)"
                e.currentTarget.style.borderColor = "rgba(212,175,55,0.25)"
                e.currentTarget.style.color = COLORS.textPrimary
              } else {
                e.currentTarget.style.background = COLORS.borderLight
                e.currentTarget.style.color = COLORS.textPrimary
              }
            }}
            onMouseLeave={(e) => {
              if (exp1.active) {
                e.currentTarget.style.background = "rgba(255,255,255,0.06)"
                e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"
                e.currentTarget.style.color = COLORS.textSecondary
              } else {
                e.currentTarget.style.background = COLORS.hover
                e.currentTarget.style.color = COLORS.textSecondary
              }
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
              border: exp1.active ? "1px solid rgba(212,175,55,0.15)" : "none",
              borderRadius: exp1.active ? exp1.radiusSm : "8px",
              padding: "10px 20px",
              cursor: "pointer",
              transition: exp1.active ? exp1.transition : "opacity 0.15s, transform 0.1s",
              boxShadow: exp1.active
                ? "0 0 12px rgba(212,175,55,0.12), 0 2px 8px rgba(0,0,0,0.3)"
                : undefined,
            }}
            onMouseEnter={(e) => {
              if (exp1.active) {
                e.currentTarget.style.boxShadow = "0 0 20px rgba(212,175,55,0.22), 0 4px 12px rgba(0,0,0,0.35)"
                e.currentTarget.style.borderColor = "rgba(212,175,55,0.3)"
              }
              e.currentTarget.style.opacity = "0.9"
            }}
            onMouseLeave={(e) => {
              if (exp1.active) {
                e.currentTarget.style.boxShadow = "0 0 12px rgba(212,175,55,0.12), 0 2px 8px rgba(0,0,0,0.3)"
                e.currentTarget.style.borderColor = "rgba(212,175,55,0.15)"
              }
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
