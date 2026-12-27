/**
 * Loads a file, such as a picture for the editor. Pictures have addresses that the app for
 * phones can answer itself, so nothing is decided here. Workers use it too: it needs no page.
 */
export const loadFile = (url: string, init?: RequestInit): Promise<Response> =>
  fetch(url, { credentials: 'include', ...init })

/** How large a file of the server is, without loading it. Null if the server does not say it. */
export async function sizeOfFile(url: string): Promise<number | null> {
  const stop = new AbortController()
  try {
    const { ok, status, headers } = await loadFile(url, {
      headers: { Range: 'bytes=0-0' },
      signal: stop.signal,
    })
    if (!ok) return null
    const size =
      status === 206
        ? Number(headers.get('Content-Range')?.split('/')[1])
        : Number(headers.get('Content-Length'))
    return size > 0 ? size : null
  } catch {
    return null
  } finally {
    // An older answer may have the whole file.
    stop.abort()
  }
}
