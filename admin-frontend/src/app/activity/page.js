"use client"

import { useState } from "react"
import AdminShell from "@/components/AdminShell"
import TableCard from "@/components/TableCard"
import { getActivity } from "@/lib/api"
import { usePolling } from "@/lib/usePolling"

export default function ActivityPage() {
  const [data, setData] = useState({ items: [] })
  const [error, setError] = useState("")

  usePolling(async () => {
    try {
      const res = await getActivity("24h", 100)
      setData(res)
      setError("")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load activity")
    }
  }, 30000)

  const rows = (data.items || []).map((i) => ({
    Timestamp: i.timestamp,
    Event: i.trace_event,
    User: i.user_id,
    Email: i.email,
    Session: i.session_id,
    Job: i.job_id,
    Endpoint: i.endpoint,
    Status: i.status,
    DurationMs: i.duration_ms,
  }))

  return (
    <AdminShell title="User Activity">
      {error ? <div className="banner">{error}</div> : null}
      <TableCard
        title="Recent Activity (24h)"
        columns={["Timestamp", "Event", "User", "Email", "Session", "Job", "Endpoint", "Status", "DurationMs"]}
        rows={rows}
      />
    </AdminShell>
  )
}
