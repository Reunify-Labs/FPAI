"use client"

import { useState } from "react"
import AdminShell from "@/components/AdminShell"
import TableCard from "@/components/TableCard"
import { getDb } from "@/lib/api"
import { usePolling } from "@/lib/usePolling"

export default function DbPage() {
  const [data, setData] = useState({ tables: [] })
  const [error, setError] = useState("")

  usePolling(async () => {
    try {
      const res = await getDb("1h")
      setData(res)
      setError("")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load db metrics")
    }
  }, 30000)

  const rows = (data.tables || []).map((t) => ({
    Table: t.name,
    ReadUnits: Number(t.read_units || 0).toFixed(2),
    WriteUnits: Number(t.write_units || 0).toFixed(2),
    Throttles: Number(t.throttled_requests || 0).toFixed(0),
    P95LatencyMs: Number(t.successful_request_latency_ms_p95 || 0).toFixed(2),
  }))

  return (
    <AdminShell title="Database Monitoring">
      {error ? <div className="banner">{error}</div> : null}
      <TableCard title="Table Metrics" columns={["Table", "ReadUnits", "WriteUnits", "Throttles", "P95LatencyMs"]} rows={rows} />
    </AdminShell>
  )
}
