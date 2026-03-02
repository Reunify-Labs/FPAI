export const ADMIN_AUTH_EXPIRED_EVENT = "fpai-admin-auth-expired"

export function emitAdminAuthExpired(message) {
  if (typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent(ADMIN_AUTH_EXPIRED_EVENT, {
      detail: { message: message || "Session expired, please sign in again." },
    }),
  )
}
