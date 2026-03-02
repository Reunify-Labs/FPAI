"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import AdminShell from "@/components/AdminShell"
import TableCard from "@/components/TableCard"
import { getJobs } from "@/lib/api"
import { usePolling } from "@/lib/usePolling"

export default function JobsPage() {
  const [status, setStatus] = useState("")
  const [data, setData] = useState({ items: [] })
  const [error, setError] = useState("")

  const query = useMemo(() => {
    const params = new URLSearchParams({ window: "24h", limit: "100" })
    if (status) params.set("status", status)
    return params.toString()
  }, [status])

  usePolling(async () => {
    try {
      const res = await getJobs(query)
      setData(res)
      setError("")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load jobs")
    }
  }, 20000)

  const rows = (data.items || []).map((item) => ({
    Job: item.job_id,
    Session: item.session_id,
    User: item.owner_user_id,
    Status: item.status,
    Model: item.model,
    DurationMs: item.duration_ms,
    CreatedAt: item.created_at,
  }))

  return (
    <AdminShell title="Jobs">
      {error ? <div className="banner">{error}</div> : null}
      <div className="card">
        <label>Status filter</label>
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>
          <option value="PENDING">PENDING</option>
          <option value="PROCESSING">PROCESSING</option>
          <option value="COMPLETED">COMPLETED</option>
          <option value="FAILED">FAILED</option>
        </select>
      </div>
      <TableCard title="Recent Jobs" columns={["Job", "Session", "User", "Status", "Model", "DurationMs", "CreatedAt"]} rows={rows} />
      <div className="card">
        <h2>Open Chat Trace</h2>
        <ul>
          {(data.items || []).slice(0, 12).map((item) => (
            <li key={item.job_id}>
              <Link href={`/chats/placeholder?id=${encodeURIComponent(item.job_id)}`}>{item.job_id}</Link>
            </li>
          ))}
        </ul>
      </div>
    </AdminShell>
  )
}
