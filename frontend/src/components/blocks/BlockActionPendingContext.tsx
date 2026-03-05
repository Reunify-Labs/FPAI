"use client"

import React, { createContext, useContext } from "react"
import type { GraphType } from "@/lib/graphFromTable"

export type PendingGraphConversion = {
  sourceBlockId: string
  selectedText?: string
  targetGraphType?: GraphType
}

const PendingGraphConversionContext = createContext<PendingGraphConversion | null>(null)

export function PendingGraphConversionProvider({
  value,
  children,
}: {
  value: PendingGraphConversion | null
  children: React.ReactNode
}) {
  return (
    <PendingGraphConversionContext.Provider value={value}>
      {children}
    </PendingGraphConversionContext.Provider>
  )
}

export function usePendingGraphConversion(): PendingGraphConversion | null {
  return useContext(PendingGraphConversionContext)
}
