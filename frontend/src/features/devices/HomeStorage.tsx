import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { fetchHomeStorage, HOME_KEY, keepOnlyAtHome } from '../../shared/api/homeStorage'
import ConnectStorageDialog from './ConnectStorageDialog'
import StorageCard from './StorageCard'
import { photos } from './words'
import { rich, t } from '../../shared/i18n'

/** A NAS at home that keeps the originals of a server somewhere else. */
export default function HomeStorage() {
  const queryClient = useQueryClient()
  const [connecting, setConnecting] = useState<{ replaces?: string } | null>(null)
  const [asking, setAsking] = useState(false)
  const { data, error } = useQuery({
    queryKey: HOME_KEY,
    queryFn: fetchHomeStorage,
    refetchInterval: 5_000,
  })
  const change = useMutation({
    mutationFn: (wanted: boolean) => keepOnlyAtHome(wanted),
    onSuccess: () => setAsking(false),
    onSettled: () => queryClient.invalidateQueries({ queryKey: HOME_KEY }),
  })
  const agents = data?.agents ?? []
  const main = agents.find(({ is_main, state }) => is_main && state !== 'unconfirmed')
  const onlyHome = change.isPending ? change.variables : (data?.only_at_home ?? false)
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-title2">{t('Storage at home')}</h2>
        {data ? (
          <button type="button" className="btn btn--secondary" onClick={() => setConnecting({})}>
            {agents.length ? t('Connect another') : t('Connect a storage')}
          </button>
        ) : null}
      </div>
      {!data ? (
        <p role={error ? 'alert' : 'status'} className={error ? 'field-error' : 'field-hint'}>
          {error
            ? t('Could not load the storage at home. {message}', { message: error.message })
            : t('Loading…')}
        </p>
      ) : agents.length ? (
        <ul className="grid items-start gap-3 lg:grid-cols-2">
          {agents.map((agent) => (
            <StorageCard
              key={agent.id}
              agent={agent}
              onReplace={() => setConnecting({ replaces: agent.id })}
            />
          ))}
        </ul>
      ) : (
        <p className="rounded-card border border-border bg-surface p-4 text-body text-text-muted">
          {t(
            'None. If this server runs at a provider, a NAS or computer at home can keep all originals and a backup. It calls this server, so nothing has to be opened at home.'
          )}
        </p>
      )}
      {data?.server_nearly_full ? (
        <p role="alert" className="message message--warning">
          {data.only_at_home
            ? t(
                'Less than a fifth of the disk of this server is free. Originals leave it as soon as they are at home.'
              )
            : t(
                'Less than a fifth of the disk of this server is free. Originals could be kept only at home.'
              )}
        </p>
      ) : null}
      {main ? (
        <label className="flex min-h-control cursor-pointer items-center justify-between gap-4 rounded-card border border-border bg-surface p-4 text-body">
          <span>
            {onlyHome
              ? rich(
                  'Keep originals only at home<0>They leave this server a day after they have arrived at home, and come back when somebody needs them.</0>',
                  [<span className="field-hint block" />]
                )
              : main.only_there
                ? rich(
                    'Keep originals only at home<0>{value} are on their way back to this server.</0>',
                    [<span className="field-hint block" />],
                    { value: photos(main.only_there) }
                  )
                : rich(
                    'Keep originals only at home<0>Now this server has them too. That is safer, but needs the space twice.</0>',
                    [<span className="field-hint block" />]
                  )}
          </span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            disabled={change.isPending}
            checked={onlyHome}
            onChange={(event) => (event.target.checked ? setAsking(true) : change.mutate(false))}
          />
        </label>
      ) : null}
      {change.error && !asking ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
      {asking ? (
        <ModalShell
          title={t('Keep originals only at home?')}
          onClose={() => setAsking(false)}
          onPrimary={() => change.mutate(true)}
          primaryLabel={t('Keep only at home')}
          primaryDisabled={change.isPending}
        >
          <p className="text-body">
            {t(
              'The library, search, ratings and editing go on as before. Full size, exports and downloads have to fetch each photo from home first, and do not work while the storage is off.'
            )}
          </p>
          <p className="message message--warning mt-3">
            {t(
              'The drive at home is then the only place of your originals. Make a copy of it as well, for example with the snapshots or backups of your NAS.'
            )}
          </p>
          {change.error ? (
            <p role="alert" className="field-error mt-2">
              {change.error.message}
            </p>
          ) : null}
        </ModalShell>
      ) : null}
      {connecting ? (
        <ConnectStorageDialog
          agents={agents}
          replaces={connecting.replaces}
          onClose={() => setConnecting(null)}
        />
      ) : null}
    </section>
  )
}
