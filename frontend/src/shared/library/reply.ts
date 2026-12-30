import { t } from '../i18n'

/** Says when the app has kept this answer, see `early.ts`. */
const KEPT = 'X-Arciva-Kept'
/** Says that there is no connection, and that the app has not kept this either. */
const NOT_KEPT = 'X-Arciva-Not-Kept'

/** An answer of the local library. With `like`, it is one of the server with more in it. */
export function reply(body: unknown, status = 200, like?: Response): Response {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  // What the phone says without the server is as old as something that it has kept.
  const kept = like && (isMissing(like) ? '0' : like.headers.get(KEPT))
  if (kept) headers.set(KEPT, kept)
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers })
}

export const isOld = (response: Response) => response.headers.has(KEPT)

/**
 * Whether only the connection is missing. A refusal of the server, such as the end of a login, is
 * never this: then nothing may be shown in its place.
 */
export const isMissing = (response: Response) =>
  response.status === 503 && response.headers.has(NOT_KEPT)

/** Whether there is no connection, whatever the app has kept. */
export const isWithoutServer = (response: Response) => isMissing(response) || isOld(response)

export const refusal = (status: number, detail: string) => reply({ detail }, status)

/** The status for what the server does and the phone does not. */
export const ONLY_ON_SERVER = 501

export const cannot = (alone = false) =>
  refusal(
    ONLY_ON_SERVER,
    alone
      ? t('This needs a server. You use Arciva only on this phone.')
      : t('This needs your server. Only this phone has the photo so far.')
  )
