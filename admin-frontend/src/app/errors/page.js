"use client"

import { useState } from "react"
import AdminShell from "@/components/AdminShell"
import TableCard from "@/components/TableCard"
import { getErrors } from "@/lib/api"
import { usePolling } from "@/lib/usePolling"

export default function ErrorsPage() {
  const [data, setData] = useState({ items: [] })
  const [error, setError] = useState("")

  usePolling(async () => {
    try {
      const res = await getErrors("24h", 120)
      setData(res)
      setError("")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load errors")
    }
  }, 30000)

  const rows = (data.items || []).map((i) => ({
    Timestamp: i.timestamp,
    Source: i.source,
    User: i.user_id,
    Session: i.session_id,
    Job: i.job_id,
    Status: i.status,
    Error: i.error,
  }))

  return (
    <AdminShell title="Errors">
      {error ? <div className="banner">{error}</div> : null}
      <TableCard title="Recent Errors" columns={["Timestamp", "Source", "User", "Session", "Job", "Status", "Error"]} rows={rows} />
    </AdminShell>
  )
}
