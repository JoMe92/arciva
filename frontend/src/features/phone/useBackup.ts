import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { allowBackup, BACKUP_KEY, fetchBackup, type BackupStatus } from '../../shared/backup'
import { hasPlugin } from '../../shared/native'
import { PHONE_KEY } from '../../shared/phone'

/** The state of the backup. Only the app for phones has it. */
export const useBackup = (enabled = true) =>
  useQuery({
    queryKey: BACKUP_KEY,
    queryFn: fetchBackup,
    enabled: enabled && hasPlugin('ArcivaBackup'),
    refetchInterval: ({ state }) => (state.data?.running ? 2_000 : 10_000),
  })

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
