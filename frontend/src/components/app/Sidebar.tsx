"use client"

import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, memo } from "react"
import {
  SIDEBAR_WIDTH_EXPANDED,
  SIDEBAR_WIDTH_COLLAPSED,
  SIDEBAR_ICON_ONLY_THRESHOLD,
} from "@/lib/constants"
import Image from "next/image"
import { useRouter, usePathname } from "next/navigation"
import { useChat } from "@/context/ChatContext"
import { useThemeColors, useLogoFilter, useIsDark, useExp1 } from "@/context/ThemeContext"
import { useAuth } from "@/context/AuthContext"
import { useIsMobile } from "@/hooks/useIsMobile"
import { useScrollbarOnScroll } from "@/hooks/useScrollbarOnScroll"
import {
  BlocksIcon,
  DocumentsIcon,
  SearchIcon,
  GuideIcon,
  DiscordIcon,
  FeedbackIcon,
  ChevronDoubleIcon,
  TrashIcon,
  EditIcon,
  MoreVerticalIcon,
} from "./Icons"
import { FONTS, EASE_OUT, DISCORD_URL } from "@/lib/constants"
import { readProfileCache } from "@/lib/profileCache"
import type { Conversation } from "@/types/chat"

const SIDEBAR_CACHE_KEY = "fpai:sidebar-sessions:v1"
const SIDEBAR_CACHE_MAX = 100

function readSidebarListFromStorage(): Conversation[] {
  if (typeof window === "undefined") return []
  try {
    const raw = sessionStorage.getItem(SIDEBAR_CACHE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { conversations?: Array<{ id?: string; title?: string; createdAt?: string; updatedAt?: string; kind?: string; backendSessionId?: string }> }
    if (!Array.isArray(parsed.conversations)) return []
    return parsed.conversations.slice(0, SIDEBAR_CACHE_MAX).map((c) => ({
      id: String(c.id ?? ""),
      kind: (c.kind as "chat" | "block") ?? "block",
      backendSessionId: c.backendSessionId,
      title: String(c.title ?? ""),
      createdAt: String(c.createdAt ?? ""),
      updatedAt: String(c.updatedAt ?? ""),
      messages: [],
    }))
  } catch {
    return []
  }
}

type RecentBucketKey = "today" | "yesterday" | "last7Days" | "lastMonth" | "older"

const RECENT_BUCKET_ORDER: RecentBucketKey[] = ["today", "yesterday", "last7Days", "lastMonth", "older"]

const RECENT_BUCKET_LABELS: Record<RecentBucketKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  last7Days: "Last 7 days",
  lastMonth: "Last month",
  older: "Older",
}

