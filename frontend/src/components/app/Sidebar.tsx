"use client"

import { useState, useRef, useEffect, useCallback, useMemo, memo } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useChat, MOCK_RECENT_IDS } from "@/context/ChatContext"
import { useTheme, useThemeColors, useLogoFilter, useIsDark, type ThemePreference } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { useIsMobile } from "@/hooks/useIsMobile"
import {
  PlusCircleIcon,
  BlocksIcon,
  SearchIcon,
  GuideIcon,
  DiscordIcon,
  FeedbackIcon,
  ChevronDoubleIcon,
  TrashIcon,
  EditIcon,
} from "./Icons"
import {
  FONTS,
  SIDEBAR_WIDTH_EXPANDED,
  SIDEBAR_WIDTH_COLLAPSED,
  EASE_OUT,
  DISCORD_URL,
} from "@/lib/constants"
import type { Conversation } from "@/types/chat"

type RecentBucketKey = "today" | "yesterday" | "last7Days" | "lastMonth" | "older"

const RECENT_BUCKET_ORDER: RecentBucketKey[] = ["today", "yesterday", "last7Days", "lastMonth", "older"]

const RECENT_BUCKET_LABELS: Record<RecentBucketKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  last7Days: "Last 7 days",
  lastMonth: "Last month",
  older: "Older",
}

function parseConversationTime(conversation: Conversation): number {
  const ts = Date.parse(conversation.updatedAt || conversation.createdAt || "")
  return Number.isNaN(ts) ? 0 : ts
}

function classifyConversationTime(timestampMs: number, now = new Date()): RecentBucketKey {
  if (!timestampMs) return "older"

  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const startOfTodayMs = startOfToday.getTime()
  const startOfYesterdayMs = startOfTodayMs - 24 * 60 * 60 * 1000
  const startOfLast7DaysMs = startOfTodayMs - 7 * 24 * 60 * 60 * 1000
  const startOfLastMonthMs = startOfTodayMs - 30 * 24 * 60 * 60 * 1000

  if (timestampMs >= startOfTodayMs) return "today"
  if (timestampMs >= startOfYesterdayMs) return "yesterday"
  if (timestampMs >= startOfLast7DaysMs) return "last7Days"
  if (timestampMs >= startOfLastMonthMs) return "lastMonth"
  return "older"
}

/* ═══════════════════════════════════════════════════════════
 *  MenuItem — memoized sidebar row, prevents re-render of
 *  every item when one item's hover state changes.
 * ═══════════════════════════════════════════════════════════ */
/* Polygon indicator — blinks when active, static on hover, hidden otherwise */
function PolygonIndicator({ active, hovered }: { active: boolean; hovered: boolean }) {
  const show = active || hovered
  const logoFilter = useLogoFilter()
  if (!show) return null
  return (
    <img
      src="/assets/Polygon.svg"
      alt=""
      width={8}
      height={9}
      style={{
        marginLeft: "auto",
        flexShrink: 0,
        ...logoFilter,
        opacity: active && !hovered ? undefined : 0.5,
        animation: active && !hovered ? "polygonBlink 1.5s ease-in-out infinite" : "none",
      }}
    />
  )
}

const MenuItem = memo(function MenuItem({
  icon,
  label,
  expanded,
  active = false,
  onClick,
  indicator = false,
}: {
  icon: React.ReactNode
  label: string
  expanded: boolean
  active?: boolean
  onClick?: () => void
  /** Show polygon indicator when active (blink) or hovered (static) */
  indicator?: boolean
}) {
  const COLORS = useThemeColors()
  const [hovered, setHovered] = useState(false)

  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      role="menuitem"
      aria-current={active ? "page" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "14px",
        width: "100%",
        padding: expanded ? "10px 16px" : "10px 0",
        justifyContent: expanded ? "flex-start" : "center",
        background: active ? COLORS.active : hovered ? COLORS.hover : "transparent",
        border: "none",
        borderRadius: "10px",
        color: active || hovered ? COLORS.textPrimary : COLORS.textMuted,
        cursor: "pointer",
        transition: "background 0.2s, color 0.2s",
        outline: "none",
      }}
    >
      <span style={{ flexShrink: 0, display: "flex" }}>{icon}</span>
      {expanded && (
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: "13px",
            fontWeight: 400,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {label}
        </span>
      )}
      {expanded && indicator && (
        <PolygonIndicator active={active} hovered={hovered} />
      )}
    </button>
  )
})

