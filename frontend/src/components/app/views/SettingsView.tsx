"use client"

import { useState, useEffect, useCallback } from "react"
import { useThemeColors } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"
import { fetchUserMemory, clearUserMemory, fetchUserStatus, type UserStatus } from "@/lib/api"

function formatMemoryValue(value: unknown): string {
  if (value === null || value === undefined) return "-"
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function SettingsView() {
  const COLORS = useThemeColors()
  const [memoryLoading, setMemoryLoading] = useState(true)
  const [memoryClearing, setMemoryClearing] = useState(false)
  const [memoryError, setMemoryError] = useState<string | null>(null)
  const [memoryData, setMemoryData] = useState<Record<string, unknown>>({})
  const [memoryHasData, setMemoryHasData] = useState(false)
  const [tokenUsage, setTokenUsage] = useState<UserStatus["usage"] | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)

  const loadMemory = useCallback(async () => {
    setMemoryLoading(true)
    setMemoryError(null)
    try {
      const result = await fetchUserMemory()
      setMemoryData(result.memory)
      setMemoryHasData(result.hasMemory)
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : "Failed to load memory")
    } finally {
      setMemoryLoading(false)
    }
  }, [])

  const loadStatus = useCallback(async () => {
    setStatusLoading(true)
    try {
      const result = await fetchUserStatus()
      setTokenUsage(result.usage)
    } catch (err) {
      console.error("Failed to load user status:", err)
    } finally {
      setStatusLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadMemory()
    void loadStatus()
  }, [loadMemory, loadStatus])

  const handleClearMemory = useCallback(async () => {
    setMemoryClearing(true)
    setMemoryError(null)
    try {
      await clearUserMemory()
      setMemoryData({})
      setMemoryHasData(false)
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : "Failed to clear memory")
    } finally {
      setMemoryClearing(false)
    }
  }, [])

  const memoryEntries = Object.entries(memoryData)

  return (
    <div style={{ padding: "40px", maxWidth: "760px", margin: "0 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 8px", flexShrink: 0 }}>
        Settings
      </h2>
      <p style={{ margin: "0 0 18px", fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, lineHeight: 1.5, flexShrink: 0 }}>
        Manage your saved profile memory used for personalized responses and view platform limits.
      </p>

      {tokenUsage !== null && (
        <section
          style={{
            border: `1px solid ${COLORS.border}`,
            borderRadius: "12px",
            background: COLORS.bg,
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            marginBottom: "24px",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <h3 style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
              Token Usage
            </h3>
            {statusLoading && (
              <span style={{ fontSize: "12px", color: COLORS.textTertiary, fontFamily: FONTS.sans }}>
                Refreshing…
              </span>
            )}
          </div>

          <div style={{ marginBottom: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", fontFamily: FONTS.sans, color: COLORS.textSecondary, marginBottom: "6px" }}>
              <span>{tokenUsage.total_tokens_used.toLocaleString()} tokens used</span>
              <span>{tokenUsage.limit.toLocaleString()} limit</span>
            </div>
            <div style={{ height: "6px", width: "100%", background: COLORS.hover, borderRadius: "3px", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  background: tokenUsage.total_tokens_used >= tokenUsage.limit ? COLORS.danger : COLORS.accent,
                  width: `${Math.min(100, (tokenUsage.total_tokens_used / (tokenUsage.limit || 1)) * 100)}%`,
                  transition: "width 0.3s ease-out"
                }}
              />
            </div>
          </div>

          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
            Resets daily at 12 AM Eastern Time (EST). Last reset: {tokenUsage.reset_date || "N/A"}
          </p>
        </section>
      )}

      <section
        style={{
          border: `1px solid ${COLORS.border}`,
          borderRadius: "12px",
          background: COLORS.hover,
          padding: "14px",
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "12px", flexWrap: "wrap" }}>
          <h3 style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
            Saved Memory
          </h3>
          <button
            onClick={() => void loadMemory()}
            disabled={memoryLoading}
            style={{
              border: `1px solid ${COLORS.border}`,
              borderRadius: "8px",
              background: "transparent",
              color: memoryLoading ? COLORS.textTertiary : COLORS.textSecondary,
              fontFamily: FONTS.sans,
              fontSize: "12px",
              padding: "6px 10px",
              cursor: memoryLoading ? "not-allowed" : "pointer",
              opacity: memoryLoading ? 0.7 : 1,
            }}
          >
            {memoryLoading ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {memoryLoading ? (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary }}>
            Loading saved memory…
          </p>
        ) : memoryError ? (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.danger }}>
            {memoryError}
          </p>
        ) : !memoryHasData || memoryEntries.length === 0 ? (
          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textTertiary }}>
            No saved memory yet.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", overflowY: "auto", maxHeight: "420px" }}>
            {memoryEntries.map(([key, value]) => (
              <div
                key={key}
                style={{
                  border: `1px solid ${COLORS.border}`,
                  borderRadius: "8px",
                  background: COLORS.bg,
                  padding: "8px 10px",
                }}
              >
                <p style={{ margin: "0 0 4px", fontFamily: FONTS.sans, fontSize: "11px", color: COLORS.textTertiary, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {key.replace(/_/g, " ")}
                </p>
                <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textSecondary, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {formatMemoryValue(value)}
                </p>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-start" }}>
          <button
            onClick={() => { void handleClearMemory() }}
            disabled={memoryClearing || memoryLoading || !memoryHasData}
            style={{
              border: "none",
              borderRadius: "8px",
              background: "rgba(255,107,107,0.08)",
              color: COLORS.danger,
              fontFamily: FONTS.sans,
              fontSize: "12px",
              padding: "8px 12px",
              cursor: memoryClearing || memoryLoading || !memoryHasData ? "not-allowed" : "pointer",
              opacity: memoryClearing || memoryLoading || !memoryHasData ? 0.6 : 1,
            }}
          >
            {memoryClearing ? "Clearing…" : "Clear Memory"}
          </button>
        </div>
      </section>

      <div style={{ marginTop: "14px" }}>
        <p style={{ color: COLORS.textTertiary, fontSize: "13px", fontFamily: FONTS.sans, lineHeight: 1.6, margin: 0 }}>
          More account settings are coming soon.
        </p>
      </div>
    </div>
  )
}
