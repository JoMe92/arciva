import Loading from '../../components/Loading'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SecurityEvent } from '../../shared/api/auth'
import { formatTime } from './formatTime'
import { t } from '../../shared/i18n'
import Disclosure from '../../components/Disclosure'
import List, { ListRow } from '../../components/List'
import LoadFailed from '../../components/LoadFailed'

const NAMES: Record<string, string> = {
  server_set_up: t('Server set up'),
  login: t('Logged in'),
  wrong_password: t('Wrong password'),
  wrong_code: t('Wrong code of the second factor'),
  recovery_code_used: t('Logged in with a recovery code'),
  password_changed: t('Password changed'),
  password_reset: t('Password set by the owner'),
  devices_logged_out: t('Devices logged out'),
  second_factor_on: t('Second factor turned on'),
  second_factor_off: t('Second factor turned off'),
  account_created: t('Account added'),
  account_locked: t('Account locked'),
  account_unlocked: t('Account unlocked'),
  account_deleted: t('Account deleted'),
  helper_connected: t('Computer connected as a helper'),
  helper_removed: t('Helper removed'),
  storage_connected: t('Storage at home connected'),
  storage_stopped: t('Storage at home disconnected there'),
  storage_removed: t('Storage at home removed'),
  storage_only_home: t('Originals are kept only at home'),
  storage_also_here: t('Originals are kept on the server again'),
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
  const { data, error, refetch } = useQuery({
    queryKey: ['auth', 'events', everybody],
    queryFn: load,
    enabled: open,
    staleTime: 0,
  })
  return (
    <Disclosure title={title} onToggle={setOpen}>
      {!open ? null : error ? (
        <LoadFailed onRetry={refetch}>{error.message}</LoadFailed>
      ) : !data ? (
        <Loading>{t('Loading the activity…')}</Loading>
      ) : (
        <List label={title} bare scrolls empty={t('Nothing in the last 180 days.')}>
          {data.map((event, index) => (
            <ListRow
              key={index}
              title={(NAMES[event.kind] ?? event.kind) + (event.detail ? `: ${event.detail}` : '')}
              detail={[
                formatTime(event.created_at),
                everybody ? (event.email ?? t('Unknown account')) : null,
                event.device,
                event.ip_address,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          ))}
        </List>
      )}
    </Disclosure>
  )
}
