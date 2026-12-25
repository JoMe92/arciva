import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import {
  changeUpdateCheck,
  fetchUpdateCheck,
  OWNER_QUESTIONS_KEY,
  UPDATE_CHECK_KEY,
} from '../shared/api/settings'
import { rich, t } from '../shared/i18n'

/** Tells the owner of the server about new versions, which often close security holes. */
export default function UpdateSettings() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const isOwner = Boolean(user?.is_owner)
  const { data } = useQuery({
    queryKey: UPDATE_CHECK_KEY,
    queryFn: fetchUpdateCheck,
    enabled: isOwner,
  })
  const change = useMutation({
    mutationFn: changeUpdateCheck,
    onSuccess: (state) => {
      queryClient.setQueryData(UPDATE_CHECK_KEY, state)
      // Then nobody has to ask any more.
      return queryClient.invalidateQueries({ queryKey: OWNER_QUESTIONS_KEY })
    },
  })
  if (!isOwner) return null
  const enabled = change.isPending ? change.variables : (data?.enabled ?? false)
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('Updates')}</h3>
      <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
        {t('Look for new versions')}
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={enabled}
          disabled={!data || change.isPending}
          onChange={(event) => change.mutate(event.target.checked)}
        />
      </label>
      <p className="field-hint">
        {t(
          'Asks GitHub once a day. GitHub then sees the internet address of this server, and nothing else.'
        )}
      </p>
      {enabled && data?.version && data.url ? (
        <p className="message message--warning">
          {rich(
            'Version {version} is available. <0>What is new</0>',
            [<a href={data.url} target="_blank" rel="noopener noreferrer" className="underline" />],
            { version: data.version }
          )}
        </p>
      ) : null}
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
    </section>
  )
}
