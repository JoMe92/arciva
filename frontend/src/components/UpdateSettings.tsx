import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import {
  ANDROID_UPDATE_KEY,
  changeUpdateCheck,
  checkNow,
  fetchUpdateCheck,
  OWNER_QUESTIONS_KEY,
  UPDATE_CHECK_KEY,
} from '../shared/api/settings'
import { rich, t } from '../shared/i18n'
import UpdateAction from './UpdateAction'
import Section from './Section'
import SwitchRow from './SwitchRow'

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
      void queryClient.invalidateQueries({ queryKey: ANDROID_UPDATE_KEY })
      // Then nobody has to ask any more.
      return queryClient.invalidateQueries({ queryKey: OWNER_QUESTIONS_KEY })
    },
  })
  const check = useMutation({
    mutationFn: checkNow,
    onSuccess: (state) => {
      queryClient.setQueryData(UPDATE_CHECK_KEY, state)
      void queryClient.invalidateQueries({ queryKey: ANDROID_UPDATE_KEY })
    },
  })
  if (!isOwner) return null
  const enabled = change.isPending ? change.variables : (data?.enabled ?? false)
  return (
    <Section
      title={t('Updates')}
      hint={t(
        'Asks GitHub once a day. GitHub then sees the internet address of this server, and nothing else.'
      )}
    >
      <SwitchRow
        label={t('Look for new versions')}
        error={change.error?.message}
        checked={enabled ?? false}
        disabled={!data || change.isPending || check.isPending}
        onChange={(wanted) => change.mutate(wanted)}
      />
      {enabled && data?.enabled ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn--secondary btn--compact"
            onClick={() => check.mutate()}
            disabled={check.isPending}
          >
            {check.isPending ? t('Checking for updates…') : t('Check now')}
          </button>
          {check.error ? (
            <p role="alert" className="field-error">
              {check.error.message}
            </p>
          ) : null}
          {!check.isPending && !data.failed && !data.version && !check.error ? (
            <p role="status" className="field-hint">
              {data.pending ? t('The new package is not ready yet.') : t('Arciva is up to date.')}
            </p>
          ) : null}
        </div>
      ) : null}
      {enabled && data?.failed ? (
        <p role="status" className="message">
          {t('Arciva could not check for updates. It will try again later.')}
        </p>
      ) : null}
      {enabled && data?.version && data.url ? (
        // News, not a warning: nothing is wrong with the version that runs.
        <div className="space-y-2">
          <p role="status" className="message">
            {rich(
              'Version {version} is available. <0>What is new</0>',
              [
                <a
                  href={data.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                />,
              ],
              { version: data.version }
            )}
          </p>
          <UpdateAction offer={data} />
        </div>
      ) : null}
    </Section>
  )
}
