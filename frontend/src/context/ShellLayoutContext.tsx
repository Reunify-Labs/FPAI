"use client"

import { createContext, useContext, type ReactNode } from "react"

export interface ShellLayoutValue {
  inShell: boolean
}

const ShellLayoutContext = createContext<ShellLayoutValue | null>(null)

export function ShellLayoutProvider({
  inShell,
  children,
}: {
  inShell: boolean
  children: ReactNode
}) {
  return (
    <ShellLayoutContext.Provider value={{ inShell }}>
      {children}
    </ShellLayoutContext.Provider>
  )
}

export function useShellLayout(): ShellLayoutValue | null {
  return useContext(ShellLayoutContext)
}
