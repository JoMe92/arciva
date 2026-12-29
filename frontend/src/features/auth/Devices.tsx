import { useEffect, useRef } from 'react'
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
import { useTopDialog } from '../../shared/openDialogs'
import List, { ListRow } from '../../components/List'
import Section from '../../components/Section'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'

/** The server writes "Firefox on Windows", or what it knows of it. */
function nameOf(device: string) {
  const [browser, system] = device.split(' on ')
  return system ? t('{browser} on {system}', { browser, system }) : fromServer(device)
}

/** Where the account is logged in. */
export default function Devices({ titled = true }: { titled?: boolean }) {
  const queryClient = useQueryClient()
  const { user, noteChange } = useAuth()
  const { data, error, refetch, isFetchedAfterMount, fetchStatus, isPending, isFetching } = useQuery({
    queryKey: DEVICES_KEY,
    queryFn: fetchDevices,
    refetchOnMount: 'always',
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: DEVICES_KEY })
  const one = useMutation({ mutationFn: logOutDevice, onSettled: refresh })
  const others = useMutation({ mutationFn: logOutOthers, onSettled: refresh })
  const { mutate: seen, error: seenError } = useMutation({
    mutationFn: (ids: string[]) => devicesSeen(ids),
    onSuccess: (_, ids) => {
      // The list keeps its marks. Only the notice that matched it goes away.
      if (user?.new_devices === ids.length) noteChange({ new_devices: 0 })
    },
  })
  const problem = one.error ?? others.error ?? seenError

  // Settings and the server page load the list even when it is below the fold.
  const marks = useRef(new Map<string, HTMLSpanElement>())
  const dialog = useTopDialog()
  const count = user?.new_devices
  const ready =
    isFetchedAfterMount && fetchStatus === 'idle' && !error && !user?.login_changes?.length
  useEffect(() => {
    if (!ready || !count || typeof IntersectionObserver === 'undefined') return
    const ids = [...marks.current.keys()]
    if (ids.length !== count) return
    const waiting = new Set<Element>(marks.current.values())
    const observer = new IntersectionObserver(
      (entries) => {
        if (document.hidden || !waiting.size) return
        for (const { target, isIntersecting, intersectionRatio } of entries) {
          if (isIntersecting && intersectionRatio === 1 && target.isConnected)
            waiting.delete(target)
        }
        if (waiting.size) return
        observer.disconnect()
        seen(ids)
      },
      { threshold: 1 }
    )
    const watch = () => {
      observer.disconnect()
      if (document.hidden) return
      for (const mark of waiting) {
        if (!dialog || dialog.panel.current?.contains(mark)) observer.observe(mark)
      }
    }
    watch()
    document.addEventListener('visibilitychange', watch)
    return () => {
      waiting.clear()
      observer.disconnect()
      document.removeEventListener('visibilitychange', watch)
    }
  }, [ready, count, data, dialog, seen])

  const hint = t(
    'Your account is logged in on these devices. If you do not know one, log it out and change your password.'
  )
  const content = (
    <>
      {isPending ? (
        <Loading>{t('Loading the phones and browsers…')}</Loading>
      ) : error ? (
        <LoadFailed onRetry={refetch} busy={isFetching}>
          {t('Could not load the phones and browsers. {message}', { message: error.message })}
        </LoadFailed>
      ) : null}
      <List label={t('Phones and browsers')}>
        {data?.map((device) => (
          <ListRow
            key={device.id}
            title={nameOf(device.name)}
            badges={device.new ? (
              <span
                className="badge badge--news"
                ref={(mark) => {
                  if (mark) marks.current.set(device.id, mark)
                  else marks.current.delete(device.id)
                }}
              >
                {t('New')}
              </span>
            ) : null}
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
