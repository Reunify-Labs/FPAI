"use client"

import { useState, useRef, useEffect, useCallback, memo } from "react"
import Image from "next/image"
import Link from "next/link"
import { useChat } from "@/context/ChatContext"
import {
  PlusCircleIcon,
  BlocksIcon,
  SearchIcon,
  GuideIcon,
  DiscordIcon,
  FeedbackIcon,
  HomeIcon,
  ChevronDoubleIcon,
  TrashIcon,
  EditIcon,
} from "./Icons"
import {
  COLORS,
  FONTS,
  SIDEBAR_WIDTH_EXPANDED,
  SIDEBAR_WIDTH_COLLAPSED,
  EASE_OUT,
  DISCORD_URL,
} from "@/lib/constants"

/* ═══════════════════════════════════════════════════════════
 *  MenuItem — memoized sidebar row, prevents re-render of
 *  every item when one item's hover state changes.
 * ═══════════════════════════════════════════════════════════ */
/* Polygon indicator — blinks when active, static on hover, hidden otherwise */
function PolygonIndicator({ active, hovered }: { active: boolean; hovered: boolean }) {
  const show = active || hovered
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
        filter: "brightness(0) invert(1)",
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
        background: isActive ? COLORS.hover : hovered ? "rgba(255,255,255,0.03)" : "transparent",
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
            border: `1px solid rgba(255,255,255,0.15)`,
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
            onClick={(e) => { e.stopPropagation(); onDelete(id) }}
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
 *  Sidebar — reads all state from ChatContext.
 * ═══════════════════════════════════════════════════════════ */
export const Sidebar = memo(function Sidebar() {
  const {
    state,
    toggleSidebar,
    setActiveView,
    openSearch,
    deleteConversation,
    renameConversation,
  } = useChat()

  const { sidebarExpanded: expanded, activeView, conversations } = state

  return (
    <aside
      role="navigation"
      aria-label="Sidebar"
      style={{
        width: expanded ? `${SIDEBAR_WIDTH_EXPANDED}px` : `${SIDEBAR_WIDTH_COLLAPSED}px`,
        height: "100vh",
        background: COLORS.sidebarBg,
        borderRight: `1px solid ${COLORS.border}`,
        display: "flex",
        flexDirection: "column",
        transition: `width 0.25s ${EASE_OUT}`,
        overflow: "hidden",
        flexShrink: 0,
        position: "relative",
        zIndex: 10,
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
            <Image src="/assets/logo.svg" alt="First Principle" width={28} height={28} style={{ filter: "brightness(0) invert(1)", opacity: 0.9 }} draggable={false} priority />
            <span style={{ fontFamily: FONTS.sans, fontSize: "17px", fontWeight: 600, color: COLORS.textPrimary, whiteSpace: "nowrap" }}>
              First Principle
            </span>
          </div>
        ) : (
          <Image src="/assets/logo.svg" alt="FP" width={24} height={24} style={{ filter: "brightness(0) invert(1)", opacity: 0.9 }} draggable={false} priority />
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
            {conversations.map((c) => {
              /* Demo block session routes to block-session-demo; others to chat-{id} */
              const isDemo = c.id === "demo-clawdbot"
              const isBlock = c.kind === "block"
              const blockSessionId = c.backendSessionId || c.id
              const viewKey = isDemo ? "block-session-demo" : isBlock ? `block-${blockSessionId}` : `chat-${c.id}`
              return (
                <RecentItem
                  key={c.id}
                  id={c.id}
                  title={c.title}
                  isActive={activeView === viewKey}
                  onSelect={() => setActiveView(viewKey)}
                  onRename={renameConversation}
                  onDelete={deleteConversation}
                />
              )
            })}
          </div>
        </div>
      )}

      {/* Return Home */}
      <div
        style={{
          flexShrink: 0,
          padding: expanded ? "14px 12px" : "14px 0",
          display: "flex",
          justifyContent: expanded ? "flex-start" : "center",
          borderTop: `1px solid ${COLORS.border}`,
          marginTop: "auto",
        }}
      >
        <Link
          href="/"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            background: "none",
            color: COLORS.iconDefault,
            cursor: "pointer",
            padding: expanded ? "6px 10px" : "6px 0",
            transition: "color 0.2s, background 0.2s",
            textDecoration: "none",
            borderRadius: "8px",
            width: expanded ? "100%" : "auto",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = COLORS.textPrimary; e.currentTarget.style.background = COLORS.hover }}
          onMouseLeave={(e) => { e.currentTarget.style.color = COLORS.iconDefault; e.currentTarget.style.background = "transparent" }}
        >
          <HomeIcon size={20} />
          {expanded && (
            <span style={{ fontFamily: FONTS.mono, fontSize: "12px", fontWeight: 400, letterSpacing: "0.06em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
              Return Home
            </span>
          )}
        </Link>
      </div>
    </aside>
  )
})
