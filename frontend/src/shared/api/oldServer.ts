import { t } from '../i18n'
import { isKept } from './base'
import { NEW_EDITS } from './newEdits'

/**
 * The app can be newer than the server, which then loses a part of the edits without a word, see
 * `newEdits.ts`. So it is asked before such edits leave the device. No answer is no "no": they
 * wait then, but nobody is told to update a server that may be up to date.
 */

/** Only for what the tools offer at the next start without a connection. */
const KEY = 'arciva:server-is-old'

function remembered(): boolean {
  try {
    return localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

/** What the server has said since this page was opened. */
let keeps: boolean | null = null
let old = remembered()
let asking: Promise<boolean> | null = null
const listeners = new Set<() => void>()

/** Whether the server has said that it keeps all edits of this app. */
export const keepsNewEdits = () => keeps === true
/** Whether it was an older one when it answered last. */
export const isServerOld = () => old
export const subscribeOldServer = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

function learn(answer: boolean) {
  keeps = answer
  try {
    if (answer) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, '1')
  } catch {
    // Then the next start asks first.
  }
  if (old === !answer) return
  old = !answer
  listeners.forEach((listener) => listener())
}

async function question(ask: () => Promise<Response>): Promise<boolean> {
  const response = await ask()
  if (response.status !== 404) {
    // What the phone has kept may be from before an update.
    const status = isKept(response) ? 0 : response.status
    if (!response.ok || !status)
      throw Object.assign(new Error(t('The server has not answered yet. Try again.')), { status })
  }
  const { features } = (response.ok ? await response.json() : {}) as { features?: string[] }
  learn(Boolean(features?.includes(NEW_EDITS)))
  return keepsNewEdits()
}

/**
 * Asks the server, until it has said yes: it can be updated while the app is open. Fails if it is
 * not known, with the status of the answer if there was one.
 */
export function askKeepsNewEdits(ask: () => Promise<Response>): Promise<boolean> {
  if (keeps) return Promise.resolve(true)
  asking ??= question(ask).finally(() => (asking = null))
  return asking
}

export const SERVER_IS_OLD = t(
  'The server needs an update for this. Arciva does not send it, as a part would be lost.'
)

/** The error of a request that was not sent for this reason. */
export const isOldServerError = (error: unknown) =>
  (error as { serverIsOld?: boolean } | null)?.serverIsOld === true

export const oldServerError = () => Object.assign(new Error(SERVER_IS_OLD), { serverIsOld: true })
