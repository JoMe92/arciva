import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import HelpLink from '../../components/HelpLink'
import ModalShell from '../../components/modals/ModalShell'
import { createStorageCode, type StorageAgent } from '../../shared/api/homeStorage'
import { useNow } from '../../shared/hooks/useNow'
import { OwnPassword } from '../auth/AccountForm'
import CompareWords from './CompareWords'
import { useServerAddress } from './useServerAddress'
import { rich, count, t } from '../../shared/i18n'

const LOOK_MS = 10_000

/** Shows what to type at home, and asks for the words once the storage is there. */
export default function ConnectStorageDialog({
  agents,
  replaces,
  onClose,
}: {
  agents: StorageAgent[]
  /** Takes the place of this one. */
  replaces?: string
  onClose: () => void
}) {
  const { address, notice } = useServerAddress()
  const [copied, setCopied] = useState(false)
  const now = useNow(LOOK_MS)
  /** What the words were before, as a replaced storage has the same number. */
  const [before] = useState(() => new Set(agents.map(({ words }) => words)))
  const make = useMutation({
    mutationFn: (password: string) => createStorageCode(password, replaces),
    onSuccess: () => setCopied(false),
  })
  const code = make.data
  const arrived = code ? agents.find(({ words }) => words && !before.has(words)) : undefined
  const old = agents.find(({ id }) => id === replaces)
  const title = old ? t('Replace {name}', { name: old.name }) : t('Connect a storage at home')

  if (arrived) return <CompareWords agent={arrived} onClose={onClose} />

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
        formId="storage-password"
        primaryLabel={t('Show the code')}
        primaryDisabled={make.isPending}
      >
        <form
          id="storage-password"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            make.mutate(String(new FormData(event.currentTarget).get('own')))
          }}
        >
          <p className="text-body">
            {old
              ? t(
                  'For a new computer or a new key. Use the same folder as before, or a complete copy of it: photos that are only at home are not on this server.'
                )
              : t(
                  'It gets all originals and the backups of this server. Deleted photos stay there for 30 more days, and this server can never erase anything there at once.'
                )}
          </p>
          <p className="message message--warning">
            {t(
              'It gets the photos of all accounts of this server. Only connect a computer that belongs to you.'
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

  const command = `arciva storage connect --server ${address} --code ${code.code} --folder /photos`
  const minutes = Math.max(
    0,
    Math.ceil((new Date(code.expires_at).getTime() - now - LOOK_MS) / 60_000)
  )
  return (
    <ModalShell title={title} onClose={onClose}>
      <ol className="list-decimal space-y-4 pl-5 text-body">
        <li>
          {rich(
            'Install Arciva on the NAS, or on a computer that reaches its folder. <0>Read how</0>',
            [<HelpLink to="homeStorage" />]
          )}
        </li>
        <li>
          {rich('Run this there, with the folder for the originals instead of <0>/photos</0>:', [
            <code />,
          ])}
          <p className="mt-2 select-all break-words rounded-card border border-border bg-surface-subtle p-4 font-mono text-[13px]">
            {command}
          </p>
          {navigator.clipboard ? (
            <button
              type="button"
              className="btn btn--secondary mt-2"
              onClick={() =>
                void navigator.clipboard.writeText(command).then(
                  () => setCopied(true),
                  () => setCopied(false)
                )
              }
            >
              {copied ? t('Copied') : t('Copy')}
            </button>
          ) : null}
        </li>
        <li>{t('Both sides then show six words. Compare them.')}</li>
      </ol>
      <div className="mt-4 space-y-3">
        {address.startsWith('http:') ? (
          <p className="message message--warning">
            {t(
              'This address is not encrypted, and the storage does not accept it from another network. Open Arciva with its https address, and connect from there.'
            )}
          </p>
        ) : null}
        {minutes ? (
          <p role="status" className="field-hint">
            {count(
              minutes,
              'Waiting for the storage… The code works once, for {n} more minute.',
              'Waiting for the storage… The code works once, for {n} more minutes.'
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
