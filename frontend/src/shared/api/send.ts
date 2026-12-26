import { t } from '../i18n'
/** What the user reads when nothing arrives. Browsers say "Failed to fetch" or "Load failed". */
export const NO_CONNECTION = t('No connection to Arciva. Check your network, and try again.')

/**
 * `fetch` for the API. If the server cannot be reached, the error is a sentence that can be
 * shown. An end that was asked for (`AbortError`) stays what it is.
 */
export async function send(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (error) {
    if (error instanceof TypeError) throw new Error(NO_CONNECTION, { cause: error })
    throw error
  }
}
