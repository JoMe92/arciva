import { t } from '../i18n'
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

/** Past the local library. Only the library itself needs this. */
export async function askServer(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (error) {
    if (error instanceof TypeError) throw new Error(NO_CONNECTION, { cause: error })
    throw error
  }
}
