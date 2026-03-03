"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { ADMIN_AUTH_EXPIRED_EVENT } from "@/lib/authEvents"
import { getCurrentClaims, getStoredIdToken, isTokenExpired, logout } from "@/lib/auth"
import { ADMIN_ENV_CHANGE_EVENT, getAdminEnvironment, getAvailableAdminEnvironments, setAdminEnvironment } from "@/lib/adminEnv"

const navItems = [
  { href: "/", label: "Overview" },
  { href: "/jobs", label: "Jobs" },
  { href: "/db", label: "DB" },
  { href: "/activity", label: "Activity" },
  { href: "/errors", label: "Errors" },
  { href: "/chats", label: "Chats" },
]

export default function AdminShell({ title, children }) {
  const pathname = usePathname()
  const router = useRouter()
  const [banner, setBanner] = useState("")
  const [adminEnv, setAdminEnvState] = useState(() => getAdminEnvironment())
  const envOptions = getAvailableAdminEnvironments()
  const claims = getCurrentClaims()

  useEffect(() => {
    const token = getStoredIdToken()
    if (!token || isTokenExpired(token)) {
      router.replace("/login")
    }
  }, [router, pathname])

  useEffect(() => {
    const onEnvironmentChanged = (event) => {
      const next = String(event?.detail?.environment || "").trim().toLowerCase()
      if (next === "dev" || next === "prod") {
        setAdminEnvState(next)
      }
    }
    window.addEventListener(ADMIN_ENV_CHANGE_EVENT, onEnvironmentChanged)
    return () => window.removeEventListener(ADMIN_ENV_CHANGE_EVENT, onEnvironmentChanged)
  }, [])

  useEffect(() => {
    const onExpired = (event) => {
      const message = event?.detail?.message || "Session expired, please sign in again."
      setBanner(message)
      window.setTimeout(() => {
        router.replace("/login")
      }, 900)
    }
    window.addEventListener(ADMIN_AUTH_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(ADMIN_AUTH_EXPIRED_EVENT, onExpired)
  }, [router])

  const onSelectEnvironment = (envKey) => {
    const selected = setAdminEnvironment(envKey)
    if (selected !== adminEnv) {
      setAdminEnvState(selected)
    }
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">FPAI Admin</div>
        <nav className="nav">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href} className={pathname === item.href ? "nav-item active" : "nav-item"}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="user">
          <div className="label">{claims?.email || "Admin"}</div>
          <button type="button" className="button" onClick={() => logout()}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="main">
        {banner ? <div className="banner">{banner}</div> : null}
        <header className="header">
          <h1>{title}</h1>
          <div className="header-right">
            {envOptions.length > 1 ? (
              <div className="env-toggle" role="group" aria-label="Admin environment">
                {envOptions.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    className={adminEnv === option.key ? "env-btn active" : "env-btn"}
                    onClick={() => onSelectEnvironment(option.key)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="env-pill">{adminEnv.toUpperCase()}</div>
            )}
          </div>
        </header>
        <section key={adminEnv}>{children}</section>
      </main>
    </div>
  )
}
