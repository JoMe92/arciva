import { isNative } from '../native'
import { requireBase } from './base'

/** Later the answer may be outdated. */
const MAX_AGE_MS = 10_000

/** In an answer of the app for phones: when it was kept. In a question: a kept one will do. */
const KEPT = 'X-Arciva-Kept'

/** Sent to `window` with the path if the server knows something newer than what is shown. */
export const NEWER_ANSWER = 'arciva:newer-answer'

/** Whether the app for phones has kept this answer, so that the server may know something newer. */
export const isKept = (response: Response) => response.headers.has(KEPT)

const answers = new Map<string, { answer: Promise<Response | null>; at: number }>()

const offer = (path: string, answer: Promise<Response | null>) =>
  answers.set(path, { answer, at: performance.now() })

/** Requests data before the page that needs it is ready. Other answers are asked for again. */
export function requestEarly(path: string, isAnswer = (response: Response) => response.ok) {
  offer(path, ask(path, isAnswer))
}

/**
 * Like `requestEarly`, but the app for phones answers at once with what it got last time, and
 * asks the server meanwhile. Who shows this has to listen with `useNewerAnswer`.
 */
export function requestKept(path: string, isAnswer = (response: Response) => response.ok) {
  if (!isNative()) return requestEarly(path, isAnswer)
  const first = ask(path, isAnswer, { headers: { [KEPT]: 'first' } })
  offer(path, first)
  void first.then(async (kept) => {
    if (!kept || !isKept(kept)) return
    // Copied now, because the page reads the answer itself.
    const old = kept.clone()
    const fresh = await ask(path, isAnswer)
    // Without a connection, this is the kept answer again.
    if (!fresh || isKept(fresh)) return
    const shown = answers.get(path)?.answer !== first
    if (shown && fresh.ok && (await fresh.clone().text()) === (await old.text())) return
    offer(path, Promise.resolve(fresh))
    if (shown) window.dispatchEvent(new CustomEvent(NEWER_ANSWER, { detail: path }))
  })
}

const ask = (path: string, isAnswer: (response: Response) => boolean, init?: RequestInit) =>
  fetch(requireBase(path), { credentials: 'include', ...init }).then(
    (response) => (isAnswer(response) ? response : null),
    () => null
  )

/** Like `fetch` for reading, but takes over the answer of `requestEarly` once. */
export async function read(path: string, init?: RequestInit): Promise<Response> {
  const early = answers.get(path)
  answers.delete(path)
  if (early && performance.now() - early.at < MAX_AGE_MS) {
    // An error may be over by now, for example after the login.
    const response = await early.answer
    if (response) return response
  }
  return fetch(requireBase(path), { credentials: 'include', ...init })
}
