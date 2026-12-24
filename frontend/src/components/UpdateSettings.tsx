import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import { changeUpdateCheck, fetchUpdateCheck } from '../shared/api/settings'

const KEY = ['update-check']

/** Tells the owner of the server about new versions, which often close security holes. */
export default function UpdateSettings() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const isOwner = Boolean(user?.is_owner)
  const { data } = useQuery({ queryKey: KEY, queryFn: fetchUpdateCheck, enabled: isOwner })
  const change = useMutation({
    mutationFn: changeUpdateCheck,
    onSuccess: (state) => queryClient.setQueryData(KEY, state),
  })
  if (!isOwner) return null
  const enabled = change.isPending ? change.variables : (data?.enabled ?? false)
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">Updates</h3>
      <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
        Look for new versions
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
        Asks GitHub once a day. GitHub then sees the internet address of this server, and nothing
        else.
      </p>
      {enabled && data?.version && data.url ? (
        <p className="message message--warning">
          Version {data.version} is available.{' '}
          <a href={data.url} target="_blank" rel="noopener noreferrer" className="underline">
            What is new
          </a>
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
