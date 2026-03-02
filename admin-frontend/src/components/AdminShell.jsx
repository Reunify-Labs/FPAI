"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { ADMIN_AUTH_EXPIRED_EVENT } from "@/lib/authEvents"
import { getCurrentClaims, getStoredIdToken, isTokenExpired, logout } from "@/lib/auth"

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
  const claims = getCurrentClaims()

  useEffect(() => {
    const token = getStoredIdToken()
    if (!token || isTokenExpired(token)) {
      router.replace("/login")
    }
  }, [router, pathname])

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
        </header>
        <section>{children}</section>
      </main>
    </div>
  )
}
