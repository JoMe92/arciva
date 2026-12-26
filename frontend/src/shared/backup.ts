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
  /** Whose backup it is, if it is on. Null if it is off for this account. Missing in an older app. */
  account?: string | null
  /** Somebody else backs up this phone. Turning the backup on takes their place. */
  othersBackup?: boolean
  /** The rules are only the albums of somebody else. The first own rule turns the backup on. */
  offer?: boolean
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

/**
 * What this account may see of the backup. Several people may use one phone, and the albums belong
 * to all of them, but nobody hears where somebody else sends the photos and what has arrived. A
 * newer app only says what is meant for this account. An older one does not, so the interface
 * leaves it out unless `owner` is this account. All of the interface goes through here.
 */
export function backupFor(
  status: BackupStatus,
  user: string | undefined,
  /** Whose backup it is, as an older app says it with the photos. Undefined if it says nothing. */
  owner?: string
): BackupStatus {
  const whose = status.account === undefined ? owner : status.account
  // Off for this account. The app has already left out what is not for it.
  if (status.account === null) return status
  if (user && whose === user) return status
  // An older app that is off says nothing about anybody, except for what was before.
  const others = status.enabled && Boolean(whose)
  return {
    enabled: others ? false : status.enabled,
    othersBackup: others,
    account: status.account,
    mobileData: status.mobileData,
    permitted: status.permitted,
    completedAt: 0,
    // It is about the phone, and nobody else can solve it.
    problem: status.problem === 'not-permitted' ? status.problem : null,
    albums: status.albums?.map(({ id, name, photos, chosen }) => ({ id, name, photos, chosen })),
    rules: status.rules && [],
  }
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
