"use client"

import { useState } from "react"
import AdminShell from "@/components/AdminShell"
import { getOverview } from "@/lib/api"
import { usePolling } from "@/lib/usePolling"

export default function OverviewPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState("")

  usePolling(async () => {
    try {
      const res = await getOverview("15m")
      setData(res)
      setError("")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load overview")
    }
  }, 15000)

  const jobs = data?.jobs || {}
  const api = data?.api || {}
  const infra = data?.infrastructure || {}

  return (
    <AdminShell title="Ops Overview">
      {error ? <div className="banner">{error}</div> : null}
      <div className="grid">
        <div className="metric"><div className="metric-label">Pending Jobs</div><div className="metric-value">{jobs.pending ?? 0}</div></div>
        <div className="metric"><div className="metric-label">Processing Jobs</div><div className="metric-value">{jobs.processing ?? 0}</div></div>
        <div className="metric"><div className="metric-label">Failed Jobs</div><div className="metric-value">{jobs.failed ?? 0}</div></div>
        <div className="metric"><div className="metric-label">Completion Rate</div><div className="metric-value">{((jobs.completion_rate || 0) * 100).toFixed(1)}%</div></div>
        <div className="metric"><div className="metric-label">P95 End-to-End (ms)</div><div className="metric-value">{jobs.p95_end_to_end_ms ?? 0}</div></div>
        <div className="metric"><div className="metric-label">Chat Requests (15m)</div><div className="metric-value">{api.chat_requests ?? 0}</div></div>
        <div className="metric"><div className="metric-label">Continue Requests (15m)</div><div className="metric-value">{api.continue_requests ?? 0}</div></div>
        <div className="metric"><div className="metric-label">Lambda Errors</div><div className="metric-value">{infra.lambda_errors ?? 0}</div></div>
        <div className="metric"><div className="metric-label">DynamoDB Throttles</div><div className="metric-value">{infra.dynamodb_throttles ?? 0}</div></div>
      </div>
    </AdminShell>
  )
}
