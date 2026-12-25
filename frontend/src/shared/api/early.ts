import { requireBase } from './base'
import { send } from './send'

/** Later the answer may be outdated. */
const MAX_AGE_MS = 10_000

const answers = new Map<string, { answer: Promise<Response | null>; at: number }>()

/** Requests data before the page that needs it is ready. Other answers are asked for again. */
export function requestEarly(path: string, isAnswer = (response: Response) => response.ok) {
  const answer = send(requireBase(path), { credentials: 'include' }).then(
    (response) => (isAnswer(response) ? response : null),
    () => null
  )
  answers.set(path, { answer, at: performance.now() })
}

/** Like `fetch` for reading, but takes over the answer of `requestEarly` once. */
export async function read(path: string, init?: RequestInit): Promise<Response> {
  const early = answers.get(path)
  answers.delete(path)
  if (early && performance.now() - early.at < MAX_AGE_MS) {
    // An error may be over by now, for example after the login.
    const response = await early.answer
    if (response) return response
  }
  return send(requireBase(path), { credentials: 'include', ...init })
}
