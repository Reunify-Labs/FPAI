import { Suspense } from "react"
import SessionPageClient from "@/app/session/SessionPageClient"

export default function SessionRoutePage() {
  return (
    <Suspense fallback={null}>
      <SessionPageClient />
    </Suspense>
  )
}
