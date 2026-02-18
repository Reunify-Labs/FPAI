import { Suspense } from "react"
import SessionPageClient from "./SessionPageClient"

export default function SessionRoutePage() {
  return (
    <Suspense fallback={null}>
      <SessionPageClient />
    </Suspense>
  )
}
