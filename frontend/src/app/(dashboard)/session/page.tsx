import { Suspense } from "react"
import SessionPageClient from "@/app/session/SessionPageClient"
import { SessionRouteFallback } from "./SessionRouteFallback"

export default function SessionRoutePage() {
  return (
    <Suspense fallback={<SessionRouteFallback />}>
      <SessionPageClient />
    </Suspense>
  )
}
