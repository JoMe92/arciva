import { useState } from 'react'
import { createPortal } from 'react-dom'
import OptionCards from '../../components/OptionCards'
import ModalShell from '../../components/modals/ModalShell'
import { count, t } from '../../shared/i18n'
import { useSaveEdits } from '../phone/useEditsFile'
import type { BeforeLogout, Goodbye } from '../../shared/library'

/** Asks what happens with the library of this phone, before the login of its account ends. */
export default function LogoutDialog({
  email,
  library,
  onLogout,
  onClose,
}: {
  email: string
  library: BeforeLogout
  /** Answers what is not as the user wanted, although the login has ended. */
  onLogout: (goodbye: Goodbye) => Promise<string | null>
  onClose: () => void
}) {
  const [goodbye, setGoodbye] = useState<Goodbye>('locked')
  const [asksAgain, setAsksAgain] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const save = useSaveEdits()
  const leave = async () => {
    if (goodbye === 'remove' && !asksAgain) return ask(true)
    setBusy(true)
    setError(null)
    try {
      const reason = await onLogout(goodbye)
      if (reason === null) return onClose()
      setProblem(reason)
      setBusy(false)
    } catch (reason) {
      setError(t('Could not log out. {message}', { message: (reason as Error).message }))
      setBusy(false)
    }
  }
  // A message is about the answer it came with.
  const ask = (again: boolean) => {
    setError(null)
    setAsksAgain(again)
  }
  if (problem !== null)
    return createPortal(
      <ModalShell title={t('You are logged out')} onClose={onClose}>
        <p role="alert" className="message message--warning">
          {problem}
        </p>
      </ModalShell>,
      document.body
    )
  const { unsent, canStay } = library
  const lost = unsent
    ? count(
        unsent,
        '{n} change has not reached the server and is gone for good.',
        '{n} changes have not reached the server and are gone for good.'
      )
    : t('All changes have reached the server.')
  return createPortal(
    <ModalShell
      // A new one, so that the focus begins at its start.
      key={String(asksAgain)}
      title={asksAgain ? t('Remove from Arciva') : t('Log out')}
      subtitle={asksAgain ? undefined : email}
      danger={asksAgain}
      onClose={asksAgain ? () => ask(false) : onClose}
      closeDisabled={busy}
      footerRight={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={asksAgain ? () => ask(false) : onClose}
            className="btn btn--secondary"
          >
            {t('Cancel')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void leave()}
            className={`btn ${asksAgain ? 'btn--danger' : 'btn--primary'}`}
          >
            {busy
              ? t('Logging out…')
              : asksAgain
                ? t('Remove and log out')
                : goodbye === 'remove'
                  ? t('Continue')
                  : t('Log out')}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-body">
        {asksAgain ? (
          <>
            <p>{lost}</p>
            <p>
              {t(
                'Projects, stars and edits are removed from this phone. The photos stay in the gallery, and nothing on the server changes.'
              )}
            </p>
          </>
        ) : (
          <>
            {unsent ? (
              <div className="message message--warning space-y-2">
                <p>
                  {count(
                    unsent,
                    '{n} change is only on this phone. The server does not have it yet.',
                    '{n} changes are only on this phone. The server does not have them yet.'
                  )}
                </p>
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  disabled={busy || save.isPending}
                  onClick={() => save.mutate()}
                >
                  {save.isPending ? t('Saving…') : t('Save as a file…')}
                </button>
                {save.error || save.data ? (
                  <p role={save.error ? 'alert' : 'status'}>{save.error?.message ?? save.data}</p>
                ) : null}
              </div>
            ) : null}
            <OptionCards
              legend={t('Projects, stars and edits on this phone')}
              name="goodbye"
              value={goodbye}
              disabled={busy}
              onChange={(next) => {
                setError(null)
                setGoodbye(next)
              }}
              options={[
                {
                  value: 'locked',
                  title: t('Keep locked'),
                  text: t(
                    'Nobody sees them until you log in again. That needs this server and this account.'
                  ),
                },
                {
                  value: 'phone',
                  title: t('Open on this phone'),
                  text: canStay
                    ? t(
                        'Arciva goes on without a server, and whoever has this phone sees them. Only projects with photos in the gallery of this phone appear, the others stay on the server. With your next login, all of them belong to this account again.'
                      )
                    : t(
                        'Not possible, because this phone already has projects without an account.'
                      ),
                  disabled: !canStay,
                },
                {
                  value: 'remove',
                  title: t('Remove from Arciva'),
                  text: t('The photos stay in the gallery of the phone.'),
                },
              ]}
            />
          </>
        )}
        {busy && goodbye === 'phone' ? (
          <p role="status" className="message">
            {t(
              'Arciva is copying your projects to this phone. With many projects, this can take a minute.'
            )}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="message message--danger">
            {error}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
