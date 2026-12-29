import { t } from '../i18n'
import { requireBase } from './base'
import { savesNewEdits } from './newEdits'
import { askKeepsNewEdits, keepsNewEdits, oldServerError } from './oldServer'

/** What the user reads when nothing arrives. Browsers say "Failed to fetch" or "Load failed". */
export const NO_CONNECTION = t('No connection to Arciva. Check your network, and try again.')

/** The local library of the app for phones, see ADR-0018. It asks the server itself. */
export type Answer = (url: string, init?: RequestInit) => Promise<Response>

let library: Promise<Answer | null> | null = null

/** From now on, all requests go to this library first. Null if there is none. */
export const askLibraryFirst = (answer: Promise<Answer | null> | null) => {
  library = answer
}

/**
 * `fetch` for the API. If the server cannot be reached, the error is a sentence that can be
 * shown. An end that was asked for (`AbortError`) stays what it is.
 */
export async function send(url: string, init?: RequestInit): Promise<Response> {
  const answer = library && (await library)
  return answer ? answer(url, init) : askServer(url, init)
}

/** Past the local library, so that it can be asked while that one is still being opened. */
export const askFeatures = () =>
  askServer(requireBase('/v1/features'), { credentials: 'include', cache: 'no-store' })

/**
 * Past the local library. Only the library itself needs this. Edits that an older server would
 * lose do not get past here, whoever sends them.
 */
export async function askServer(url: string, init?: RequestInit): Promise<Response> {
  // A page that is being closed cannot wait, so nothing is awaited without a reason.
  if (!keepsNewEdits() && savesNewEdits(url, init) && !(await askKeepsNewEdits(askFeatures)))
    throw oldServerError()
  try {
    return await fetch(url, init)
  } catch (error) {
    if (error instanceof TypeError) throw new Error(NO_CONNECTION, { cause: error })
    throw error
  }
}
