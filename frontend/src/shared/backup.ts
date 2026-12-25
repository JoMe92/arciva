import { callNative } from './native'

export type BackupAlbum = { id: string; name: string; photos: number; chosen: boolean }

/** Why the backup waits for the user, or the message of the server. */
export type BackupProblem =
  | 'not-permitted'
  | 'other-account'
  | 'signed-out'
  | 'other-server'
  | 'no-connection'
  | (string & {})

export type BackupStatus = {
  enabled: boolean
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
}

export type BackupChange = { enabled?: boolean; mobileData?: boolean; albums?: string[] }

const call = (method: string, options: object = {}) =>
  callNative<BackupStatus>('ArcivaBackup', method, options)

export const BACKUP_KEY = ['phone-backup']
export const fetchBackup = () => call('status')
export const allowBackup = () => call('allow')
export const changeBackup = (change: BackupChange) => call('change', change)
export const runBackup = () => call('run')
