import { requireBase } from './base'
import { read } from './early'
import { send } from './send'
import { fromServer, t } from '../i18n'

/** The readable part of an API error, which is usually JSON with a `detail` text. */
function errorDetail(text: string, status: number): { reason: string; field?: 'email' } {
  try {
    const detail = (JSON.parse(text) as { detail?: unknown }).detail
    // FastAPI can reject an address before login or account creation runs.
    // Use only the field path. The response may repeat private input values.
    if (
      status === 422 &&
      Array.isArray(detail) &&
      detail.some(
        (issue: { loc?: unknown } | null) =>
          Array.isArray(issue?.loc) &&
          issue.loc.length === 2 &&
          issue.loc[0] === 'body' &&
          issue.loc[1] === 'email'
      )
    ) {
      return { reason: t('Enter a valid email address.'), field: 'email' }
    }
    return { reason: typeof detail === 'string' ? detail : '' }
  } catch {
    // A page of a proxy is no sentence.
    return { reason: text.trimStart().startsWith('<') ? '' : text }
  }
}

/** When the server or a proxy gives no reason. A number alone helps nobody. */
const withoutReason = (status: number) =>
  status >= 500
    ? t('The server has a problem. Try again in a moment. ({status})', { status })
    : t('The server did not accept it. ({status})', { status })

/** What the server says itself about an address or a method that it does not have. */
const UNKNOWN: Record<number, string> = { 404: 'Not Found', 405: 'Method Not Allowed' }
/** The app can be newer than the server. All other sentences are from Arciva. */
const isUnknownThere = (status: number, detail: string) => UNKNOWN[status] === detail

/** Sent to `window` when the server does not know the session of this device (any more). */
export const SESSION_ENDED = 'arciva:session-ended'

export type RequestError = Error & {
  status: number
  field?: 'email'
  /** When it is worth another try, if the server says so. */
  retryAt?: string
}

/** The error of a failed response, as a sentence that can be shown. */
export async function errorFrom(res: Response): Promise<RequestError> {
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_ENDED))
  const text = await res.text().catch(() => '')
  const seconds = Number(res.headers.get('Retry-After'))
  const { reason: detail, field } = errorDetail(text, res.status)
  const reason = isUnknownThere(res.status, detail)
    ? t('The server needs an update for this. Update Arciva there first.')
    : fromServer(detail) || withoutReason(res.status)
  return Object.assign(new Error(reason), {
    status: res.status,
    ...(field ? { field } : {}),
    ...(seconds > 0 ? { retryAt: new Date(Date.now() + seconds * 1000).toISOString() } : {}),
  })
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // Only reading with a signal may take over an earlier answer.
  const res =
    init && Object.keys(init).some((name) => name !== 'signal')
      ? await send(requireBase(path), {
          credentials: 'include',
          ...init,
          headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
        })
      : await read(path, init)

  if (!res.ok) throw await errorFrom(res)

  if (res.status === 204 || res.status === 205) {
    return undefined as T
  }

  return res.json() as Promise<T>
}