/* ═══════════════════════════════════════════════════════════
 *  RecentItem — single recent conversation row, memoized.
 * ═══════════════════════════════════════════════════════════ */
const RecentItem = memo(function RecentItem({
  id,
  title,
  isActive,
  onSelect,
  onRename,
  onDelete,
}: {
  id: string
  title: string
  isActive: boolean
  onSelect: () => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
}) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const [hovered, setHovered] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(title)
  const editRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) {
      editRef.current?.focus()
      editRef.current?.select()
    }
  }, [editing])

  const confirmRename = useCallback(() => {
    if (editValue.trim()) onRename(id, editValue.trim())
    setEditing(false)
  }, [id, editValue, onRename])

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") onSelect() }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "6px",
        padding: "9px 10px",
        borderRadius: "6px",
        cursor: "pointer",
        background: isActive ? COLORS.hover : hovered ? (isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)") : "transparent",
        transition: "background 0.15s",
      }}
    >
      {editing ? (
        <input
          ref={editRef}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={confirmRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") confirmRename()
            if (e.key === "Escape") setEditing(false)
          }}
          onClick={(e) => e.stopPropagation()}
          style={{
            flex: 1,
            background: COLORS.hover,
            border: `1px solid ${isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)"}`,
            borderRadius: "4px",
            color: COLORS.textPrimary,
            fontSize: "13px",
            fontFamily: FONTS.sans,
            padding: "2px 6px",
            outline: "none",
          }}
        />
      ) : (
        <span
          style={{
            fontFamily: FONTS.sans,
            fontSize: "13px",
            color: COLORS.textSecondary,
            flex: 1,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {title}
        </span>
      )}

      {hovered && !editing && (
        <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
          <button
            onClick={(e) => { e.stopPropagation(); setEditing(true); setEditValue(title) }}
            style={{ background: "none", border: "none", color: COLORS.textTertiary, cursor: "pointer", padding: "2px", display: "flex", transition: "color 0.15s" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = COLORS.textPrimary)}
            onMouseLeave={(e) => (e.currentTarget.style.color = COLORS.textTertiary)}
            aria-label={`Rename ${title}`}
          >
            <EditIcon />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              const firstConfirm = window.confirm(`Delete "${title}"? This cannot be undone.`)
              if (!firstConfirm) return
              const secondConfirm = window.confirm("Please confirm again: permanently delete this session?")
              if (!secondConfirm) return
              onDelete(id)
            }}
            style={{ background: "none", border: "none", color: COLORS.textTertiary, cursor: "pointer", padding: "2px", display: "flex", transition: "color 0.15s" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = COLORS.danger)}
            onMouseLeave={(e) => (e.currentTarget.style.color = COLORS.textTertiary)}
            aria-label={`Delete ${title}`}
          >
            <TrashIcon />
          </button>
        </div>
      )}
    </div>
  )
})

/* ═══════════════════════════════════════════════════════════
 *  ThemeToggle — 3-way segmented pill: Dark / System / Light.
 *  Active segment has a sliding highlight pill.
 * ═══════════════════════════════════════════════════════════ */
