import type { Helper, HelperState, Helping, WorkKind } from '../../shared/api/helpers'
import type { StorageState } from '../../shared/api/homeStorage'
import { formatTime } from '../auth/formatTime'
import { t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'
import { countPhotos } from '../../shared/countPhotos'

export const KINDS: Record<WorkKind, { name: string; hint: string }> = {
  develop: {
    name: t('Develop RAW photos'),
    hint: t('After an import, the picture of the camera is replaced by the developed photo.'),
  },
  recognize: {
    name: t('Recognise people and things'),
    hint: t('Only for accounts that have turned it on.'),
  },
  render: {
    name: t('Export photos'),
    hint: t('The server puts the finished photos together.'),
  },
  combine: {
    name: t('Make films and merge photos'),
    hint: t('Each film, HDR photo or panorama is one piece of work.'),
  },
}

/** How much the state asks for: none, attention, or that all is well. */
export type Tone = 'good' | 'quiet' | 'warning'

/** The storage at home, on its card and in the overview. */
export const STORAGE_STATES: Record<StorageState, { word: string; tone: Tone; hint?: string }> = {
  unconfirmed: {
    word: t('Waits for you'),
    tone: 'warning',
    hint: t('It gets nothing until you have compared the words.'),
  },
  connected: { word: t('Connected'), tone: 'good' },
  away: { word: t('Not there'), tone: 'warning' },
  drive_gone: {
    word: t('Drive is missing'),
    tone: 'warning',
    hint: t('The program runs at home, but its folder is empty or cannot be written to.'),
  },
  taken_over: {
    word: t('Used by another server'),
    tone: 'warning',
    hint: t(
      'Another Arciva has taken over the folder. It accepts nothing from this server any more.'
    ),
  },
  full: {
    word: t('Full'),
    tone: 'warning',
    hint: t('There is too little free space at home. New photos stay on this server.'),
  },
  stopped: { word: t('Off'), tone: 'quiet' },
}

const STATES: Record<HelperState, { word: string; tone: Tone }> = {
  working: { word: t('Working'), tone: 'good' },
  ready: { word: t('Ready'), tone: 'good' },
  paused: { word: t('Paused'), tone: 'quiet' },
  resting: { word: t('Resting'), tone: 'warning' },
  outdated: { word: t('Needs an update'), tone: 'warning' },
  away: { word: t('Not there'), tone: 'quiet' },
}
export const stateOf = (state: HelperState) => STATES[state]

/** One sentence that says what the state means, and what helps. */
export function explain(helper: Helper, serverVersion: string): string | null {
  switch (helper.state) {
    case 'away':
      return helper.last_seen_at
        ? t('Last seen {value}. It goes on as soon as it is there again.', {
            value: formatTime(helper.last_seen_at),
          })
        : t('It is off, or Arciva does not run there. It goes on as soon as it is there again.')
    case 'outdated':
      return helper.version === serverVersion
        ? t('Its program was built differently. Install the same package of Arciva there.')
        : t(
            'It has version {version}, but this server has {serverVersion}. Install the same version there. Until then it gets no photos.',
            { version: helper.version, serverVersion }
          )
    case 'resting': {
      const next = helper.work.flatMap(({ rests_until }) => rests_until ?? []).sort()[0]
      return next
        ? t('Several photos failed one after the other. It gets a new chance at {next}.', {
            next: formatTime(next),
          })
        : t('Several photos failed one after the other. It gets a new chance soon.')
    }
    default:
      return null
  }
}

const SYSTEMS: Record<string, string> = { win32: t('Windows'), darwin: 'macOS', linux: t('Linux') }
export const systemName = (system: string | null) => (system ? (SYSTEMS[system] ?? system) : null)

export const photos = (count: number) => countPhotos(count)

/** A film is not a photo. */
export const pieces = (count: number, kind: WorkKind) =>
  kind === 'combine' ? count.toLocaleString(LOCALE) : photos(count)

export function timeLeft(seconds: number): string {
  if (seconds < 90) return t('about a minute left')
  const minutes = Math.round(seconds / 60)
  if (minutes < 90) return t('about {minutes} minutes left', { minutes })
  return t('about {value} hours left', { value: Math.round(minutes / 60) })
}

export const HELPING_STATES: Record<
  NonNullable<Helping['state']>,
  { word: string; tone: Tone; hint?: string }
> = {
  connecting: { word: t('Connecting…'), tone: 'quiet' },
  ready: { word: t('Ready'), tone: 'good', hint: t('There is nothing to do at the moment.') },
  working: { word: t('Working'), tone: 'good' },
  paused: { word: t('Paused'), tone: 'quiet', hint: t('Somebody has paused this computer there.') },
  resting: {
    word: t('Resting'),
    tone: 'warning',
    hint: t('Several photos failed one after the other. It goes on soon.'),
  },
  outdated: { word: t('Needs an update'), tone: 'warning' },
  unreachable: {
    word: t('Not connected'),
    tone: 'warning',
    hint: t('The other Arciva does not answer. This computer keeps trying.'),
  },
  foreign: {
    word: t('Not connected'),
    tone: 'warning',
    hint: t(
      'Another server answers at this address. If yours was set up anew, end the connection and connect again.'
    ),
  },
  removed: { word: t('Removed'), tone: 'warning' },
  stopped: { word: t('Off'), tone: 'quiet' },
  paused_here: { word: t('Paused'), tone: 'quiet', hint: t('Paused on this computer.') },
  off_hours: {
    word: t('Waiting'),
    tone: 'quiet',
    hint: t('It is not one of the hours at which this computer helps.'),
  },
}
