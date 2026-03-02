"use client"

import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { fetchSharedSession, type SharedSessionFullBlock, type SharedSessionFullPayload, type SharedSessionPreviewPayload } from "@/lib/api"
import { useAuth } from "@/context/AuthContext"

function BlockTree({ block, depth = 0 }: { block: SharedSessionFullBlock; depth?: number }) {
  return (
    <div style={{ marginLeft: depth > 0 ? 14 : 0, borderLeft: depth > 0 ? "1px solid rgba(255,255,255,0.12)" : "none", paddingLeft: depth > 0 ? 10 : 0 }}>
      <div style={{ marginBottom: "6px", fontSize: "14px", color: "rgba(255,255,255,0.88)", whiteSpace: "pre-wrap" }}>
        {block.content || "(empty block)"}
      </div>
      {(block.subblocks || []).map((child, idx) => (
        <BlockTree key={child.id || `${depth}-${idx}`} block={child} depth={depth + 1} />
      ))}
    </div>
  )
}

export default function SharedPageClient() {
  const searchParams = useSearchParams()
  const token = useMemo(() => {
    const raw = searchParams.get("token")
    return raw || ""
  }, [searchParams])

  const { user, loading: authLoading, openLoginModal } = useAuth()
  const missingToken = !token
  const requestKey = `${token}::${user?.uid || ""}`
  const [resolvedKey, setResolvedKey] = useState("")
  const [error, setError] = useState<string | null>(null)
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
        setResolvedKey(requestKey)
      })
      .catch((e) => {
        if (cancelled) return
        const message = e instanceof Error ? e.message : "Failed to load shared session"
        setError(message)
        setResolvedKey(requestKey)
      })

    return () => {
      cancelled = true
    }
  }, [token, requestKey])

  const title = fullPayload?.session?.title || previewPayload?.title || "Shared Session"
  const shouldShowLoading = !missingToken && resolvedKey !== requestKey
  const effectiveError = missingToken ? "Invalid share token" : resolvedKey === requestKey ? error : null

  return (
    <section style={{ width: "min(960px, calc(100vw - 24px))", margin: "24px auto", padding: "18px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.14)", background: "rgba(255,255,255,0.02)" }}>
      <h1 style={{ fontSize: "24px", fontWeight: 650, marginBottom: "6px" }}>{title}</h1>
      <p style={{ marginBottom: "16px", color: "rgba(255,255,255,0.62)", fontSize: "13px" }}>
        {accessLevel === "full" ? "Authenticated full view" : "Public preview"}
      </p>

      {shouldShowLoading ? <p>Loading shared session...</p> : null}

      {!shouldShowLoading && effectiveError ? (
        <div style={{ border: "1px solid rgba(255,120,120,0.5)", borderRadius: "10px", padding: "12px", background: "rgba(120,20,20,0.2)" }}>
          <p style={{ marginBottom: "10px" }}>{effectiveError}</p>
          {(effectiveError.includes("404") || /not found/i.test(effectiveError)) ? <p>This share link is invalid or no longer exists.</p> : null}
          {(effectiveError.includes("410") || /revoked/i.test(effectiveError)) ? <p>This share link has been revoked by its owner.</p> : null}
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
        <div>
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

      {!shouldShowLoading && !effectiveError && accessLevel === "full" && fullPayload ? (
        <div style={{ display: "grid", gap: "14px" }}>
          {(fullPayload.session.messages || []).length > 0 ? (
            <div style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: "10px", padding: "12px" }}>
              <h2 style={{ marginBottom: "8px", fontSize: "16px", fontWeight: 600 }}>Conversation</h2>
              <div style={{ display: "grid", gap: "8px" }}>
                {(fullPayload.session.messages || []).map((msg, idx) => (
                  <div key={`${msg.role}-${idx}`} style={{ border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "8px 10px", background: "rgba(255,255,255,0.02)" }}>
                    <div style={{ fontSize: "12px", textTransform: "uppercase", opacity: 0.65, marginBottom: "4px" }}>{msg.role}</div>
                    <div style={{ whiteSpace: "pre-wrap", fontSize: "14px" }}>{msg.content}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: "10px", padding: "12px" }}>
            <h2 style={{ marginBottom: "8px", fontSize: "16px", fontWeight: 600 }}>Blocks</h2>
            <div style={{ display: "grid", gap: "10px" }}>
              {(fullPayload.session.blocks || []).map((block) => (
                <BlockTree key={block.id} block={block} />
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
