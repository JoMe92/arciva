import { LOCALE } from '../../shared/language'

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** When the plan allows more, as a sentence. Empty if nobody knows or it is over. */
export function resetSentence(resetsAt: string | null | undefined, now = new Date()): string {
  const reset = new Date(resetsAt ?? NaN)
  if (!(reset > now)) return ''
  const time = reset.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })
  if (isSameDay(reset, now)) return `It ends at ${time}.`
  const day = reset.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })
  return `It ends on ${day}, at ${time}.`
}

/** Why something waits or failed, with the end of the limit if it is known. */
export const withReset = (problem: string | null, resetsAt: string | null | undefined) =>
  [problem, resetSentence(resetsAt)].filter(Boolean).join(' ')
