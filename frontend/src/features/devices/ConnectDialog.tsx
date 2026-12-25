import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { createHelperCode, type Helper } from '../../shared/api/helpers'
import { fetchNetworkAccess } from '../../shared/api/network'
import { OwnPassword } from '../auth/AccountForm'
import { connectLink, isOnlyHere } from './connectLink'
import { rich, count, t } from '../../shared/i18n'

/** The address at which other computers find this server, or null if there is none. */
function useServerAddress(): { address: string | null; canOpen: boolean } {
  const here = window.location.origin
  const onlyHere = isOnlyHere(here)
  const { data } = useQuery({
    queryKey: ['network-access'],
    queryFn: fetchNetworkAccess,
    enabled: onlyHere,
  })
  return { address: onlyHere ? (data?.urls[0] ?? null) : here, canOpen: Boolean(data?.available) }
}

function minutesUntil(time: string) {
  return Math.max(0, Math.ceil((new Date(time).getTime() - Date.now()) / 60_000))
}

/** Shows how to connect another computer, and notices when it is there. */
export default function ConnectDialog({
  helpers,
  version,
  onClose,
}: {
  helpers: Helper[]
  version: string
  onClose: () => void
}) {
  const { address, canOpen } = useServerAddress()
  const [known] = useState(() => new Set(helpers.map(({ id }) => id)))
  const [copied, setCopied] = useState(false)
  const [, setTick] = useState(0)
  const make = useMutation({
    mutationFn: createHelperCode,
    onSuccess: () => setCopied(false),
  })
  const code = make.data
  const arrived = code ? helpers.find(({ id }) => !known.has(id)) : undefined

  useEffect(() => {
    if (!code) return
    const timer = setInterval(() => setTick((tick) => tick + 1), 10_000)
    return () => clearInterval(timer)
  }, [code])

  if (arrived) {
    return (
      <ModalShell
        title={t('Connect a computer')}
        onClose={onClose}
        onPrimary={onClose}
        primaryLabel={t('Done')}
      >
        <p role="status" className="message message--success">
          {t('{name} is connected. It starts with the next photos on its own.', {
            name: arrived.name,
          })}
        </p>
      </ModalShell>
    )
  }

  if (!code) {
    return (
      <ModalShell
        title={t('Connect a computer')}
        onClose={onClose}
        formId="helper-password"
        primaryLabel={t('Show the code')}
        primaryDisabled={make.isPending}
      >
        <form
          id="helper-password"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            make.mutate(String(new FormData(event.currentTarget).get('own')))
          }}
        >
          <p className="text-body">
            {t(
              'A faster computer can develop your photos and find people and things in them, whenever it is on. It gets each photo only for as long as it works on it.'
            )}
          </p>
          <p className="message message--warning">
            {t(
              'It sees photos of all accounts of this server. Only connect computers that belong to you.'
            )}
          </p>
          <OwnPassword autoFocus />
          {make.error ? (
            <p role="alert" className="field-error">
              {make.error.message}
            </p>
          ) : null}
        </form>
      </ModalShell>
    )
  }

  const minutes = minutesUntil(code.expires_at)
  return (
    <ModalShell title={t('Connect a computer')} onClose={onClose}>
      <ol className="list-decimal space-y-4 pl-5 text-body">
        <li>
          {rich(
            'Install the <0>desktop application</0> of Arciva on the other computer, in the same version as here: {version}. <1>Open the downloads</1>',
            [
              <strong />,
              <a
                href={`https://github.com/JoMe92/arciva/releases/tag/v${version}`}
                target="_blank"
                rel="noreferrer"
                className="underline"
              />,
            ],
            { version }
          )}
        </li>
        <li>
          {rich('Open it there and choose <0>Settings → Devices → Help another Arciva</0>.', [
            <strong />,
          ])}
        </li>
        <li>
          {t('Enter this:')}
          <dl className="mt-2 space-y-2 rounded-card border border-border bg-surface-subtle p-4">
            <div>
              <dt className="text-caption text-text-muted">{t('Address')}</dt>
              <dd className="select-all break-all font-mono text-body">
                {address ?? t('Not reachable for other computers yet')}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-text-muted">{t('Code')}</dt>
              <dd className="select-all font-mono text-title tracking-wider">{code.code}</dd>
            </div>
          </dl>
          {address && navigator.clipboard ? (
            <button
              type="button"
              className="btn btn--secondary mt-2"
              onClick={() =>
                void navigator.clipboard.writeText(connectLink(address, code.code)).then(
                  () => setCopied(true),
                  () => setCopied(false)
                )
              }
            >
              {copied ? t('Copied') : t('Copy both as a link')}
            </button>
          ) : null}
        </li>
      </ol>
      <div className="mt-4 space-y-3">
        {!address ? (
          <p className="message message--warning">
            {canOpen
              ? t(
                  'Only this computer can open this Arciva. Choose first in Settings, under “Phone and other devices”, who else can.'
                )
              : t(
                  'This address works only on this computer. Open Arciva with the address that your other devices use, and connect from there.'
                )}
          </p>
        ) : address.startsWith('http:') ? (
          <p className="message message--warning">
            {t(
              'This address is not encrypted. Others in the same network could read the photos on their way. With Tailscale or https, nobody can.'
            )}
          </p>
        ) : null}
        {minutes ? (
          <p role="status" className="field-hint">
            {count(
              minutes,
              'Waiting for the other computer… The code works once, for {n} more minute.',
              'Waiting for the other computer… The code works once, for {n} more minutes.'
            )}
          </p>
        ) : (
          <div className="space-y-2">
            <p role="status" className="message">
              {t('The code has expired.')}
            </p>
            <button type="button" className="btn btn--secondary" onClick={() => make.reset()}>
              {t('Get a new code')}
            </button>
          </div>
        )}
      </div>
    </ModalShell>
  )
}
