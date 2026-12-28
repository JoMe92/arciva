import { t } from '../i18n'

/** Says when the app has kept this answer, see `early.ts`. */
const KEPT = 'X-Arciva-Kept'

/** An answer of the local library. With `like`, it is one of the server with more in it. */
export function reply(body: unknown, status = 200, like?: Response): Response {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  const kept = like?.headers.get(KEPT)
  if (kept) headers.set(KEPT, kept)
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers })
}

export const isOld = (response: Response) => response.headers.has(KEPT)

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