const STATIC_VIEW_ROUTES: Record<string, string> = {
  blocks: "/blocks",
  documents: "/documents",
  feedback: "/feedback",
  profile: "/profile",
  settings: "/settings",
  "block-lab": "/block-lab",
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

const SIDEBAR_ICON_SIZE = 20

const MenuItem = memo(function MenuItem({
  icon,
  label,
  expanded,
  active = false,
  onClick,
  indicator = false,
  overrideColor,
  iconSize = SIDEBAR_ICON_SIZE,
}: {
  icon: React.ReactNode
  label: string
  expanded: boolean
  active?: boolean
  onClick?: () => void
  /** Show polygon indicator when active (blink) or hovered (static) */
  indicator?: boolean
  /** When set (e.g. sidebar dark mode), use this for text/icon color */
  overrideColor?: string
  /** Icon slot size (same when expanded or collapsed) */
  iconSize?: number
}) {
  const COLORS = useThemeColors()
  const exp1 = useExp1()
  const [hovered, setHovered] = useState(false)
  const color = overrideColor ?? (active || hovered ? COLORS.textPrimary : COLORS.textMuted)

  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      role="menuitem"
      aria-current={active ? "page" : undefined}
      data-exp1-menuitem={exp1.active ? "" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "14px",
        width: "100%",
        padding: expanded ? "10px 16px" : "10px 0",
        justifyContent: expanded ? "flex-start" : "center",
        background: active ? COLORS.active : hovered ? COLORS.hover : "transparent",
        border: exp1.active ? "1px solid transparent" : "none",
        borderRadius: exp1.active ? "12px" : "10px",
        color,
        cursor: "pointer",
        transition: exp1.active ? `all 0.4s ${exp1.ease}` : "background 0.2s, color 0.2s",
        outline: "none",
        ...(exp1.active ? {
          animation: "exp1SlideIn 0.5s cubic-bezier(0.22,1,0.36,1) both",
        } : {}),
      }}
    >
      <span style={{ flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", width: iconSize, height: iconSize }}>{icon}</span>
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

/* Hover/selected: dark mode = light gradient; light mode = dark gradient for contrast */
const RECENT_ITEM_ACTIVE_BG_DARK = "linear-gradient(to right, rgba(255,255,255,0.14), rgba(255,255,255,0.32))"
const RECENT_ITEM_ACTIVE_BG_LIGHT = "linear-gradient(to right, rgba(0,0,0,0.08), rgba(0,0,0,0.16))"

/* ═══════════════════════════════════════════════════════════
 *  RecentItem — single recent conversation row, memoized.
 *  Pill with gradient on hover/active; three-dots menu for rename/delete.
 * ═══════════════════════════════════════════════════════════ */
const RecentItem = memo(function RecentItem({
  id,
  title,
  isActive,
  onSelect,
  onRename,
  onDelete,
  readOnly = false,
  overrideColor,
}: {
  id: string
  title: string
  isActive: boolean
  onSelect: () => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string, title: string) => void
  readOnly?: boolean
  /** When set (e.g. sidebar dark mode), use for text/icon color */
  overrideColor?: string
}) {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const [hovered, setHovered] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(title)
  const [menuOpen, setMenuOpen] = useState(false)
  const editRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const textColor = overrideColor ?? COLORS.textSecondary
  const iconColor = overrideColor ?? COLORS.textTertiary
  const showGradient = isActive || hovered
  const recentItemActiveBg = isDark ? RECENT_ITEM_ACTIVE_BG_DARK : RECENT_ITEM_ACTIVE_BG_LIGHT

  useEffect(() => {
    if (editing) {
      editRef.current?.focus()
      editRef.current?.select()
    }
  }, [editing])

  useEffect(() => {
    if (!menuOpen) return
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener("mousedown", onMouseDown)
    return () => document.removeEventListener("mousedown", onMouseDown)
  }, [menuOpen])

  const confirmRename = useCallback(() => {
    if (editValue.trim()) onRename(id, editValue.trim())
    setEditing(false)
    setMenuOpen(false)
  }, [id, editValue, onRename])

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") onSelect() }}
      data-exp1-recent={exp1.active ? "" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "6px",
        padding: "9px 10px",
        borderRadius: exp1.active ? "12px" : "10px",
        cursor: "pointer",
        background: exp1.active
          ? (isActive ? "rgba(212,168,83,0.06)" : hovered ? "rgba(255,255,255,0.03)" : "transparent")
          : (showGradient ? recentItemActiveBg : "transparent"),
        transition: exp1.active ? `all 0.4s ${exp1.ease}` : "background 0.15s",
        ...(exp1.active && isActive ? {
          borderLeft: "2px solid rgba(212,168,83,0.4)",
        } : {}),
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
            if (e.key === "Escape") { setEditing(false); setMenuOpen(false) }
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
            letterSpacing: "0.02em",
            color: textColor,
            flex: 1,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {title}
        </span>
      )}

      {!editing && !readOnly && (hovered || isActive || menuOpen) && (
        <div ref={menuRef} style={{ position: "relative", flexShrink: 0 }}>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setMenuOpen((o) => !o) }}
            style={{ background: "none", border: "none", color: iconColor, cursor: "pointer", padding: "2px", display: "flex", transition: "color 0.15s" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = overrideColor ?? COLORS.textPrimary)}
            onMouseLeave={(e) => (e.currentTarget.style.color = iconColor)}
            aria-label="Options"
          >
            <MoreVerticalIcon size={14} />
          </button>
          {menuOpen && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                right: 0,
                marginTop: "4px",
                background: COLORS.modalBg,
                border: `1px solid ${COLORS.borderLight}`,
                borderRadius: "8px",
                padding: "4px",
                minWidth: "140px",
                boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
                zIndex: 50,
              }}
            >
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setMenuOpen(false); setEditing(true); setEditValue(title) }}
                style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%", textAlign: "left", border: "none", background: "transparent", color: COLORS.textSecondary, fontFamily: FONTS.sans, fontSize: "13px", padding: "8px 10px", borderRadius: "6px", cursor: "pointer" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.hover)}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                <EditIcon size={14} />
                Rename
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setMenuOpen(false); onDelete(id, title) }}
                style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%", textAlign: "left", border: "none", background: "transparent", color: COLORS.danger, fontFamily: FONTS.sans, fontSize: "13px", padding: "8px 10px", borderRadius: "6px", cursor: "pointer" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,107,107,0.08)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                <TrashIcon size={14} />
                Delete
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
})

