"use client"

import { ADMIN_API_URL, ADMIN_API_URL_DEV, ADMIN_API_URL_PROD, ADMIN_DEFAULT_ENV } from "@/lib/config"

export const ADMIN_ENV_STORAGE_KEY = "fpai_admin_environment"
export const ADMIN_ENV_CHANGE_EVENT = "fpai-admin-environment-change"

function getEnvironmentMap() {
  const prodUrl = ADMIN_API_URL_PROD || ADMIN_API_URL
  const devUrl = ADMIN_API_URL_DEV
  return {
    prod: prodUrl,
    dev: devUrl,
  }
}

function getAvailableKeys() {
  const map = getEnvironmentMap()
  return Object.entries(map)
    .filter(([, url]) => Boolean(url))
    .map(([key]) => key)
}

function normalizeEnvironment(value) {
  const normalized = String(value || "").trim().toLowerCase()
  if (normalized === "dev" || normalized === "prod") return normalized
  return ""
}

export function getAvailableAdminEnvironments() {
  const map = getEnvironmentMap()
  return getAvailableKeys().map((key) => ({
    key,
    label: key.toUpperCase(),
    url: map[key],
  }))
}

export function getAdminApiUrl(env) {
  const map = getEnvironmentMap()
  const requested = normalizeEnvironment(env)
  if (requested && map[requested]) return map[requested]
  const selected = getAdminEnvironment()
  return map[selected] || ""
}

export function getDefaultAdminEnvironment() {
  const preferred = normalizeEnvironment(ADMIN_DEFAULT_ENV)
  const available = getAvailableKeys()
  if (preferred && available.includes(preferred)) return preferred
  if (available.includes("prod")) return "prod"
  if (available.includes("dev")) return "dev"
  return "prod"
}

export function getAdminEnvironment() {
  if (typeof window === "undefined") return getDefaultAdminEnvironment()
  const stored = normalizeEnvironment(localStorage.getItem(ADMIN_ENV_STORAGE_KEY) || "")
  const available = getAvailableKeys()
  if (stored && available.includes(stored)) return stored
  return getDefaultAdminEnvironment()
}

export function setAdminEnvironment(nextEnv) {
  const normalized = normalizeEnvironment(nextEnv)
  const available = getAvailableKeys()
  if (!normalized || !available.includes(normalized)) return getAdminEnvironment()
  if (typeof window !== "undefined") {
    localStorage.setItem(ADMIN_ENV_STORAGE_KEY, normalized)
    window.dispatchEvent(new CustomEvent(ADMIN_ENV_CHANGE_EVENT, { detail: { environment: normalized } }))
  }
  return normalized
}
