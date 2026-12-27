import { fromServer, t } from '../../shared/i18n'
import { formatClock, formatWeekday } from '../../shared/format'

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** When the plan allows more, as a sentence. Empty if nobody knows or it is over. */
export function resetSentence(resetsAt: string | null | undefined, now = new Date()): string {
  const reset = new Date(resetsAt ?? NaN)
  if (!(reset > now)) return ''
  const time = formatClock(reset)
  if (isSameDay(reset, now)) return t('It ends at {time}.', { time })
  return t('It ends on {day}, at {time}.', { day: formatWeekday(reset), time })
}

/** Why something waits or failed, with the end of the limit if it is known. */
export const withReset = (problem: string | null, resetsAt: string | null | undefined) =>
  [problem && fromServer(problem), resetSentence(resetsAt)].filter(Boolean).join(' ')
