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
import { fromServer, t } from '../../shared/i18n'
import List, { ListRow } from '../../components/List'
import Section from '../../components/Section'
import LoadFailed from '../../components/LoadFailed'

/** The server writes "Firefox on Windows", or what it knows of it. */
function nameOf(device: string) {
  const [browser, system] = device.split(' on ')
  return system ? t('{browser} on {system}', { browser, system }) : fromServer(device)
}

/** Where the account is logged in. */
export default function Devices({ titled = true }: { titled?: boolean }) {
  const queryClient = useQueryClient()
  const { user, noteChange } = useAuth()
  const { data, error, refetch } = useQuery({ queryKey: DEVICES_KEY, queryFn: fetchDevices })
  const refresh = () => queryClient.invalidateQueries({ queryKey: DEVICES_KEY })
  const one = useMutation({ mutationFn: logOutDevice, onSettled: refresh })
  const others = useMutation({ mutationFn: logOutOthers, onSettled: refresh })
  const problem = one.error ?? others.error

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

  const hint = t(
    'Your account is logged in on these devices. If you do not know one, log it out and change your password.'
  )
  const content = (
    <>
      <List label={t('Phones and browsers')}>
        {data?.map((device) => (
          <ListRow
            key={device.id}
            title={nameOf(device.name)}
            badges={device.new ? <span className="badge badge--news">{t('New')}</span> : null}
            detail={
              (device.current
                ? t('This device')
                : t('Last used {value}', { value: formatTime(device.last_seen_at) })) +
              (device.ip_address ? ` · ${device.ip_address}` : '')
            }
            actions={
              device.current
                ? []
                : [
                    {
                      key: 'log-out',
                      label: t('Log out'),
                      ariaLabel: t('Log out {name}', { name: nameOf(device.name) }),
                      danger: true,
                      disabled: one.isPending,
                      onSelect: () => one.mutate(device.id),
                    },
                  ]
            }
          />
        ))}
      </List>
      {(data?.length ?? 0) > 1 ? (
        <button
          type="button"
          disabled={others.isPending}
          onClick={() => others.mutate()}
          className="btn btn--secondary"
        >
          {t('Log out all other devices')}
        </button>
      ) : null}
      {error ? <LoadFailed onRetry={refetch}>{error.message}</LoadFailed> : null}
      {problem ? (
        <p role="alert" className="field-error">
          {problem.message}
        </p>
      ) : null}
    </>
  )
  // A page or a dialog that is only about the devices has the title already.
  return titled ? (
    <Section title={t('Phones and browsers')} hint={hint}>
      {content}
    </Section>
  ) : (
    <div className="space-y-3">
      <p className="text-footnote text-text-muted">{hint}</p>
      {content}
    </div>
  )
}
