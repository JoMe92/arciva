import { t } from '../i18n'
import { callNative } from '../native'

/**
 * The rows that the app for phones keeps, see `ArcivaLibrary` in
 * openspec/changes/phone-photos/contract.md.
 *
 * Android 8 has SQLite 3.18: no `ON CONFLICT … DO UPDATE`, no `RETURNING`, no window functions.
 */

export type Value = string | number | boolean | null
export type Step = { sql: string; values?: Value[] }
export type Row = Record<string, string | number | null>
export type Result<T = Row> = { rows: T[]; changed: number }

export type LibraryStatus = {
  version: number
  /** Null if there is a server and nobody is logged in. Empty without a server. */
  scope: string | null
  photos: number
  waiting: number
  gone: number
  broken: number
}

export type Refreshed = {
  added: number
  gone: number
  back: number
  replaced: number
  /** Files that have to be read before anything is certain. */
  left: number
}

const call = <T>(method: string, options: object = {}) =>
  callNative<T>('ArcivaLibrary', method, options)

export const status = () => call<LibraryStatus>('status')
/** The same text for the same email on this phone. Nobody can read the email from it. */
export const loginMark = async (email: string) =>
  (await call<{ mark: string }>('loginMark', { email })).mark
export const refresh = () => call<Refreshed>('refresh')
/** The photos that the user has removed from Arciva, and whose files are in the gallery now. */
export const removedInGallery = async () => (await call<{ ids: string[] }>('removedInGallery')).ids
/** After a break, the library without a server learns again what the user had removed from it. */
export const findLost = () => call('findLost')
export async function checksum(ids: string[]) {
  try {
    return (await call<{ ids: Record<string, string> }>('checksum', { ids })).ids
  } catch (error) {
    // Older Android plugins share the general “refused” code across unrelated failures.
    if (
      error instanceof Error &&
      error.message === 'Android does not let the app read the original photos.'
    )
      throw new Error(
        t(
          'Arciva cannot read the original photos. Your edits are still on this phone. Touch and hold this app’s icon, check photo access under App info and Permissions, then try again.'
        )
      )
    throw error
  }
}

/** All steps, or none. */
export const run = async (steps: Step[]): Promise<Result[]> =>
  steps.length ? (await call<{ results: Result[] }>('run', { steps })).results : []

/** `?, ?, ?` for a list of values. */
export const marks = (values: readonly unknown[]) => values.map(() => '?').join(', ')

/** SQLite of old phones takes 999 values in one statement. */
export const AT_ONCE = 400

export function parts<T>(list: readonly T[], size = AT_ONCE): T[][] {
  const found: T[][] = []
  for (let start = 0; start < list.length; start += size)
    found.push(list.slice(start, start + size))
  return found
}

/** A new ID in the form of the server, made by SQLite for each row of a statement. */
export const NEW_ID =
  "lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) " +
  "|| '-a' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))"
