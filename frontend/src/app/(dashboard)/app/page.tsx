"use client"

import { Suspense } from "react"
import { AppContentRouter } from "@/components/app/AppContentRouter"

export default function AppPage() {
  return (
    <Suspense fallback={null}>
      <AppContentRouter />
    </Suspense>
  )
}
