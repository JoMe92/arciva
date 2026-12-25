import type { Helper, HelperState, Helping, WorkKind } from '../../shared/api/helpers'
import { formatTime } from '../auth/formatTime'

export const KINDS: Record<WorkKind, { name: string; hint: string }> = {
  develop: {
    name: 'Develop RAW photos',
    hint: 'After an import, the picture of the camera is replaced by the developed photo.',
  },
  recognize: {
    name: 'Recognise people and things',
    hint: 'Only for accounts that have turned it on.',
  },
  render: {
    name: 'Export photos',
    hint: 'The server puts the finished photos together.',
  },
  combine: {
    name: 'Make films and merge photos',
    hint: 'Each film, HDR photo or panorama is one piece of work.',
  },
}

/** How much the state asks for: none, attention, or that all is well. */
export type Tone = 'good' | 'quiet' | 'warning'

const STATES: Record<HelperState, { word: string; tone: Tone }> = {
  working: { word: 'Working', tone: 'good' },
  ready: { word: 'Ready', tone: 'good' },
  paused: { word: 'Paused', tone: 'quiet' },
  resting: { word: 'Resting', tone: 'warning' },
  outdated: { word: 'Needs an update', tone: 'warning' },
  away: { word: 'Not there', tone: 'quiet' },
}
export const stateOf = (state: HelperState) => STATES[state]

/** One sentence that says what the state means, and what helps. */
export function explain(helper: Helper, serverVersion: string): string | null {
  switch (helper.state) {
    case 'away':
      return helper.last_seen_at
        ? `Last seen ${formatTime(helper.last_seen_at)}. It goes on as soon as it is there again.`
        : 'It is off, or Arciva does not run there. It goes on as soon as it is there again.'
    case 'outdated':
      return helper.version === serverVersion
        ? 'Its program was built differently. Install the same package of Arciva there.'
        : `It has version ${helper.version}, but this server has ${serverVersion}. Install the same version there. Until then it gets no photos.`
    case 'resting': {
      const next = helper.work.flatMap(({ rests_until }) => rests_until ?? []).sort()[0]
      return `Several photos failed one after the other. It gets a new chance ${
        next ? `at ${formatTime(next)}` : 'soon'
      }.`
    }
    default:
      return null
  }
}

const SYSTEMS: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }
export const systemName = (system: string | null) => (system ? (SYSTEMS[system] ?? system) : null)

export const photos = (count: number) =>
  count === 1 ? '1 photo' : `${count.toLocaleString('en')} photos`

/** A film is not a photo. */
export const pieces = (count: number, kind: WorkKind) =>
  kind === 'combine' ? count.toLocaleString('en') : photos(count)

export function timeLeft(seconds: number): string {
  if (seconds < 90) return 'about a minute left'
  const minutes = Math.round(seconds / 60)
  if (minutes < 90) return `about ${minutes} minutes left`
  return `about ${Math.round(minutes / 60)} hours left`
}

export const HELPING_STATES: Record<
  NonNullable<Helping['state']>,
  { word: string; tone: Tone; hint?: string }
> = {
  connecting: { word: 'Connecting…', tone: 'quiet' },
  ready: { word: 'Ready', tone: 'good', hint: 'There is nothing to do at the moment.' },
  working: { word: 'Working', tone: 'good' },
  paused: { word: 'Paused', tone: 'quiet', hint: 'Somebody has paused this computer there.' },
  resting: {
    word: 'Resting',
    tone: 'warning',
    hint: 'Several photos failed one after the other. It goes on soon.',
  },
  outdated: { word: 'Needs an update', tone: 'warning' },
  unreachable: {
    word: 'Not connected',
    tone: 'warning',
    hint: 'The other Arciva does not answer. This computer keeps trying.',
  },
  foreign: {
    word: 'Not connected',
    tone: 'warning',
    hint: 'Another server answers at this address. If yours was set up anew, end the connection and connect again.',
  },
  removed: { word: 'Removed', tone: 'warning' },
  stopped: { word: 'Off', tone: 'quiet' },
  paused_here: { word: 'Paused', tone: 'quiet', hint: 'Paused on this computer.' },
  off_hours: {
    word: 'Waiting',
    tone: 'quiet',
    hint: 'It is not one of the hours at which this computer helps.',
  },
}
