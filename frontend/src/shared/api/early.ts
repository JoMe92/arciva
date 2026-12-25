import { requireBase } from './base'
import { send } from './send'

/** Later the answer may be outdated. */
const MAX_AGE_MS = 10_000

type Early = { answer: Promise<Response | null>; at: number; stop: AbortController }

const answers = new Map<string, Early>()

/** Requests data before the page that needs it is ready. Other answers are asked for again. */
export function requestEarly(path: string, isAnswer = (response: Response) => response.ok) {
  const stop = new AbortController()
  const init: RequestInit = { credentials: 'include', signal: stop.signal }
  const answer = send(requireBase(path), init).then(
    (response) => (isAnswer(response) ? response : null),
    () => null
  )
  answers.set(path, { answer, at: performance.now(), stop })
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