/* ═══════════════════════════════════════════════════════════
 *  Sidebar — reads all state from ChatContext.
 * ═══════════════════════════════════════════════════════════ */
export const Sidebar = memo(function Sidebar() {
  const COLORS = useThemeColors()
  const isDark = useIsDark()
  const exp1 = useExp1()
  const isMobile = useIsMobile(900)
  const logoFilter = useLogoFilter()
  const router = useRouter()
  const pathname = usePathname()
  const isOnSession = pathname?.startsWith("/session") ?? false
  const { user, loading: authLoading, signOutUser, openLoginModal } = useAuth()
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const {
    state,
    toggleSidebar,
    setSidebarWidth,
    setActiveView,
    openSearch,
    openDeleteConfirm,
    renameConversation,
    loadMoreSessions,
  } = useChat()

  const {
    sidebarExpanded,
    sidebarWidth,
    activeView,
    conversations,
    sessionsNextCursor,
    sessionsLoading,
    sessionsLoadingMore,
    sessionsError,
  } = state

  const effectiveWidth =
    sidebarWidth ?? (sidebarExpanded ? SIDEBAR_WIDTH_EXPANDED : SIDEBAR_WIDTH_COLLAPSED)
  const expanded = effectiveWidth >= SIDEBAR_ICON_ONLY_THRESHOLD

  const [resizing, setResizing] = useState(false)
  const resizeStartX = useRef(0)
  const resizeStartWidth = useRef(0)
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null)
  const loadingMoreRef = useRef(false)
  const recentsScrollRef = useRef<HTMLDivElement>(null)
  useScrollbarOnScroll(recentsScrollRef)
  const SIDEBAR_RECENTS_SCROLL_KEY = "fpai:sidebar-recents-scroll"

  const handleResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      setResizing(true)
      resizeStartX.current = e.clientX
      resizeStartWidth.current = effectiveWidth
    },
    [effectiveWidth],
  )

  useEffect(() => {
    if (!resizing) return
    const onMove = (e: MouseEvent) => {
      const delta = e.clientX - resizeStartX.current
      const next = Math.max(
        SIDEBAR_WIDTH_COLLAPSED,
        Math.min(SIDEBAR_WIDTH_EXPANDED, resizeStartWidth.current + delta),
      )
      setSidebarWidth(next)
    }
    const onUp = () => setResizing(false)
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
    return () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
  }, [resizing, setSidebarWidth])

  const stableConversations = useMemo(
    () => (conversations.length > 0 ? conversations : readSidebarListFromStorage()),
    [conversations],
  )

  const { groupedConversations, pinnedConversations } = useMemo(() => {
    const grouped: Record<RecentBucketKey, Conversation[]> = {
      today: [],
      yesterday: [],
      last7Days: [],
      lastMonth: [],
      older: [],
    }

    const regular = stableConversations
      .slice()
      .sort((a, b) => parseConversationTime(b) - parseConversationTime(a))

    for (const conversation of regular) {
      const bucket = classifyConversationTime(parseConversationTime(conversation))
      grouped[bucket].push(conversation)
    }

    return { groupedConversations: grouped, pinnedConversations: [] as Conversation[] }
  }, [stableConversations])
  const normPath = pathname?.replace(/\/+$/, "") || ""
  const isOnSessionPage = (pathname ?? "").startsWith("/session")
  const isOnStaticRoute =
    normPath === "/blocks" ||
    normPath === "/documents" ||
    normPath === "/feedback" ||
    normPath === "/settings" ||
    normPath === "/profile"
  /* Bottom-only skeleton when fetching next page (ChatGPT-style); never cover already-loaded list. */
  const loadingMore = sessionsLoadingMore

  /* Infinite scroll: when user scrolls near bottom, load more sessions (like ChatGPT) */
  useEffect(() => {
    if (!expanded || !sessionsNextCursor || sessionsLoading || sessionsLoadingMore) return
    const sentinel = loadMoreSentinelRef.current
    if (!sentinel) return

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry?.isIntersecting || loadingMoreRef.current) return
        loadingMoreRef.current = true
        loadMoreSessions().finally(() => {
          loadingMoreRef.current = false
        })
      },
      { root: sentinel.closest("[data-recents-scroll]") ?? null, rootMargin: "200px", threshold: 0 },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [expanded, sessionsNextCursor, sessionsLoading, sessionsLoadingMore, loadMoreSessions])

  /* Restore recents list scroll position before paint to avoid glitch (no flash of top of list) */
  useLayoutEffect(() => {
    const el = recentsScrollRef.current
    if (!el || typeof window === "undefined") return
    try {
      const saved = sessionStorage.getItem(SIDEBAR_RECENTS_SCROLL_KEY)
      if (saved !== null) {
        const top = parseInt(saved, 10)
        if (Number.isFinite(top)) {
          el.scrollTop = top
        }
      }
    } catch {
      // ignore
    }
  }, [conversations.length, expanded, pathname])

  /* Persist recents scroll position on scroll (throttled) */
  useEffect(() => {
    const el = recentsScrollRef.current
    if (!el) return
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        try {
          sessionStorage.setItem(SIDEBAR_RECENTS_SCROLL_KEY, String(el.scrollTop))
        } catch {
          // ignore
        }
      })
    }
    el.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      el.removeEventListener("scroll", onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [expanded])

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

  const cached = useMemo(() => readProfileCache(), [])
  const displayName =
    user?.displayName?.trim() ||
    user?.email?.split("@")[0] ||
    cached?.displayName ||
    (cached?.email ? cached.email.split("@")[0] : null) ||
    "Profile"
  const photoURL = user?.photoURL ?? cached?.photoURL ?? ""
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
    router.push("/settings", { scroll: false })
  }

  const saveRecentsScroll = useCallback(() => {
    try {
      const el = recentsScrollRef.current
      if (el && typeof window !== "undefined") sessionStorage.setItem(SIDEBAR_RECENTS_SCROLL_KEY, String(el.scrollTop))
    } catch { /* ignore */ }
  }, [])

  const handleNavigateToView = useCallback((view: string) => {
    const onSessionRoute = pathname?.startsWith("/session")

    if (view === "new") {
      setActiveView("new")
      saveRecentsScroll()
      // Let SessionPageClient perform the cross-route push to avoid duplicate navigation.
      if (onSessionRoute) return
      if (!pathname?.startsWith("/app")) router.push("/app", { scroll: false })
      return
    }
    const route = STATIC_VIEW_ROUTES[view]
    if (route) {
      setActiveView(view)
      saveRecentsScroll()
      const handledBySessionRoute = Boolean(
        onSessionRoute && (
          view === "blocks"
          || view === "documents"
          || view === "feedback"
          || view === "settings"
          || view === "profile"
          || view === "block-lab"
        ),
      )
      // Avoid route churn: SessionPageClient listens to activeView and will navigate once.
      if (handledBySessionRoute) return
      router.push(route, { scroll: false })
    } else {
      setActiveView(view)
    }
  }, [router, setActiveView, pathname, saveRecentsScroll])

  const handleReturnHome = () => {
    setProfileMenuOpen(false)
    router.push("/", { scroll: false })
  }

  const handleLogout = async () => {
    setProfileMenuOpen(false)
    await signOutUser()
    router.push("/", { scroll: false })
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
            : `${effectiveWidth}px`,
          maxWidth: isMobile && expanded ? "320px" : undefined,
          height: "100dvh",
          background: exp1.active ? exp1.sidebarGlass : COLORS.sidebarBg,
          borderRight: "none",
          boxShadow: exp1.active
            ? "1px 0 0 0 rgba(255,255,255,0.06)"
            : "0.5px 0 0 0 rgba(255,255,255,0.3)",
          display: "flex",
          flexDirection: "column",
          transition: resizing ? "none" : exp1.active
            ? `width 0.5s ${exp1.ease}`
            : `width 0.25s ${EASE_OUT}`,
          overflow: "hidden",
          flexShrink: 0,
          contain: "layout style",
          position: isMobile && expanded ? "fixed" : "relative",
          top: isMobile && expanded ? 0 : undefined,
          left: isMobile && expanded ? 0 : undefined,
          zIndex: isMobile && expanded ? 20 : 10,
          ...(exp1.active ? {
            backdropFilter: exp1.glass,
            WebkitBackdropFilter: exp1.glass,
          } : {}),
        }}
      >
        {/* Header — with drop shadow separation below (50% opacity); spacing before menu */}
        <div
          style={{
            flexShrink: 0,
            boxShadow: exp1.active
              ? "0 1px 0 0 rgba(255,255,255,0.04)"
              : "0 2px 2px 0 rgba(255,255,255,0.25)",
            marginBottom: "14px",
          }}
        >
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
            <button
              onClick={() => handleNavigateToView("new")}
              style={{ display: "flex", alignItems: "center", gap: "10px", background: "none", border: "none", cursor: "pointer", padding: 0 }}
              aria-label="Go to New Block"
            >
              <Image src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"} alt="First Principle" width={28} height={28} style={isDark ? logoFilter : {}} draggable={false} priority />
              <span style={{ fontFamily: FONTS.sans, fontSize: "17px", fontWeight: 600, color: isDark ? "#FFFFFF" : COLORS.textPrimary, whiteSpace: "nowrap" }}>
                First Principle
              </span>
            </button>
          ) : (
            <button
              onClick={() => handleNavigateToView("new")}
              style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex" }}
              aria-label="Go to New Block"
            >
              <Image src={isDark ? "/assets/logo.svg" : "/assets/logo_black.svg"} alt="FP" width={28} height={28} style={isDark ? logoFilter : {}} draggable={false} priority />
            </button>
          )}

          <button
            onClick={toggleSidebar}
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
            style={{ background: "none", border: "none", color: isDark ? "#FFFFFF" : "#1a1a1a", cursor: "pointer", padding: "4px", display: "flex", transition: "color 0.2s" }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "#FFFFFF")}
            onMouseLeave={(e) => (e.currentTarget.style.color = isDark ? "#FFFFFF" : "#1a1a1a")}
          >
            <ChevronDoubleIcon size={16} direction={expanded ? "left" : "right"} />
          </button>
          </div>
        </div>

        {/* Menu items */}
        <div role="menu" style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "0 8px", flexShrink: 0 }}>
          <MenuItem icon={<span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: SIDEBAR_ICON_SIZE, height: SIDEBAR_ICON_SIZE, flexShrink: 0, overflow: "visible" }}><Image src="/assets/New%20Block%20Icon.svg" alt="" width={22} height={22} style={{ display: "block", width: 22, height: 22, objectFit: "contain", ...(isDark ? {} : { filter: "invert(1)" }) }} /></span>} label="New Block" expanded={expanded} active={activeView === "new" && !isOnStaticRoute && !isOnSessionPage} onClick={() => handleNavigateToView("new")} indicator overrideColor={isDark ? "#FFFFFF" : "#1a1a1a"} />
          <MenuItem icon={<BlocksIcon />} label="Blocks" expanded={expanded} active={normPath === "/blocks" || activeView === "blocks"} onClick={() => handleNavigateToView("blocks")} indicator overrideColor={isDark ? "#FFFFFF" : "#1a1a1a"} />
          <MenuItem icon={<DocumentsIcon />} label="My documents" expanded={expanded} active={normPath === "/documents" || activeView === "documents"} onClick={() => handleNavigateToView("documents")} indicator overrideColor={isDark ? "#FFFFFF" : "#1a1a1a"} />
          <MenuItem icon={<SearchIcon />} label="Search" expanded={expanded} onClick={openSearch} overrideColor={isDark ? "#FFFFFF" : "#1a1a1a"} />
          <MenuItem icon={<GuideIcon />} label="Golden Guide" expanded={expanded} onClick={() => handleNavigateToView("guide")} overrideColor={isDark ? "#FFFFFF" : "#1a1a1a"} />
          <MenuItem icon={<DiscordIcon />} label="Community" expanded={expanded} onClick={() => window.open(DISCORD_URL, "_blank")} overrideColor={isDark ? "#FFFFFF" : "#1a1a1a"} />
          <MenuItem icon={<FeedbackIcon />} label="Feedback" expanded={expanded} active={normPath === "/feedback" || activeView === "feedback"} onClick={() => handleNavigateToView("feedback")} indicator overrideColor={isDark ? "#FFFFFF" : "#1a1a1a"} />
        </div>

        {/* Recents — explicit background so no blackout when navigating (e.g. to Profile) */}
        {expanded && (
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: "20px 8px 0", overflow: "hidden", background: COLORS.sidebarBg }}>
            <p style={{ fontFamily: FONTS.sans, fontSize: "12px", fontWeight: 400, color: isDark ? "#FFFFFF" : "#1a1a1a", padding: "0 8px 10px", margin: 0, borderBottom: `1px solid ${COLORS.border}` }}>
              Recents
            </p>
            {/* Recents list: adjust spacing via gap (between items) and each bucket's gap below */}
            <div ref={recentsScrollRef} data-recents-scroll data-fp-scrollbar style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: "5px", paddingTop: "6px", paddingBottom: "12px", background: COLORS.sidebarBg }}>
              {RECENT_BUCKET_ORDER.map((bucket) => {
                const items = groupedConversations[bucket]
                if (items.length === 0) return null

                return (
                  <div key={bucket} style={{ marginBottom: "8px", display: "flex", flexDirection: "column", gap: "5px" }}>
                    <p
                      style={{
                        fontFamily: FONTS.sans,
                        fontSize: "11px",
                        color: isDark ? COLORS.textTertiary : "#1a1a1a",
                        margin: "0 0 4px 0",
                        padding: "4px 8px",
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                      }}
                    >
                      {RECENT_BUCKET_LABELS[bucket]}
                    </p>
                    {items.map((c) => {
                      const isBlock = c.kind === "block"
                      const blockSessionId = c.backendSessionId || c.id
                      const viewKey =
                        isBlock && c.id.startsWith("demo-")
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
                            if ((isBlock && c.id.startsWith("demo-")) || !isBlock) {
                              setActiveView(viewKey)
                              return
                            }
                            setActiveView(viewKey)
                            if (!pathname?.startsWith("/session")) {
                              router.push(`/session?id=${encodeURIComponent(blockSessionId)}`, { scroll: false })
                            }
                          }}
                          onRename={renameConversation}
                          onDelete={openDeleteConfirm}
                          overrideColor={isDark ? "#FFFFFF" : "#1a1a1a"}
                        />
                      )
                    })}
                  </div>
                )
              })}

              {pinnedConversations.map((c) => {
                const isBlock = c.kind === "block"
                const blockSessionId = c.backendSessionId || c.id
                const viewKey =
                  isBlock && c.id.startsWith("demo-")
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
                      if ((isBlock && c.id.startsWith("demo-")) || !isBlock) {
                        setActiveView(viewKey)
                        return
                      }
                      setActiveView(viewKey)
                      if (!pathname?.startsWith("/session")) {
                        router.push(`/session?id=${encodeURIComponent(blockSessionId)}`, { scroll: false })
                      }
                    }}
                    onRename={renameConversation}
                    onDelete={openDeleteConfirm}
                    overrideColor={isDark ? "#FFFFFF" : undefined}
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

              {/* Infinite scroll: sentinel at bottom triggers load more; show small skeleton when loading more (like ChatGPT) */}
              {sessionsNextCursor && !sessionsError && (
                <>
                  {loadingMore && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "4px 0 8px" }}>
                      {[1, 2, 3].map((i) => (
                        <div
                          key={`load-more-skeleton-${i}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "8px 10px",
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
                              width: `${60 + (i * 10)}%`,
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
                  <div ref={loadMoreSentinelRef} style={{ height: 1, width: "100%", visibility: "hidden" }} aria-hidden="true" />
                </>
              )}
            </div>
          </div>
        )}

        {/* Profile menu */}
        <div
          style={{
            flexShrink: 0,
            marginTop: "auto",
            borderTop: `1px solid ${COLORS.border}`,
            padding: expanded ? "14px 12px 14px" : "14px 0 14px",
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
                color: isDark ? "#FFFFFF" : "#1a1a1a",
                cursor: "pointer",
                transition: "background 0.2s, color 0.2s",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = "#FFFFFF"; if (!profileMenuOpen) e.currentTarget.style.background = COLORS.hover }}
              onMouseLeave={(e) => { e.currentTarget.style.color = isDark ? "#FFFFFF" : "#1a1a1a"; if (!profileMenuOpen) e.currentTarget.style.background = "transparent" }}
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
                {photoURL ? (
                  <img src={photoURL} alt="Profile" width={30} height={30} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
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
                  onClick={() => {
                    setProfileMenuOpen(false)
                    router.push("/profile", { scroll: false })
                  }}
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
                  Profile page
                </button>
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

        {/* Resize handle — hover on right edge to drag (desktop only); no visible line on hover */}
        {!isMobile && (
          <div
            role="separator"
            aria-label="Resize sidebar"
            onMouseDown={handleResizeStart}
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              width: "6px",
              height: "100%",
              cursor: "col-resize",
              zIndex: 5,
            }}
          />
        )}
      </aside>
    </>
  )
})
