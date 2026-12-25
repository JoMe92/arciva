import { request } from './request'

export type Backup = {
  /** The last one that was read again and is complete. */
  made_at: string | null
  size: number | null
  photos: number | null
  folder: string | null
  /** Whether it would be lost together with the server. */
  same_disk: boolean | null
  running: boolean
  problem: string | null
  /** 0 if the owner has turned it off. */
  interval_hours: number
  late: boolean
}

export const BACKUP_KEY = ['backup']

export const fetchBackup = () => request<Backup>('/v1/backup')
export const backUpNow = () => request<Backup>('/v1/backup', { method: 'POST' })
