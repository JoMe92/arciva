import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import Loading from '../components/Loading'
import PageTitle from '../components/PageTitle'
import { useAuth } from '../features/auth/AuthContext'
import LoggedIn from '../features/auth/Devices'
import BackupCard from '../features/devices/BackupCard'
import ConnectDialog from '../features/devices/ConnectDialog'
import DeviceMap from '../features/devices/DeviceMap'
import HelpAnother from '../features/devices/HelpAnother'
import HelperCard from '../features/devices/HelperCard'
import HomeStorage from '../features/devices/HomeStorage'
import WorkList from '../features/devices/WorkList'
import { fetchHelpers, HELPERS_KEY } from '../shared/api/helpers'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { t } from '../shared/i18n'

/** What the owner of the server sees: who works for it, and on what. */
function OfTheServer() {
  const [connecting, setConnecting] = useState(false)
  const { data, error, refetch } = useQuery({
    queryKey: HELPERS_KEY,
    queryFn: fetchHelpers,
    refetchInterval: 3_000,
  })
  if (!data) {
    return error ? (
      <div className="space-y-2">
        <p role="alert" className="message message--danger">
          {t('Could not load the devices. {message}', { message: error.message })}
        </p>
        <button type="button" className="btn btn--secondary" onClick={() => void refetch()}>
          {t('Try again')}
        </button>
      </div>
    ) : (
      <Loading>{t('Loading the devices…')}</Loading>
    )
  }
  return (
    <>
      <DeviceMap data={data} />
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-title2">{t('Computers that help')}</h2>
          <button type="button" className="btn btn--primary" onClick={() => setConnecting(true)}>
            {t('Connect a computer')}
          </button>
        </div>
        {data.helpers.length ? (
          <ul className="grid items-start gap-3 lg:grid-cols-2">
            {data.helpers.map((helper) => (
              <HelperCard key={helper.id} helper={helper} serverVersion={data.version} />
            ))}
          </ul>
        ) : (
          <p className="rounded-card border border-border bg-surface p-4 text-body text-text-muted">
            {t(
              'None yet. Developing RAW photos and recognising people takes long on a small server. A computer with more power does that several times faster, whenever it is on.'
            )}
          </p>
        )}
      </section>
      <WorkList data={data} />
      <HomeStorage />
      <BackupCard />
      {connecting ? (
        <ConnectDialog
          helpers={data.helpers}
          version={data.version}
          onClose={() => setConnecting(false)}
        />
      ) : null}
    </>
  )
}

export default function Devices() {
  const { compact } = useCompactLayout()
  const { user } = useAuth()
  const invited = new URLSearchParams(useLocation().hash.slice(1)).has('connect')
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Devices')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex flex-col gap-8">
          <PageTitle>{t('Devices')}</PageTitle>
          {invited ? (
            <p role="status" className="message">
              {t(
                'This link connects a computer. Paste it into the desktop application of Arciva there, under Settings → Devices → Help another Arciva.'
              )}
            </p>
          ) : null}
          {user?.is_owner ? (
            <>
              <OfTheServer />
              <HelpAnother />
            </>
          ) : null}
          <section className="space-y-3">
            <h2 className="text-title2">{t('Phones and browsers')}</h2>
            <LoggedIn titled={false} />
          </section>
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
