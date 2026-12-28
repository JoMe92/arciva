import { isNative } from '../native'
import { requireBase } from './base'
import { send } from './send'

/** Later the answer may be outdated. */
const MAX_AGE_MS = 10_000

/** In an answer of the app for phones: when it was kept. In a question: a kept one will do. */
const KEPT = 'X-Arciva-Kept'

/** Sent to `window` with the path if the server knows something newer than what is shown. */
export const NEWER_ANSWER = 'arciva:newer-answer'

/** Whether the app for phones has kept this answer, so that the server may know something newer. */
export const isKept = (response: Response) => response.headers.has(KEPT)

type Question = { answer: Promise<Response | null>; stop: AbortController }

const answers = new Map<string, Question & { at: number }>()

const offer = (path: string, question: Question) =>
  answers.set(path, { ...question, at: performance.now() })

/** They may belong to somebody else. */
export const forgetEarlyAnswers = () => answers.clear()

let logouts = 0

/** After a logout, no question from before it may bring back what the server said then. */
export function endEarlyQuestions() {
  logouts += 1
  forgetEarlyAnswers()
}

/** Asks whether somebody has logged out since. */
export function watchLogouts() {
  const before = logouts
  return () => logouts !== before
}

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
  const isOver = watchLogouts()
  const first = ask(path, isAnswer, { [KEPT]: 'first' })
  offer(path, first)
  void first.answer.then(async (kept) => {
    if (!kept || !isKept(kept) || isOver()) return
    // Copied now, because the page reads the answer itself.
    const old = kept.clone()
    const second = ask(path, isAnswer)
    const fresh = await second.answer
    // Without a connection, this is the kept answer again.
    if (!fresh || isKept(fresh)) return
    const shown = answers.get(path)?.answer !== first.answer
    if (shown && fresh.ok && (await fresh.clone().text()) === (await old.text())) return
    if (isOver()) return
    offer(path, second)
    if (shown) window.dispatchEvent(new CustomEvent(NEWER_ANSWER, { detail: path }))
  })
}

function ask(
  path: string,
  isAnswer: (response: Response) => boolean,
  headers?: HeadersInit
): Question {
  const stop = new AbortController()
  const init: RequestInit = { credentials: 'include', signal: stop.signal, headers }
  const answer = send(requireBase(path), init).then(
    (response) => (isAnswer(response) ? response : null),
    () => null
  )
  return { answer, stop }
}

/** Like `fetch` for reading, but takes over the answer of `requestEarly` once. */
export async function read(path: string, init?: RequestInit): Promise<Response> {
  const early = answers.get(path)
  answers.delete(path)
  if (early && performance.now() - early.at < MAX_AGE_MS) {
    const abort = () => early.stop.abort()
    // Not taken off again: the body still arrives after the answer.
    init?.signal?.addEventListener('abort', abort, { once: true })
    // An error may be over by now, for example after the login.
    const response = await early.answer
    if (response) return response
  }
  return send(requireBase(path), { credentials: 'include', ...init })
}
