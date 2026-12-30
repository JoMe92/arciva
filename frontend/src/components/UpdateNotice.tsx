import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import { useImporting } from '../features/hub/importPhotos'
import {
  ANDROID_UPDATE_KEY,
  fetchAndroidUpdate,
  fetchUpdateCheck,
  UPDATE_CHECK_KEY,
} from '../shared/api/settings'
import { useOnNextPage } from '../shared/hooks/useOnNextPage'
import { t } from '../shared/i18n'
import { isNative, isApple, needsServer } from '../shared/native'
import { isInWindow } from '../shared/windowKey'
import { PageNotice } from './PageNotices'
import Section from './Section'
import UpdateAction from './UpdateAction'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const RELEASES = 'https://github.com/JoMe92/arciva/releases'

// A server keeps one daily answer across restarts. A failed check can be retried after an hour.
const schedule = { staleTime: HOUR, refetchInterval: HOUR, retry: false }

function useAndroidUpdate() {
  const connected = isNative() && !isApple() && !needsServer()
  const { data } = useQuery({
    ...schedule,
    queryKey: ANDROID_UPDATE_KEY,
    queryFn: fetchAndroidUpdate,
    enabled: connected,
  })
  return connected ? data : null
}

function AndroidDownload({ version }: { version: string }) {
  return (
    <a
      className="btn btn--secondary btn--compact"
      href={`${RELEASES}/download/v${version}/arciva-android.apk`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {t('Download for Android')}
    </a>
  )
}

export function AndroidUpdateSettings() {
  const version = useAndroidUpdate()
  if (!version) return null
  return (
    <Section
      title={t('Android update')}
      hint={t('Open the downloaded file and confirm the update in Android.')}
    >
      <p>{t('Arciva {version} is available for Android.', { version })}</p>
      <AndroidDownload version={version} />
    </Section>
  )
}

/** A reminder belongs to one release on this device. Settings always keeps the offer. */
function useReminder(id: string) {
  const key = `arciva:update:${id}`
  const [until, setUntil] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(key))
      return saved > Date.now() ? saved : 0
    } catch {
      return 0
    }
  })
  useEffect(() => {
    if (!until) return
    const timer = setTimeout(() => setUntil(0), Math.min(DAY, until - Date.now()))
    return () => clearTimeout(timer)
  }, [until])
  const later = () => {
    const next = Date.now() + DAY
    setUntil(next)
    try {
      localStorage.setItem(key, String(next))
    } catch {
      // Remember it for this visit.
    }
  }
  return { later, hidden: Boolean(until) }
}

export default function UpdateNotice() {
  const { user } = useAuth()
  const importing = useImporting()
  const owner = Boolean(user?.is_owner)
  const { data } = useQuery({
    ...schedule,
    queryKey: UPDATE_CHECK_KEY,
    queryFn: fetchUpdateCheck,
    enabled: owner,
  })
  const android = useAndroidUpdate()
  const offer = owner && data?.enabled && data.version && data.url ? data : null
  const show = useOnNextPage(!importing && Boolean(offer || android))
  if (!show) return null
  return (
    <>
      {offer && offer.version && offer.url && (
        <Reminder
          key={offer.version}
          id={`server:${user?.id}:${offer.version}`}
          title={
            isInWindow()
              ? t('Arciva {version} is available. Install it?', { version: offer.version })
              : t('Arciva {version} is available for the server.', { version: offer.version })
          }
          action={<UpdateAction offer={offer} />}
        >
          <a className="underline" href={offer.url} target="_blank" rel="noopener noreferrer">
            {t('What is new')}
          </a>
        </Reminder>
      )}
      {android && (
        <Reminder
          key={`android:${android}`}
          id={`android:${android}`}
          title={t('Arciva {version} is available for Android.', { version: android })}
          action={<AndroidDownload version={android} />}
        >
          {t('Open the downloaded file and confirm the update in Android.')}
        </Reminder>
      )}
    </>
  )
}

function Reminder({
  id,
  title,
  action,
  children,
}: {
  id: string
  title: string
  action: React.ReactNode
  children: React.ReactNode
}) {
  const { later, hidden } = useReminder(id)
  // A reminder that expires while somebody works also waits for a new page.
  const shown = useOnNextPage(!hidden)
  if (!shown) return null
  return (
    <PageNotice
      title={title}
      onClose={later}
      actions={
        <>
          <button type="button" className="btn btn--plain btn--compact" onClick={later}>
            {t('Later')}
          </button>
          {action}
        </>
      }
    >
      {children}
    </PageNotice>
  )
}
