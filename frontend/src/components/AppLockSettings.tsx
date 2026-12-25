import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { callNative, hasPlugin } from '../shared/native'
import { t } from '../shared/i18n'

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
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('App lock')}</h3>
      <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
        {t('Lock Arciva on this phone')}
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={change.isPending ? change.variables : data.enabled}
          disabled={!data.possible || change.isPending}
          onChange={(event) => change.mutate(event.target.checked)}
        />
      </label>
      <p className="field-hint">
        {data.possible
          ? t(
              'Arciva asks for your fingerprint, face or the code of this phone when you open it, and when you were away for a minute. The overview of open apps does not show your photos.'
            )
          : t('Set up a screen lock in the settings of this phone first.')}
      </p>
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
    </section>
  )
}