const THEME_OPTIONS: { key: ThemePreference; label: string; icon: React.ReactNode }[] = [
  {
    key: "dark",
    label: "Dark",
    icon: (
      /* Moon icon */
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    ),
  },
  {
    key: "system",
    label: "System",
    icon: (
      /* Monitor icon */
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </svg>
    ),
  },
  {
    key: "light",
    label: "Light",
    icon: (
      /* Sun icon */
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="5" />
        <line x1="12" y1="1" x2="12" y2="3" />
        <line x1="12" y1="21" x2="12" y2="23" />
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
        <line x1="1" y1="12" x2="3" y2="12" />
        <line x1="21" y1="12" x2="23" y2="12" />
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
      </svg>
    ),
  },
]

function ThemeToggle({ expanded }: { expanded: boolean }) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const { preference, setPreference } = useTheme()
  const activeIdx = THEME_OPTIONS.findIndex((o) => o.key === preference)

  /* Pill dimensions — each segment is equal width inside the track */
  const SEGMENT_W = expanded ? 64 : 28
  const TRACK_H = 32
  const PILL_PAD = 3

  const trackBg = isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.04)"
  const pillBg = isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)"

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        width: "100%",
        padding: expanded ? "0 12px" : "0",
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          position: "relative",
          display: "inline-flex",
          background: trackBg,
          borderRadius: "10px",
          padding: `${PILL_PAD}px`,
          gap: "0px",
          border: `1px solid ${COLORS.border}`,
        }}
        role="radiogroup"
        aria-label="Theme"
      >
        {/* Sliding highlight pill */}
        <div
          style={{
            position: "absolute",
            top: `${PILL_PAD}px`,
            left: `${PILL_PAD + activeIdx * SEGMENT_W}px`,
            width: `${SEGMENT_W}px`,
            height: `${TRACK_H - PILL_PAD * 2}px`,
            borderRadius: "7px",
            background: pillBg,
            transition: `left 0.25s ${EASE_OUT}`,
            pointerEvents: "none",
          }}
        />

        {THEME_OPTIONS.map((opt) => {
          const isActive = preference === opt.key
          return (
            <button
              key={opt.key}
              role="radio"
              aria-checked={isActive}
              aria-label={opt.label}
              onClick={() => setPreference(opt.key)}
              style={{
                position: "relative",
                zIndex: 1,
                width: `${SEGMENT_W}px`,
                height: `${TRACK_H - PILL_PAD * 2}px`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                background: "transparent",
                border: "none",
                borderRadius: "7px",
                color: isActive ? COLORS.textPrimary : COLORS.textTertiary,
                cursor: "pointer",
                transition: "color 0.2s",
                padding: 0,
              }}
            >
              <span style={{ display: "flex", flexShrink: 0 }}>{opt.icon}</span>
              {expanded && (
                <span
                  style={{
                    fontFamily: FONTS.sans,
                    fontSize: "11px",
                    fontWeight: isActive ? 500 : 400,
                    whiteSpace: "nowrap",
                  }}
                >
                  {opt.label}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════
 *  Sidebar — reads all state from ChatContext.
 * ═══════════════════════════════════════════════════════════ */
export const Sidebar = memo(function Sidebar() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const isMobile = useIsMobile(900)
  const logoFilter = useLogoFilter()
  const router = useRouter()
  const { user, signOutUser, openLoginModal } = useAuth()
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const {
    state,
    toggleSidebar,
    setActiveView,
    openSearch,
    deleteConversation,
    renameConversation,
    loadMoreSessions,
  } = useChat()

  const {
    sidebarExpanded: expanded,
    activeView,
    conversations,
    sessionsNextCursor,
    sessionsLoading,
    sessionsError,
  } = state

  const { groupedConversations, pinnedConversations } = useMemo(() => {
    const grouped: Record<RecentBucketKey, Conversation[]> = {
      today: [],
      yesterday: [],
      last7Days: [],
      lastMonth: [],
      older: [],
    }

    const pinned = conversations.filter((conversation) => MOCK_RECENT_IDS.has(conversation.id))
    const regular = conversations
      .filter((conversation) => !MOCK_RECENT_IDS.has(conversation.id))
      .slice()
      .sort((a, b) => parseConversationTime(b) - parseConversationTime(a))

    for (const conversation of regular) {
      const bucket = classifyConversationTime(parseConversationTime(conversation))
      grouped[bucket].push(conversation)
    }

    return { groupedConversations: grouped, pinnedConversations: pinned }
  }, [conversations])
  const showInitialRecentSkeleton = sessionsLoading && conversations.every((c) => MOCK_RECENT_IDS.has(c.id))

  useEffect(() => {
    if (!profileMenuOpen) return
    const onMouseDown = (e: MouseEvent) => {
      if (!profileMenuRef.current) return
      if (!profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", onMouseDown)
    return () => document.removeEventListener("mousedown", onMouseDown)
  }, [profileMenuOpen])

  const displayName = user?.displayName?.trim() || user?.email?.split("@")[0] || "Profile"
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || "")
    .join("") || "U"

  const handleProfileButton = () => {
    if (!user) {
      openLoginModal("Sign in to open your profile menu.")
      return
    }
    setProfileMenuOpen((v) => !v)
  }

  const handleSettings = () => {
    setProfileMenuOpen(false)
    setActiveView("settings")
  }

  const handleReturnHome = () => {
    setProfileMenuOpen(false)
    router.push("/")
  }

  const handleLogout = async () => {
    setProfileMenuOpen(false)
    await signOutUser()
    router.push("/")
  }

  return (
    <>
      {isMobile && expanded && (
        <button
          onClick={toggleSidebar}
          aria-label="Close sidebar"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.35)",
            border: "none",
            zIndex: 15,
            cursor: "pointer",
          }}
        />
      )}
      <aside
        role="navigation"
        aria-label="Sidebar"
        style={{
          width: isMobile
            ? expanded
              ? "82vw"
              : `${SIDEBAR_WIDTH_COLLAPSED}px`
            : expanded
              ? `${SIDEBAR_WIDTH_EXPANDED}px`
              : `${SIDEBAR_WIDTH_COLLAPSED}px`,
          maxWidth: isMobile && expanded ? "320px" : undefined,
          height: "100dvh",
          background: COLORS.sidebarBg,
          borderRight: `1px solid ${COLORS.border}`,
          display: "flex",
          flexDirection: "column",
          transition: `width 0.25s ${EASE_OUT}`,
          overflow: "hidden",
          flexShrink: 0,
          position: isMobile && expanded ? "fixed" : "relative",
          top: isMobile && expanded ? 0 : undefined,
          left: isMobile && expanded ? 0 : undefined,
          zIndex: isMobile && expanded ? 20 : 10,
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: expanded ? "space-between" : "center",
            padding: expanded ? "20px 16px 16px" : "20px 0 8px",
            flexShrink: 0,
            flexDirection: expanded ? "row" : "column",
            gap: expanded ? 0 : "8px",
          }}
        >
          {expanded ? (
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Image src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"} alt="First Principle" width={28} height={28} style={isDark ? logoFilter : {}} draggable={false} priority />
              <span style={{ fontFamily: FONTS.sans, fontSize: "17px", fontWeight: 600, color: COLORS.textPrimary, whiteSpace: "nowrap" }}>
                First Principle
              </span>
            </div>
          ) : (
            <Image src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"} alt="FP" width={24} height={24} style={isDark ? logoFilter : {}} draggable={false} priority />
          )}

          <button
            onClick={toggleSidebar}
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
            style={{ background: "none", border: "none", color: COLORS.textTertiary, cursor: "pointer", padding: "4px", display: "flex", transition: "color 0.2s" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = COLORS.textPrimary)}
            onMouseLeave={(e) => (e.currentTarget.style.color = COLORS.textTertiary)}
          >
            <ChevronDoubleIcon size={16} direction={expanded ? "left" : "right"} />
          </button>
        </div>

        {/* Menu items */}
        <div role="menu" style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "0 8px", flexShrink: 0 }}>
          <MenuItem icon={<PlusCircleIcon />} label="New Block" expanded={expanded} active={activeView === "new"} onClick={() => setActiveView("new")} indicator />
          <MenuItem icon={<BlocksIcon />} label="Blocks" expanded={expanded} active={activeView === "blocks"} onClick={() => setActiveView("blocks")} indicator />
          <MenuItem icon={<SearchIcon />} label="Search" expanded={expanded} onClick={openSearch} />
          <MenuItem icon={<GuideIcon />} label="Golden Guide" expanded={expanded} onClick={() => setActiveView("guide")} />
          <MenuItem icon={<DiscordIcon />} label="Community" expanded={expanded} onClick={() => window.open(DISCORD_URL, "_blank")} />
          <MenuItem icon={<FeedbackIcon />} label="Feedback" expanded={expanded} active={activeView === "feedback"} onClick={() => setActiveView("feedback")} indicator />
        </div>

        {/* Recents */}
        {expanded && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "20px 8px 0", overflow: "hidden" }}>
            <p style={{ fontFamily: FONTS.sans, fontSize: "12px", fontWeight: 400, color: COLORS.textTertiary, padding: "0 8px 10px", margin: 0, borderBottom: `1px solid ${COLORS.border}` }}>
              Recents
            </p>
            <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "1px", paddingTop: "6px" }}>
              {/* Initial loading placeholder skeleton — shown only before any real sessions are fetched */}
              {showInitialRecentSkeleton && (
                <div
                  aria-hidden="true"
                  style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "4px 6px 8px" }}
                >
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div
                      key={`recent-skeleton-${index}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "8px 4px",
                        borderRadius: "6px",
                      }}
                    >
                      <div
                        data-fp-skeleton="true"
                        style={{
                          width: "14px",
                          height: "14px",
                          borderRadius: "4px",
                          background: isDark
                            ? "linear-gradient(90deg, rgba(255,255,255,0.07) 18%, rgba(255,255,255,0.14) 50%, rgba(255,255,255,0.07) 82%)"
                            : "linear-gradient(90deg, rgba(0,0,0,0.06) 18%, rgba(0,0,0,0.12) 50%, rgba(0,0,0,0.06) 82%)",
                          backgroundSize: "220% 100%",
                          animation: "fpSkeletonShimmer 1.2s linear infinite",
                          border: `1px solid ${COLORS.border}`,
                        }}
                      />
                      <div
                        data-fp-skeleton="true"
                        style={{
                          width: `${70 + ((index % 3) * 8)}%`,
                          height: "10px",
                          borderRadius: "999px",
                          background: isDark
                            ? "linear-gradient(90deg, rgba(255,255,255,0.07) 18%, rgba(255,255,255,0.14) 50%, rgba(255,255,255,0.07) 82%)"
                            : "linear-gradient(90deg, rgba(0,0,0,0.06) 18%, rgba(0,0,0,0.12) 50%, rgba(0,0,0,0.06) 82%)",
                          backgroundSize: "220% 100%",
                          animation: "fpSkeletonShimmer 1.2s linear infinite",
                          border: `1px solid ${COLORS.border}`,
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {RECENT_BUCKET_ORDER.map((bucket) => {
                const items = groupedConversations[bucket]
                if (items.length === 0) return null

                return (
                  <div key={bucket} style={{ marginBottom: "8px" }}>
                    <p
                      style={{
                        fontFamily: FONTS.sans,
                        fontSize: "11px",
                        color: COLORS.textTertiary,
                        margin: "0 0 4px 0",
                        padding: "4px 8px",
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                      }}
                    >
                      {RECENT_BUCKET_LABELS[bucket]}
                    </p>
                    {items.map((c) => {
                      /* Demo block session routes: demo-clawdbot → block-session-demo; demo-* (GuidedSessionView) → block-demo-{id}; backend → /session?id={id} */
                      const isDemo = c.id === "demo-clawdbot"
                      const isBlock = c.kind === "block"
                      const blockSessionId = c.backendSessionId || c.id
                      const viewKey = isDemo
                        ? "block-session-demo"
                        : isBlock && c.id.startsWith("demo-")
                          ? `block-demo-${c.id}`
                          : isBlock
                            ? `block-${blockSessionId}`
                            : `chat-${c.id}`
                      return (
                        <RecentItem
                          key={c.id}
                          id={c.id}
                          title={c.title}
                          isActive={activeView === viewKey}
                          onSelect={() => {
                            if (isDemo || (isBlock && c.id.startsWith("demo-")) || !isBlock) {
                              setActiveView(viewKey)
                              return
                            }
                            router.push(`/session?id=${encodeURIComponent(blockSessionId)}`)
                          }}
                          onRename={renameConversation}
                          onDelete={deleteConversation}
                        />
                      )
                    })}
                  </div>
                )
              })}

              {pinnedConversations.map((c) => {
                /* Demo block session routes: demo-clawdbot → block-session-demo; demo-* (GuidedSessionView) → block-demo-{id}; backend → /session?id={id} */
                const isDemo = c.id === "demo-clawdbot"
                const isBlock = c.kind === "block"
                const blockSessionId = c.backendSessionId || c.id
                const viewKey = isDemo
                  ? "block-session-demo"
                  : isBlock && c.id.startsWith("demo-")
                    ? `block-demo-${c.id}`
                    : isBlock
                      ? `block-${blockSessionId}`
                      : `chat-${c.id}`
                return (
                  <RecentItem
                    key={c.id}
                    id={c.id}
                    title={c.title}
                    isActive={activeView === viewKey}
                    onSelect={() => {
                      if (isDemo || (isBlock && c.id.startsWith("demo-")) || !isBlock) {
                        setActiveView(viewKey)
                        return
                      }
                      router.push(`/session?id=${encodeURIComponent(blockSessionId)}`)
                    }}
                    onRename={renameConversation}
                    onDelete={deleteConversation}
                  />
                )
              })}

              {/* Error message */}
              {sessionsError && (
                <div style={{
                  padding: "8px 10px",
                  borderRadius: "6px",
                  background: "rgba(255,107,107,0.08)",
                  border: `1px solid ${COLORS.danger}30`,
                  marginTop: "4px",
                }}>
                  <p style={{
                    fontFamily: FONTS.sans,
                    fontSize: "12px",
                    color: COLORS.danger,
                    margin: 0,
                    lineHeight: 1.4,
                  }}>
                    {sessionsError}
                  </p>
                </div>
              )}

              {/* Load More button — only shown when there are more pages and no active error */}
              {sessionsNextCursor && !sessionsError && (
                <button
                  onClick={() => void loadMoreSessions()}
                  disabled={sessionsLoading}
                  aria-label="Load more sessions"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    marginTop: "4px",
                    background: "transparent",
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: "6px",
                    color: sessionsLoading ? COLORS.textTertiary : COLORS.textSecondary,
                    cursor: sessionsLoading ? "not-allowed" : "pointer",
                    fontFamily: FONTS.sans,
                    fontSize: "12px",
                    opacity: sessionsLoading ? 0.6 : 1,
                    transition: "opacity 0.2s, color 0.2s",
                  }}
                  onMouseEnter={(e) => {
                    if (!sessionsLoading) e.currentTarget.style.color = COLORS.textPrimary
                  }}
                  onMouseLeave={(e) => {
                    if (!sessionsLoading) e.currentTarget.style.color = COLORS.textSecondary
                  }}
                >
                  {sessionsLoading ? "Loading…" : "Load more"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Theme toggle + profile menu */}
        <div
          style={{
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "10px",
            borderTop: `1px solid ${COLORS.border}`,
            marginTop: "auto",
            padding: "14px 0 0",
            width: "100%",
          }}
        >
          {expanded && <ThemeToggle expanded={expanded} />}
        </div>
        <div
          style={{
            flexShrink: 0,
            padding: expanded ? "8px 12px 14px" : "8px 0 14px",
            display: "flex",
            justifyContent: expanded ? "flex-start" : "center",
            position: "relative",
          }}
        >
          <div ref={profileMenuRef} style={{ position: "relative", width: expanded ? "100%" : "auto" }}>
            <button
              onClick={handleProfileButton}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                width: expanded ? "100%" : "42px",
                minHeight: "42px",
                padding: expanded ? "6px 10px" : "0",
                background: profileMenuOpen ? COLORS.hover : "transparent",
                border: "none",
                borderRadius: "8px",
                color: COLORS.iconDefault,
                cursor: "pointer",
                transition: "background 0.2s, color 0.2s",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = COLORS.textPrimary; if (!profileMenuOpen) e.currentTarget.style.background = COLORS.hover }}
              onMouseLeave={(e) => { e.currentTarget.style.color = COLORS.iconDefault; if (!profileMenuOpen) e.currentTarget.style.background = "transparent" }}
              aria-label="Open profile menu"
            >
              <span
                style={{
                  width: "30px",
                  height: "30px",
                  borderRadius: "999px",
                  overflow: "hidden",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
                  color: COLORS.textPrimary,
                  fontFamily: FONTS.sans,
                  fontSize: "12px",
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {user?.photoURL ? (
                  <img src={user.photoURL} alt="Profile" width={30} height={30} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  initials
                )}
              </span>
              {expanded && (
                <span style={{ fontFamily: FONTS.sans, fontSize: "13px", color: COLORS.textPrimary, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {displayName}
                </span>
              )}
            </button>

            {profileMenuOpen && (
              <div
                style={{
                  position: "absolute",
                  right: expanded ? 0 : -8,
                  bottom: expanded ? "46px" : "46px",
                  minWidth: "180px",
                  background: COLORS.modalBg,
                  border: `1px solid ${COLORS.border}`,
                  borderRadius: "10px",
                  boxShadow: "0 10px 30px rgba(0,0,0,0.35)",
                  padding: "6px",
                  zIndex: 40,
                }}
              >
                <button
                  onClick={handleSettings}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    border: "none",
                    background: "transparent",
                    color: COLORS.textSecondary,
                    fontFamily: FONTS.sans,
                    fontSize: "13px",
                    borderRadius: "7px",
                    padding: "8px 10px",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.hover)}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  Settings
                </button>
                <button
                  onClick={handleReturnHome}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    border: "none",
                    background: "transparent",
                    color: COLORS.textSecondary,
                    fontFamily: FONTS.sans,
                    fontSize: "13px",
                    borderRadius: "7px",
                    padding: "8px 10px",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.hover)}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  Return Home
                </button>
                <button
                  onClick={() => { void handleLogout() }}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    border: "none",
                    background: "transparent",
                    color: COLORS.danger,
                    fontFamily: FONTS.sans,
                    fontSize: "13px",
                    borderRadius: "7px",
                    padding: "8px 10px",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,107,107,0.08)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>

        {/* AI Disclaimer */}
        {expanded && (
          <div style={{ padding: "0 16px 12px", textAlign: "center", flexShrink: 0 }}>
            <span
              style={{
                fontFamily: FONTS.sans,
                fontSize: "11px",
                fontWeight: 400,
                color: COLORS.textTertiary,
                opacity: 0.8,
                lineHeight: "16px",
              }}
            >
              AI models can make mistakes. Verify important information.
            </span>
          </div>
        )}
      </aside>
    </>
  )
})
