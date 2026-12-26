import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { callNative, hasPlugin } from '../shared/native'
import { t } from '../shared/i18n'
import Section from './Section'
import SwitchRow from './SwitchRow'

type LockStatus = {
  /** Whether the phone has a screen lock, whose fingerprint, face or code opens the app. */
  possible: boolean
  enabled: boolean
}

const KEY = ['app-lock']
const call = (method: string, options: object = {}) =>
  callNative<LockStatus>('ArcivaLock', method, options)

/** The lock of the app. Only the app for phones has it. */
export default function AppLockSettings() {
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: () => call('status'),
    enabled: hasPlugin('ArcivaLock'),
    // The user may come back from the settings of the phone.
    refetchOnWindowFocus: 'always',
  })
  const change = useMutation({
    mutationFn: (enabled: boolean) => call('change', { enabled }),
    onSuccess: (status) => queryClient.setQueryData(KEY, status),
  })
  if (!data) return null

  return (
    <Section
      title={t('App lock')}
      hint={t(
        'Arciva asks for your fingerprint, face or the code of this phone when you open it, and when you were away for a minute. The overview of open apps does not show your photos.'
      )}
    >
      <SwitchRow
        label={t('Lock Arciva on this phone')}
        hint={
          data.possible ? null : t('Set up a screen lock in the settings of this phone first.')
        }
        error={change.error?.message}
        checked={(change.isPending ? change.variables : data.enabled) ?? false}
        disabled={!data.possible || change.isPending}
        onChange={(enabled) => change.mutate(enabled)}
      />
    </Section>
  )
}
