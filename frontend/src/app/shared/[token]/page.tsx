import { Suspense } from "react"
import SharedPageClient from "@/app/shared/SharedPageClient"

export default function SharedSessionTokenPage() {
  return (
    <Suspense fallback={<section style={{ padding: "24px" }}>Loading shared session...</section>}>
      <SharedPageClient />
    </Suspense>
  )
}
