import React from 'react'
import { t } from '../shared/i18n'

type ErrorBoundaryProps = {
  children: React.ReactNode
  fallback?: React.ReactNode
  /** Another value gives the children another try, such as the address of the page. */
  resetKey?: string
}

type ErrorBoundaryState = {
  hasError: boolean
  resetKey?: string
}

export default class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, resetKey: this.props.resetKey }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true }
  }

  static getDerivedStateFromProps(
    { resetKey }: ErrorBoundaryProps,
    state: ErrorBoundaryState
  ): ErrorBoundaryState | null {
    return resetKey === state.resetKey ? null : { hasError: false, resetKey }
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback ?? (
          <div className="p-6 text-sm text-[var(--text,#1F1E1B)]">
            {t('Something went wrong while loading this panel. Close it and try again.')}
          </div>
        )
      )
    }
    return this.props.children
  }
}
