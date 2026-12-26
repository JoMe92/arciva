import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  allowBackup,
  BACKUP_KEY,
  backupFor,
  fetchBackup,
  type BackupStatus,
} from '../../shared/backup'
import { hasPlugin } from '../../shared/native'
import { fetchPhonePhotos, PHONE_KEY } from '../../shared/phone'
import { useAuth } from '../auth/AuthContext'

/** The state of the backup, as far as this account may see it. Only the app for phones has it. */
export function useBackup(enabled = true) {
  const { user } = useAuth()
  const query = useQuery({
    queryKey: BACKUP_KEY,
    queryFn: fetchBackup,
    enabled: enabled && hasPlugin('ArcivaBackup'),
    refetchInterval: ({ state }) => (state.data?.running ? 2_000 : 10_000),
  })
  const status = query.data
  // An older app only names the account together with the photos that wait.
  const { data: waiting, isLoading: asking } = useQuery({
    queryKey: PHONE_KEY,
    queryFn: fetchPhonePhotos,
    enabled: Boolean(status?.enabled) && status?.account === undefined && hasPlugin('ArcivaPhone'),
  })
  const data = useMemo(
    () => (asking ? undefined : status && backupFor(status, user?.id, waiting?.account)),
    [asking, status, user?.id, waiting?.account]
  )
  return { data, error: query.error, refetch: query.refetch }
}

/** Changes the backup and shows the state that the app answers with. */
export function useBackupChange() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (action: () => Promise<BackupStatus>) => action(),
    onSuccess: (status) => {
      queryClient.setQueryData(BACKUP_KEY, status)
      // Other photos may wait now, and for another reason.
      void queryClient.invalidateQueries({ queryKey: PHONE_KEY })
    },
  })
}

/** Asks for the photos of the phone first. `refused` says what to do if the user does not agree. */
export const withPermission =
  (action: () => Promise<BackupStatus>, refused: string) => async (): Promise<BackupStatus> => {
    const { permitted } = await allowBackup()
    if (!permitted) throw new Error(refused)
    return action()
  }
