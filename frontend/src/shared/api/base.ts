import { t } from '../i18n'
const API_BASE = (() => {
  const configuredBase = (import.meta.env.VITE_API_BASE_URL ?? '').trim()
  if (configuredBase) {
    return configuredBase.replace(/\/+$/, '')
  }
  if (typeof window === 'undefined') {
    return ''
  }
  // The server that sent the page also has the API, whatever its port is.
  if (import.meta.env.PROD && !import.meta.env.VITE_API_PORT) return window.location.origin
  const apiPort = (import.meta.env.VITE_API_PORT ?? '8000').toString()
  const protocol = window.location.protocol || 'http:'
  const hostname = window.location.hostname || 'localhost'
  const inferredBase = `${protocol}//${hostname}:${apiPort}`
  return inferredBase.replace(/\/+$/, '')
})()

export function withBase(path: string | null | undefined): string | null {
  if (!path) return null
  // API_BASE already has no trailing slash. Most photos have several such paths.
  if (path.startsWith('/')) return API_BASE + path
  if (/^(https?|arciva):\/\//i.test(path)) return path
  return `${API_BASE}/${path}`
}

export function requireBase(path: string): string {
  const result = withBase(path)
  if (!result) {
    throw new Error(`Failed to resolve API path for ${path}`)
  }
  return result
}

/** In an answer of the app for phones: when it was kept. In a question: a kept one will do. */
export const KEPT = 'X-Arciva-Kept'

/** Whether the app for phones has kept this answer, so that the server may know something newer. */
export const isKept = (response: Response) => response.headers.has(KEPT)

export { API_BASE }
