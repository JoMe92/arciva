import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  DEVICES_KEY,
  devicesSeen,
  fetchDevices,
  logOutDevice,
  logOutOthers,
} from '../../shared/api/auth'
import { useAuth } from './AuthContext'
import { formatTime } from './formatTime'

/** Where the account is logged in. */
export default function Devices({ titled = true }: { titled?: boolean }) {
  const queryClient = useQueryClient()
  const { user, noteChange } = useAuth()
  const { data, error } = useQuery({ queryKey: DEVICES_KEY, queryFn: fetchDevices })
  const refresh = () => queryClient.invalidateQueries({ queryKey: DEVICES_KEY })
  const one = useMutation({ mutationFn: logOutDevice, onSettled: refresh })
  const others = useMutation({ mutationFn: logOutOthers, onSettled: refresh })
  const problem = one.error ?? others.error ?? error

  // Changes of the login are not in this list, so the notice stays for them.
  const unseen = Boolean(data && user?.new_devices && !user.login_changes?.length)
  useEffect(() => {
    if (!unseen) return
    // The list on the screen keeps its marks, only the notice goes.
    devicesSeen().then(
      () => noteChange({ new_devices: 0 }),
      () => undefined
    )
  }, [unseen, noteChange])

  return (
    <div className="space-y-3">
      {titled ? <h4 className="text-body font-semibold">Devices</h4> : null}
      <p className="field-hint">
        Your account is logged in on these devices. If you do not know one, log it out and change
        your password.
      </p>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {data?.map((device) => (
          <li key={device.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
            <div className="min-w-0 flex-1 basis-48">
              <p className="break-words text-body">
                {device.name} {device.new ? <span className="badge">New</span> : null}
              </p>
              <p className="field-hint">
                {device.current ? 'This device' : `Last used ${formatTime(device.last_seen_at)}`}
                {device.ip_address ? ` · ${device.ip_address}` : ''}
              </p>
            </div>
            {device.current ? null : (
              <button
                type="button"
                disabled={one.isPending}
                onClick={() => one.mutate(device.id)}
                aria-label={`Log out ${device.name}`}
                className="btn btn--danger-plain"
              >
                Log out
              </button>
            )}
          </li>
        ))}
      </ul>
      {(data?.length ?? 0) > 1 ? (
        <button
          type="button"
          disabled={others.isPending}
          onClick={() => others.mutate()}
          className="btn btn--secondary"
        >
          Log out all other devices
        </button>
      ) : null}
      {problem ? (
        <p role="alert" className="field-error">
          {problem.message}
        </p>
      ) : null}
    </div>
  )
}
