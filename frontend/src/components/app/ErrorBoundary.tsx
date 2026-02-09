"use client"

import { Component, type ReactNode, type ErrorInfo } from "react"
import { COLORS, FONTS } from "@/lib/constants"

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

/**
 * Catches render errors in the app shell, preventing a full white screen.
 * Displays a minimal recovery UI with a retry button.
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    /* TODO: Send to error reporting service (Sentry, etc.) */
    console.error("[ErrorBoundary]", error, info.componentStack)
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback

      return (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: "100%",
            padding: "40px",
          }}
        >
          <div style={{ textAlign: "center", maxWidth: "400px" }}>
            <p
              style={{
                fontFamily: FONTS.sans,
                fontSize: "18px",
                fontWeight: 600,
                color: COLORS.textPrimary,
                marginBottom: "8px",
              }}
            >
              Something went wrong
            </p>
            <p
              style={{
                fontFamily: FONTS.sans,
                fontSize: "14px",
                color: COLORS.textTertiary,
                marginBottom: "20px",
                lineHeight: 1.5,
              }}
            >
              {this.state.error?.message || "An unexpected error occurred."}
            </p>
            <button
              onClick={this.handleRetry}
              style={{
                fontFamily: FONTS.mono,
                fontSize: "13px",
                fontWeight: 500,
                textTransform: "uppercase" as const,
                letterSpacing: "0.06em",
                padding: "10px 24px",
                borderRadius: "8px",
                border: `1px solid ${COLORS.borderLight}`,
                background: "transparent",
                color: COLORS.textPrimary,
                cursor: "pointer",
                transition: "background 0.2s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = COLORS.hover)}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              Try Again
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
