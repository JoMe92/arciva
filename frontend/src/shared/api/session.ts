import { isNative } from '../native'
import { requireBase } from './base'
import { isKept } from './early'
import { askServer } from './send'

/**
 * Whose session the requests of this page have.
 *
 * The app for phones starts with the account of last time, before the server has said who is
 * logged in. If it ended in the middle of a login, that can be somebody else by now, who must
 * not get the changes of the account before.
 */

export type Session =
  | 'mine'
  | 'other'
  /** The server refuses everything by itself. */
  | 'ended'
  /** There is no answer of the server, for example without a connection. */
  | 'unknown'

let confirmed: string | null = null

/** Whether the server has said so since the start of the page. A browser starts with its answer. */
export const isConfirmed = (account: string) => !isNative() || confirmed === account

export async function sessionOf(account: string): Promise<Session> {
  if (isConfirmed(account)) return 'mine'
  try {
    const answer = await askServer(requireBase('/auth/me'), {
      credentials: 'include',
      cache: 'no-store',
    })
    if (answer.status === 401) return 'ended'
    // The app answers by itself while there is no connection.
    if (!answer.ok || isKept(answer)) return 'unknown'
    if (((await answer.json()) as { id: string }).id !== account) return 'other'
    confirmed = account
    return 'mine'
  } catch {
    return 'unknown'
  }
}
