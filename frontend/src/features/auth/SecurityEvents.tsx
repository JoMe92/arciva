import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SecurityEvent } from '../../shared/api/auth'
import { formatTime } from './formatTime'

const NAMES: Record<string, string> = {
  server_set_up: 'Server set up',
  login: 'Logged in',
  wrong_password: 'Wrong password',
  wrong_code: 'Wrong code of the second factor',
  recovery_code_used: 'Logged in with a recovery code',
  password_changed: 'Password changed',
  password_reset: 'Password set by the owner',
  devices_logged_out: 'Devices logged out',
  second_factor_on: 'Second factor turned on',
  second_factor_off: 'Second factor turned off',
  account_created: 'Account added',
  account_locked: 'Account locked',
  account_unlocked: 'Account unlocked',
  account_deleted: 'Account deleted',
  helper_connected: 'Computer connected as a helper',
  helper_removed: 'Helper removed',
  storage_connected: 'Storage at home connected',
  storage_stopped: 'Storage at home disconnected there',
  storage_removed: 'Storage at home removed',
  storage_only_home: 'Originals are kept only at home',
  storage_also_here: 'Originals are kept on the server again',
}

/** What happened lately, for the question "was that me?". */
export default function SecurityEvents({
  title,
  load,
  everybody = false,
}: {
  title: string
  load: () => Promise<SecurityEvent[]>
  everybody?: boolean
}) {
  const [open, setOpen] = useState(false)
  const { data, error } = useQuery({
    queryKey: ['auth', 'events', everybody],
    queryFn: load,
    enabled: open,
    staleTime: 0,
  })
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer py-3 font-semibold">{title}</summary>
      {!open ? null : error ? (
        <p role="alert" className="field-error">
          {error.message}
        </p>
      ) : !data ? (
        <p role="status" className="field-hint">
          Loading…
        </p>
      ) : !data.length ? (
        <p className="field-hint">Nothing in the last 180 days.</p>
      ) : (
        <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-2xl border border-border">
          {data.map((event, index) => (
            <li key={index} className="px-4 py-2">
              <p className="break-words text-body">
                {NAMES[event.kind] ?? event.kind}
                {event.detail ? `: ${event.detail}` : ''}
              </p>
              <p className="field-hint break-words">
                {[
                  formatTime(event.created_at),
                  everybody ? (event.email ?? 'Unknown account') : null,
                  event.device,
                  event.ip_address,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
