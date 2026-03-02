"use client"

import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import AdminShell from "@/components/AdminShell"
import { getChatDetail } from "@/lib/api"

export default function ChatDetailClient({ routeJobId }) {
  const searchParams = useSearchParams()
  const jobId = useMemo(() => {
    if (routeJobId && routeJobId !== "placeholder") return routeJobId
    return String(searchParams.get("id") || "")
  }, [routeJobId, searchParams])

  const [data, setData] = useState(null)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!jobId) return
    let active = true
    void (async () => {
      try {
        const res = await getChatDetail(jobId)
        if (!active) return
        setData(res.item)
        setError("")
      } catch (e) {
        if (!active) return
        setError(e instanceof Error ? e.message : "Failed to load trace")
      }
    })()
    return () => {
      active = false
    }
  }, [jobId])

  return (
    <AdminShell title={`Chat Trace: ${jobId || "(missing job id)"}`}>
      {error ? <div className="banner">{error}</div> : null}
      {!jobId ? (
        <div className="card">Missing job id. Open this page from Jobs or Chats list.</div>
      ) : !data ? (
        <div className="card">Loading trace...</div>
      ) : (
        <>
          <div className="card">
            <h2>Summary</h2>
            <pre>{JSON.stringify({
              job_id: data.job_id,
              session_id: data.session_id,
              user_id: data.user_id,
              status: data.status,
              model: data.model,
              generation_usage: data.generation_usage,
              generation_llm_calls: data.generation_llm_calls,
              tool_names: data.tool_names,
            }, null, 2)}</pre>
          </div>

          <div className="card">
            <h2>Timeline</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>#</th><th>Role</th><th>Snippet</th></tr></thead>
                <tbody>
                  {(data.timeline || []).length === 0 ? (
                    <tr><td colSpan={3} className="muted-cell">No timeline rows</td></tr>
                  ) : (
                    (data.timeline || []).map((t) => (
                      <tr key={`${t.index}-${t.role}`}><td>{t.index}</td><td>{t.role}</td><td>{t.snippet}</td></tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>Job Event Types</h2>
            <pre>{JSON.stringify(data.job_event_types || {}, null, 2)}</pre>
          </div>

          <div className="card">
            <h2>Log Excerpts</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Timestamp</th><th>Message</th></tr></thead>
                <tbody>
                  {(data.log_excerpts || []).length === 0 ? (
                    <tr><td colSpan={2} className="muted-cell">No excerpts</td></tr>
                  ) : (
                    (data.log_excerpts || []).map((r, idx) => (
                      <tr key={idx}><td>{r.timestamp}</td><td>{r.message}</td></tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </AdminShell>
  )
}
