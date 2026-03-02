"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import AdminShell from "@/components/AdminShell"
import { getRecentChats } from "@/lib/api"
import { usePolling } from "@/lib/usePolling"

function joinTools(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return ""
  return arr.join(", ")
}

export default function ChatsPage() {
  const [filters, setFilters] = useState({ user_id: "", session_id: "", job_id: "", status: "", q: "" })
  const [data, setData] = useState({ items: [] })
  const [error, setError] = useState("")

  const query = useMemo(() => {
    const params = new URLSearchParams({ window: "24h", limit: "100" })
    for (const [k, v] of Object.entries(filters)) {
      if (v) params.set(k, v)
    }
    return params.toString()
  }, [filters])

  usePolling(async () => {
    try {
      const res = await getRecentChats(query)
      setData(res)
      setError("")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load chats")
    }
  }, 30000)

  return (
    <AdminShell title="Recent Chats + LLM Trace">
      {error ? <div className="banner">{error}</div> : null}
      <div className="card">
        <div className="filters">
          <input className="input" placeholder="user_id" value={filters.user_id} onChange={(e) => setFilters((s) => ({ ...s, user_id: e.target.value }))} />
          <input className="input" placeholder="session_id" value={filters.session_id} onChange={(e) => setFilters((s) => ({ ...s, session_id: e.target.value }))} />
          <input className="input" placeholder="job_id" value={filters.job_id} onChange={(e) => setFilters((s) => ({ ...s, job_id: e.target.value }))} />
          <select className="select" value={filters.status} onChange={(e) => setFilters((s) => ({ ...s, status: e.target.value }))}>
            <option value="">All status</option>
            <option value="PENDING">PENDING</option>
            <option value="PROCESSING">PROCESSING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="FAILED">FAILED</option>
          </select>
          <input className="input" placeholder="search q" value={filters.q} onChange={(e) => setFilters((s) => ({ ...s, q: e.target.value }))} />
        </div>
      </div>

      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Created</th>
              <th>Job</th>
              <th>Session</th>
              <th>User</th>
              <th>Status</th>
              <th>Model</th>
              <th>Total Tokens</th>
              <th>LLM Calls</th>
              <th>Tools</th>
              <th>Roles</th>
              <th>Snippet</th>
              <th>Duration (ms)</th>
            </tr>
          </thead>
          <tbody>
            {(data.items || []).length === 0 ? (
              <tr><td colSpan={12} className="muted-cell">No chat traces</td></tr>
            ) : (
              (data.items || []).map((item) => (
                <tr key={item.job_id}>
                  <td>{item.created_at}</td>
                  <td><Link href={`/chats/placeholder?id=${encodeURIComponent(item.job_id)}`}>{item.job_id}</Link></td>
                  <td>{item.session_id}</td>
                  <td>{item.user_id}</td>
                  <td>{item.status}</td>
                  <td>{item.model}</td>
                  <td>{item.generation_usage?.total_tokens ?? 0}</td>
                  <td>{item.generation_llm_calls ?? 0}</td>
                  <td>{joinTools(item.tool_names)}</td>
                  <td>{JSON.stringify(item.message_metadata?.role_counts || {})}</td>
                  <td>{item.message_metadata?.snippets?.[0]?.snippet || ""}</td>
                  <td>{item.duration_ms ?? ""}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  )
}
