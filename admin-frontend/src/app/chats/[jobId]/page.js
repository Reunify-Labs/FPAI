import { Suspense } from "react"
import ChatDetailClient from "@/components/ChatDetailClient"

export function generateStaticParams() {
  return [{ jobId: "placeholder" }]
}

export default function ChatDetailPage({ params }) {
  const routeJobId = String(params?.jobId || "")
  return (
    <Suspense fallback={<div style={{ padding: 20 }}>Loading...</div>}>
      <ChatDetailClient routeJobId={routeJobId} />
    </Suspense>
  )
}
