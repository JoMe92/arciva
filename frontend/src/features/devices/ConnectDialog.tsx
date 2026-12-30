import { useRef, useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { createHelperCode, type Helper } from '../../shared/api/helpers'
import { ConnectionPassword } from '../auth/AccountForm'
import { connectLink } from './connectLink'
import { useServerAddress } from './useServerAddress'
import { rich, count, t } from '../../shared/i18n'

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
  const { address, notice } = useServerAddress()
  const title = t('Connect a computer')
  const [known] = useState(() => new Set(helpers.map(({ id }) => id)))
  const [copy, setCopy] = useState<'copied' | 'selected' | null>(null)
  const shown = useRef<HTMLElement>(null)
  useEffect(() => {
    if (copy === 'selected' && shown.current)
      window.getSelection()?.selectAllChildren(shown.current)
  }, [copy])
  const [, setTick] = useState(0)
  const make = useMutation({
    mutationFn: createHelperCode,
    onSuccess: () => setCopy(null),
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
      <ModalShell title={title} onClose={onClose} done>
        <p role="status" className="message message--success">
          {t('{name} is connected. It starts with the next photos on its own.', {
            name: arrived.name,
          })}
        </p>
      </ModalShell>
    )
  }

  if (!address) {
    return (
      <ModalShell title={title} onClose={onClose} done>
        {notice}
      </ModalShell>
    )
  }

  if (!code) {
    return (
      <ModalShell
        title={title}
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
          <ConnectionPassword error={make.error} clear={make.reset} />
        </form>
      </ModalShell>
    )
  }

  const minutes = minutesUntil(code.expires_at)
  return (
    <ModalShell title={title} onClose={onClose}>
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
          {rich(
            'Open it there and choose <0>Settings → Server → Devices → Show devices → Help another Arciva</0>.',
            [<strong />]
          )}
        </li>
        <li>
          {t('Enter this:')}
          <dl className="mt-2 space-y-2 rounded-card border border-border bg-surface-subtle p-4">
            <div>
              <dt className="text-caption text-text-muted">{t('Address')}</dt>
              <dd className="select-all break-all font-mono text-body">{address}</dd>
            </div>
            <div>
              <dt className="text-caption text-text-muted">{t('Code')}</dt>
              <dd className="select-all font-mono text-title tracking-wider">{code.code}</dd>
            </div>
          </dl>
          <div className="mt-2 space-y-2">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={async () => {
                setCopy(null)
                try {
                  await navigator.clipboard.writeText(connectLink(address, code.code))
                  setCopy('copied')
                } catch {
                  setCopy('selected')
                }
              }}
            >
              {t('Copy both as a link')}
            </button>
            {copy === 'selected' ? (
              <code ref={shown} className="block select-all break-all text-caption">
                {connectLink(address, code.code)}
              </code>
            ) : null}
            {copy ? (
              <p role="status" className="field-hint">
                {copy === 'copied' ? t('Copied.') : t('The link is selected. Copy it from here.')}
              </p>
            ) : null}
          </div>
        </li>
      </ol>
      <div className="mt-4 space-y-3">
        {address.startsWith('http:') ? (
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
