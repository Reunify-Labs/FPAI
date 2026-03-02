export const AUTH_EXPIRED_EVENT = "fp-auth-expired"

interface AuthExpiredEventDetail {
  message?: string
}

export function emitAuthExpired(message?: string): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent<AuthExpiredEventDetail>(AUTH_EXPIRED_EVENT, {
      detail: { message },
    }),
  )
}
