"use client"

import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import {
  fetchSharedSession,
  type BackendBlockNode,
  type BackendSession,
  type SharedSessionFullBlock,
  type SharedSessionFullPayload,
  type SharedSessionPreviewPayload,
} from "@/lib/api"
import { useAuth } from "@/context/AuthContext"
import { ChatProvider } from "@/context/ChatContext"
import { SessionView } from "@/components/blocks/SessionView"
import { toUiSession } from "@/lib/blockSession"
import type { Block, Session } from "@/types/block"
import { logHiddenError, toUserFacingError } from "@/lib/userFacingErrors"

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function toText(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function normalizeSharedBlock(node: SharedSessionFullBlock, index: number): BackendBlockNode {
  const record = toRecord(node)
  const id = toText(record.id).trim() || `shared-block-${index + 1}`
  const content = toText(record.content)
  const blockType = toText(record.block_type).trim()
  const createdAt = toText(record.created_at).trim()
  const metadata = toRecord(record.metadata)

  const rawSubblocks = Array.isArray(record.subblocks) ? (record.subblocks as SharedSessionFullBlock[]) : []
  const subblocks = rawSubblocks.map((child, childIndex) => normalizeSharedBlock(child, childIndex))

  return {
    id,
    content,
    ...(blockType ? { block_type: blockType } : {}),
    ...(createdAt ? { created_at: createdAt } : {}),
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    subblocks,
  }
}

function toBackendSession(payload: SharedSessionFullPayload): BackendSession {
  const sessionRecord = toRecord(payload?.session)
  const id = toText(sessionRecord.id).trim() || `shared-${Date.now().toString(36)}`
  const title = toText(sessionRecord.title).trim()
  const createdAt = toText(sessionRecord.created_at).trim()
  const updatedAt = toText(sessionRecord.updated_at).trim()

  const rawMessages = Array.isArray(sessionRecord.messages) ? (sessionRecord.messages as Array<Record<string, unknown>>) : []
  const messages = rawMessages
    .map((msg) => ({
      role: toText(msg.role).trim() || "assistant",
      content: toText(msg.content),
    }))
    .filter((msg) => msg.content.trim().length > 0)

  const rawBlocks = Array.isArray(sessionRecord.blocks) ? (sessionRecord.blocks as SharedSessionFullBlock[]) : []
  const blocks = rawBlocks.map((block, index) => normalizeSharedBlock(block, index))

  return {
    id,
    ...(title ? { title } : {}),
    ...(createdAt ? { created_at: createdAt } : {}),
    ...(updatedAt ? { updated_at: updatedAt } : {}),
    messages,
    blocks,
  }
}

function ensureRenderableSession(session: Session, fallbackTitle: string): Session {
  if (session.blocks.length > 0) return session

  const placeholder: Block = {
    id: "shared-main",
    title: fallbackTitle || "Shared Session",
    depth: 0,
    parentId: null,
    threadId: "thread-root",
    status: "confirmed",
    content: "No block content available in this shared snapshot.",
    messages: [],
  }

  return {
    ...session,
    question: fallbackTitle || session.question || "Shared Session",
    blocks: [placeholder],
    activeBlockId: placeholder.id,
  }
}

export default function SharedPageClient() {
  const searchParams = useSearchParams()
  const token = useMemo(() => {
    const queryToken = (searchParams.get("token") || "").trim()
    if (queryToken) return queryToken

    if (typeof window !== "undefined") {
      const match = window.location.pathname.match(/^\/shared\/([^/]+)$/)
      if (match?.[1]) {
        try {
          return decodeURIComponent(match[1]).trim()
        } catch {
          return match[1].trim()
        }
      }
    }
    return ""
  }, [searchParams])

  const { user, loading: authLoading, openLoginModal } = useAuth()
  const missingToken = !token
  const requestKey = `${token}::${user?.uid || ""}`
  const [resolvedKey, setResolvedKey] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [errorTemplateId, setErrorTemplateId] = useState<string | null>(null)
  const [accessLevel, setAccessLevel] = useState<"preview" | "full" | null>(null)
  const [previewPayload, setPreviewPayload] = useState<SharedSessionPreviewPayload | null>(null)
  const [fullPayload, setFullPayload] = useState<SharedSessionFullPayload | null>(null)

  useEffect(() => {
    if (!token) return

    let cancelled = false

    void fetchSharedSession(token)
      .then((result) => {
        if (cancelled) return
        setAccessLevel(result.accessLevel)
        if (result.accessLevel === "full") {
          setFullPayload(result.payload as SharedSessionFullPayload)
          setPreviewPayload(null)
        } else {
          setPreviewPayload(result.payload as SharedSessionPreviewPayload)
          setFullPayload(null)
        }
        setError(null)
        setErrorTemplateId(null)
        setResolvedKey(requestKey)
      })
      .catch((e) => {
        if (cancelled) return
        const mapped = toUserFacingError(e, {
          context: "shared_session",
          fallback: "Could not load this shared session. Please try again.",
        })
        logHiddenError("shared_session.load", e, {
          template_id: mapped.templateId,
          raw_message: mapped.rawMessage,
          token_prefix: token.slice(0, 8),
        })
        setError(mapped.message)
        setErrorTemplateId(mapped.templateId)
        setResolvedKey(requestKey)
      })

    return () => {
      cancelled = true
    }
  }, [token, requestKey])

  const renderedSession = useMemo(() => {
    if (!fullPayload) return null
    const backendSession = toBackendSession(fullPayload)
    const uiSession = toUiSession(backendSession, {
      questionFallback: toText(fullPayload?.session?.title) || "Shared Session",
    })
    return ensureRenderableSession(uiSession, toText(fullPayload?.session?.title) || "Shared Session")
  }, [fullPayload])

  const title = fullPayload?.session?.title || previewPayload?.title || "Shared Session"
  const shouldShowLoading = !missingToken && resolvedKey !== requestKey
  const effectiveError = missingToken ? "Invalid share token." : resolvedKey === requestKey ? error : null
  const isInvalidShareError = missingToken || errorTemplateId === "shared_link_invalid"
  const isRevokedShareError = errorTemplateId === "shared_link_revoked"

  return (
    <section style={{ width: "min(1200px, calc(100vw - 24px))", margin: "24px auto" }}>
      <h1 style={{ fontSize: "24px", fontWeight: 650, marginBottom: "6px" }}>{title}</h1>
      <p style={{ marginBottom: "16px", color: "rgba(255,255,255,0.62)", fontSize: "13px" }}>
        {accessLevel === "full" ? "Authenticated full view" : "Public preview"}
      </p>

      {shouldShowLoading ? <p>Loading shared session...</p> : null}

      {!shouldShowLoading && effectiveError ? (
        <div style={{ border: "1px solid rgba(255,120,120,0.5)", borderRadius: "10px", padding: "12px", background: "rgba(120,20,20,0.2)" }}>
          <p style={{ marginBottom: "10px" }}>{effectiveError}</p>
          {isInvalidShareError ? <p>This share link is invalid or no longer exists.</p> : null}
          {isRevokedShareError ? <p>This share link has been revoked by its owner.</p> : null}
          <button
            onClick={() => {
              window.location.reload()
            }}
            style={{ marginTop: "8px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.2)", padding: "8px 12px", background: "rgba(255,255,255,0.08)", cursor: "pointer" }}
          >
            Retry
          </button>
        </div>
      ) : null}

      {!shouldShowLoading && !effectiveError && accessLevel === "preview" && previewPayload ? (
        <div style={{ border: "1px solid rgba(255,255,255,0.14)", borderRadius: "12px", padding: "18px", background: "rgba(255,255,255,0.02)" }}>
          <p style={{ marginBottom: "12px", color: "rgba(255,255,255,0.75)" }}>
            Sign in to view full content. This preview only shows top-level summary snippets.
          </p>

          <div style={{ display: "grid", gap: "10px" }}>
            {(previewPayload.top_blocks || []).map((block) => (
              <div key={block.block_id} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: "10px", padding: "10px 12px", background: "rgba(255,255,255,0.02)" }}>
                <div style={{ fontWeight: 600, marginBottom: "4px" }}>{block.title || "Block"}</div>
                <div style={{ color: "rgba(255,255,255,0.74)", fontSize: "14px" }}>{block.snippet || "No snippet available."}</div>
              </div>
            ))}
          </div>

          {!authLoading && !user ? (
            <button
              onClick={() => openLoginModal("Sign in to view full shared content.", window.location.href)}
              style={{ marginTop: "14px", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.24)", padding: "10px 14px", background: "rgba(255,255,255,0.1)", cursor: "pointer" }}
            >
              Sign In To View Full Content
            </button>
          ) : null}
        </div>
      ) : null}

      {!shouldShowLoading && !effectiveError && accessLevel === "full" && renderedSession ? (
        <div
          style={{
            border: "1px solid rgba(255,255,255,0.14)",
            borderRadius: "12px",
            overflow: "hidden",
            minHeight: "620px",
            height: "min(860px, calc(100vh - 180px))",
            background: "#000",
          }}
        >
          <ChatProvider>
            <SessionView initialSession={renderedSession} readOnly />
          </ChatProvider>
        </div>
      ) : null}
    </section>
  )
}
