import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import {
  changeUpdateCheck,
  fetchUpdateCheck,
  OWNER_QUESTIONS_KEY,
  UPDATE_CHECK_KEY,
} from '../shared/api/settings'
import { rich, t } from '../shared/i18n'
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
      // Then nobody has to ask any more.
      return queryClient.invalidateQueries({ queryKey: OWNER_QUESTIONS_KEY })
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
        disabled={!data || change.isPending}
        onChange={(wanted) => change.mutate(wanted)}
      />
      {enabled && data?.version && data.url ? (
        // News, not a warning: nothing is wrong with the version that runs.
        <p role="status" className="message">
          {rich(
            'Version {version} is available. <0>What is new</0>',
            [<a href={data.url} target="_blank" rel="noopener noreferrer" className="underline" />],
            { version: data.version }
          )}
        </p>
      ) : null}
    </Section>
  )
}
