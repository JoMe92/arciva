import { callNative } from './native'

export type BackupAlbum = {
  id: string
  name: string
  photos: number
  chosen: boolean
  rule?: string
}

/** Why the backup waits for the user, or the message of the server. */
export type BackupProblem =
  | 'not-permitted'
  | 'other-account'
  | 'signed-out'
  | 'other-server'
  | 'no-connection'
  | (string & {})

/** Why the photos of a rule wait. A newer app may have more reasons. */
export type WaitsFor =
  | 'wifi'
  | 'server'
  | 'permission'
  | 'other-account'
  | 'signed-out'
  | 'other-server'
  | 'month'
  | 'not-connected'
  | (string & {})

/** Which albums go into which project. See openspec/changes/phone-photos/contract.md. */
export type RuleChoice = {
  albums: string[]
  /** Without one, the rule only backs up. */
  project: string | null
  /** The app creates the project with it if the server does not have it. */
  title: string | null
  mobileData: boolean
  /** Photos that came to the phone before are left out. In milliseconds. */
  from: number | null
}

export type BackupRule = RuleChoice & {
  id: string
  photos: number
  done: number
  waiting: number
  waitingBytes: number
  failed: { name: string; reason: string }[]
  leftOut: number
  /** When the last photo arrived, in milliseconds. 0 if none has. */
  lastAt: number
  waitsFor: WaitsFor | null
  projectGone: boolean
}

export type BackupStatus = {
  enabled: boolean
  /** Whose rules these are. Null until somebody has confirmed them. Missing in an older app. */
  account?: string | null
  mobileData: boolean
  /** Whether the app may read the photos of the phone. Without it, the rest is missing. */
  permitted: boolean
  problem?: BackupProblem | null
  /** When everything was on the server, in milliseconds. 0 if it never was. */
  completedAt: number
  albums?: BackupAlbum[]
  /** In the chosen albums. */
  photos?: number
  done?: number
  failed?: { name: string; reason: string }[]
  running?: boolean
  sending?: { name: string; sent: number; size: number }
  /** Missing if the app knows no rules, such as the one for iPhone. */
  rules?: BackupRule[]
  /** Photos of the phone that no rule covers. */
  uncovered?: number
  tooLarge?: { name: string; size: number }[]
  limitBytes?: number
}

export type BackupChange = { enabled?: boolean; mobileData?: boolean; albums?: string[] }

const call = (method: string, options: object = {}) =>
  callNative<BackupStatus>('ArcivaBackup', method, options)

export const BACKUP_KEY = ['phone-backup']
export const fetchBackup = () => call('status')
export const allowBackup = () => call('allow')
export const changeBackup = (change: BackupChange) => call('change', change)
export const runBackup = (rule?: string) => call('run', rule ? { rule } : {})
/** Without an ID, it is a new rule. */
export const saveRule = (rule: RuleChoice & { id?: string; projectExists?: boolean }) =>
  call('saveRule', rule)
/**
 * Makes a rule. Its first backup starts at once as a transfer that the user watches, for which
 * Android gives more time than for the usual runs.
 */
export async function addRule(rule: Parameters<typeof saveRule>[0], before: BackupRule[]) {
  const saved = await saveRule(rule)
  const added = saved.rules?.find(({ id }) => !before.some((one) => one.id === id))
  // Without the transfer, the usual runs send the photos.
  return added?.waiting ? runBackup(added.id).catch(() => saved) : saved
}
export const removeRule = (id: string) => call('removeRule', { id })
/** Starts the rules on another server or for another account. */
export const confirmRules = () => call('confirmRules')
/** The picker of Android. The files wait in the queue of the backup. */
export const pickForBackup = (choice: Pick<RuleChoice, 'project' | 'title' | 'mobileData'>) =>
  callNative<{ files: number }>('ArcivaBackup', 'pick', choice)
