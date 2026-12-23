import { requireBase } from './base'
import { read } from './early'

/** The readable part of an API error, which is usually JSON with a `detail` text. */
function errorDetail(text: string): string {
  try {
    const detail = (JSON.parse(text) as { detail?: unknown }).detail
    return typeof detail === 'string' ? detail : ''
  } catch {
    // A page of a proxy is no sentence.
    return text.trimStart().startsWith('<') ? '' : text
  }
}

/** The error of a failed response, as a sentence that can be shown. */
export async function errorFrom(res: Response): Promise<Error> {
  const text = await res.text().catch(() => '')
  return new Error(errorDetail(text) || `Request failed with status ${res.status}`)
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = init
    ? await fetch(requireBase(path), {
        credentials: 'include',
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
      })
    : await read(path)

  if (!res.ok) throw await errorFrom(res)

  if (res.status === 204 || res.status === 205) {
    return undefined as T
  }

  return res.json() as Promise<T>
}
