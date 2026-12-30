import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  allowBackup,
  BACKUP_KEY,
  backupFor,
  fetchBackup,
  runBackup,
  saveRule,
  withRule,
  type BackupStatus,
  type RuleToSave,
} from '../../shared/backup'
import { isProjectOnServer, lookAtGallery } from '../../shared/library'
import { hasPlugin } from '../../shared/native'
import { fetchPhonePhotos, PHONE_KEY } from '../../shared/phone'
import { useAuth } from '../auth/AuthContext'

/**
 * The state of the backup, as far as this account may see it. Only the app for phones has it.
 * Without `watch`, it is asked once and not again and again.
 */
export function useBackup(enabled = true, watch = true) {
  const { user } = useAuth()
  const query = useQuery({
    queryKey: BACKUP_KEY,
    queryFn: fetchBackup,
    enabled: enabled && hasPlugin('ArcivaBackup'),
    refetchInterval: ({ state }) => (!watch ? false : state.data?.running ? 2_000 : 10_000),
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
/** With `isBrief`, the answer lacks what the app has to count first, and it is asked for afterwards. */
export function useBackupChange({ isBrief = false } = {}) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (action: () => Promise<BackupStatus>) => action(),
    onSuccess: (status) => {
      queryClient.setQueryData(BACKUP_KEY, status)
      if (isBrief) void queryClient.invalidateQueries({ queryKey: BACKUP_KEY })
      // Other photos may wait now, and for another reason.
      void queryClient.invalidateQueries({ queryKey: PHONE_KEY })
      void lookAtGallery()
    },
  })
}

/** Saves a rule. The app counts its photos afterwards, which takes seconds with a large gallery. */
export function useSaveRule(refused: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (rule: RuleToSave) => {
      // One that was made without a connection. Told that it exists, the backup would believe that
      // somebody has deleted it.
      const projectExists =
        rule.projectExists && rule.project
          ? await isProjectOnServer(rule.project)
          : rule.projectExists
      return saveRule({ ...rule, projectExists }, refused)
    },
    onSuccess: async ({ id }, rule) => {
      // An answer from before would show the old rules again.
      await queryClient.cancelQueries({ queryKey: BACKUP_KEY })
      queryClient.setQueryData<BackupStatus>(
        BACKUP_KEY,
        (status) => status && withRule(status, rule, id)
      )
      // The first backup of a new rule starts at once as a transfer that the user watches, for
      // which Android gives more time. Without the transfer, the usual runs send the photos.
      const started = rule.id ? Promise.resolve() : runBackup(id).catch(() => {})
      void started.then(() =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: BACKUP_KEY }),
          queryClient.invalidateQueries({ queryKey: PHONE_KEY }),
          // Also without Wi-Fi, the photos of the rule are in the lists at once.
          lookAtGallery(),
        ])
      )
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
