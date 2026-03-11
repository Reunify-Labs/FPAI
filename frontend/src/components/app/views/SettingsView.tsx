"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useThemeColors, useIsDark, useExp1 } from "@/context/ThemeContext"
import { FONTS } from "@/lib/constants"
import { fetchUserMemory, clearUserMemory, fetchUserStatus, type UserStatus, type UserStorageUsage } from "@/lib/api"
import { getSettingsCache, setSettingsCache } from "@/lib/settingsCache"
import { RefreshIcon } from "@/components/app/Icons"

function formatBytes(size?: number | null): string {
  if (!Number.isFinite(size) || size == null || size < 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let value = size
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const fixed = value >= 10 || unitIndex === 0 ? 0 : 1
  return `${value.toFixed(fixed)} ${units[unitIndex]}`
}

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

function readInitialFromCache(): {
  memoryData: Record<string, unknown>
  memoryHasData: boolean
  tokenUsage: UserStatus["usage"] | null
  storageUsage: UserStorageUsage | null
  fromCache: boolean
} {
  const cached = getSettingsCache()
  if (cached) {
    const usage = cached.tokenUsage
    const tokenUsage: UserStatus["usage"] | null =
      usage == null
        ? null
        : {
            total_tokens_used: usage.total_tokens_used,
            limit: usage.limit,
            reset_date: usage.reset_date ?? "",
          }
    const storage = cached.storageUsage
    const storageUsage: UserStorageUsage | null =
      storage == null
        ? null
        : {
            used_bytes: Number(storage.used_bytes || 0),
            reserved_bytes: Number(storage.reserved_bytes || 0),
            limit_bytes: Number(storage.limit_bytes || 0),
            available_bytes: Number(storage.available_bytes || 0),
          }
    return {
      memoryData: cached.memory ?? {},
      memoryHasData: cached.hasMemory ?? false,
      tokenUsage,
      storageUsage,
      fromCache: true,
    }
  }
  return {
    memoryData: {},
    memoryHasData: false,
    tokenUsage: null,
    storageUsage: null,
    fromCache: false,
  }
}

export function SettingsView() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const initial = useRef(readInitialFromCache())
  const [memoryLoading, setMemoryLoading] = useState(!initial.current.fromCache)
  const [memoryClearing, setMemoryClearing] = useState(false)
  const [memoryError, setMemoryError] = useState<string | null>(null)
  const [memoryData, setMemoryData] = useState<Record<string, unknown>>(initial.current.memoryData)
  const [memoryHasData, setMemoryHasData] = useState(initial.current.memoryHasData)
  const [tokenUsage, setTokenUsage] = useState<UserStatus["usage"] | null>(initial.current.tokenUsage)
  const [storageUsage, setStorageUsage] = useState<UserStorageUsage | null>(initial.current.storageUsage)
  const [statusLoading, setStatusLoading] = useState(!initial.current.fromCache)

  const loadMemory = useCallback(async (silent = false) => {
    if (!silent) setMemoryLoading(true)
    setMemoryError(null)
    try {
      const result = await fetchUserMemory()
      setMemoryData(result.memory)
      setMemoryHasData(result.hasMemory)
      setSettingsCache({ memory: result.memory, hasMemory: result.hasMemory })
    } catch (err) {
      setMemoryError(err instanceof Error ? err.message : "Failed to load memory")
    } finally {
      if (!silent) setMemoryLoading(false)
    }
  }, [])

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setStatusLoading(true)
    try {
      const result = await fetchUserStatus()
      setTokenUsage(result.usage)
      setStorageUsage(result.storage)
      setSettingsCache({ tokenUsage: result.usage, storageUsage: result.storage })
    } catch (err) {
      console.error("Failed to load user status:", err)
    } finally {
      if (!silent) setStatusLoading(false)
    }
  }, [])

  useEffect(() => {
    const silent = initial.current.fromCache
    void loadMemory(silent)
    void loadStatus(silent)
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
  const usedBytes = storageUsage?.used_bytes ?? 0
  const reservedBytes = storageUsage?.reserved_bytes ?? 0
  const limitBytes = storageUsage?.limit_bytes ?? 0
  const strictAvailableBytes = Math.max(0, limitBytes - usedBytes - reservedBytes)
  const storagePercent = limitBytes > 0 ? Math.min(100, ((usedBytes + reservedBytes) / limitBytes) * 100) : 0

  return (
    <div style={{ padding: "40px 40px 60px", maxWidth: "760px", margin: "0 auto", width: "100%", height: "100%", overflowY: "auto", display: "flex", flexDirection: "column", minHeight: 0 }}>
      <h2 style={{ fontFamily: FONTS.sans, fontSize: "28px", fontWeight: 600, color: COLORS.textPrimary, margin: "0 0 8px", flexShrink: 0 }}>
        Settings
      </h2>
      <p style={{ margin: "0 0 18px", fontFamily: FONTS.sans, fontSize: "14px", color: COLORS.textTertiary, lineHeight: 1.5, flexShrink: 0 }}>
        Manage your saved profile memory used for personalized responses and view platform limits.
      </p>

      {tokenUsage !== null && (
        <section
          style={{
            border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
            borderRadius: exp1.active ? "16px" : "12px",
            background: exp1.active ? "rgba(18,18,24,0.5)" : COLORS.hover,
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

      {storageUsage !== null && (
        <section
          style={{
            border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
            borderRadius: exp1.active ? "16px" : "12px",
            background: exp1.active ? "rgba(18,18,24,0.5)" : COLORS.hover,
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            marginBottom: "24px",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
            <h3 style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "16px", fontWeight: 600, color: COLORS.textPrimary }}>
              Storage Usage
            </h3>
            {statusLoading && (
              <span style={{ fontSize: "12px", color: COLORS.textTertiary, fontFamily: FONTS.sans }}>
                Refreshing…
              </span>
            )}
          </div>

          <div style={{ marginBottom: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", fontFamily: FONTS.sans, color: COLORS.textSecondary, marginBottom: "6px" }}>
              <span>{formatBytes(usedBytes)} used + {formatBytes(reservedBytes)} reserved</span>
              <span>{formatBytes(limitBytes)} limit</span>
            </div>
            <div style={{ height: "6px", width: "100%", background: COLORS.hover, borderRadius: "3px", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  background: usedBytes + reservedBytes >= limitBytes ? COLORS.danger : COLORS.accent,
                  width: `${storagePercent}%`,
                  transition: "width 0.3s ease-out",
                }}
              />
            </div>
          </div>

          <p style={{ margin: 0, fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textTertiary }}>
            Available: {formatBytes(strictAvailableBytes)}
          </p>
        </section>
      )}

      <section
        data-exp1-card={exp1.active ? "" : undefined}
        style={{
          border: `1px solid ${exp1.active ? "rgba(255,255,255,0.06)" : COLORS.border}`,
          borderRadius: exp1.active ? "16px" : "12px",
          background: exp1.active ? "rgba(18,18,24,0.5)" : COLORS.hover,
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
            onClick={() => { void loadMemory(false); void loadStatus(false) }}
            disabled={memoryLoading}
            aria-label={memoryLoading ? "Refreshing" : "Refresh"}
            style={{
              border: `1px solid ${COLORS.border}`,
              borderRadius: "8px",
              background: "transparent",
              color: memoryLoading ? COLORS.textTertiary : COLORS.textSecondary,
              padding: "8px",
              cursor: memoryLoading ? "not-allowed" : "pointer",
              opacity: memoryLoading ? 0.7 : 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <RefreshIcon size={18} />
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
              background: isDark ? "rgba(255,107,107,0.08)" : "rgba(229,62,62,0.08)",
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
