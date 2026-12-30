import { useLayoutEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { prepareSecondFactor, turnOffSecondFactor, turnOnSecondFactor } from '../../shared/api/auth'
import { useBack } from '../../shared/back'
import AccountForm, { Field, OwnPassword } from './AccountForm'
import { useAuth } from './AuthContext'
import { rich, t } from '../../shared/i18n'
import Section from '../../components/Section'
import StateSign from '../../components/StateSign'

type Step =
  | { name: 'idle' | 'start' | 'off' }
  | { name: 'scan'; secret: string; picture: string }
  | { name: 'codes'; codes: string[] }

export const CodeField = ({ label, autoFocus }: { label: string; autoFocus?: boolean }) => (
  <Field
    label={label}
    name="code"
    type="text"
    autoComplete="one-time-code"
    autoCapitalize="none"
    spellCheck={false}
    maxLength={40}
    autoFocus={autoFocus}
  />
)

/** A code from an app on the phone, so a stolen password is not enough. */
export default function SecondFactor({
  onDone,
  keepOpen,
}: {
  onDone?: () => void
  keepOpen?: (hold: boolean) => void
}) {
  const { user, noteChange } = useAuth()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<Step>({ name: 'idle' })
  const [waiting, setWaiting] = useState(false)
  const warning = useRef<HTMLParagraphElement>(null)
  const cancel = () => setStep({ name: 'idle' })
  const note = (second_factor: boolean) => {
    noteChange({ second_factor })
    // The devices without it are logged out, and the owner sees it in the list.
    void queryClient.invalidateQueries({ queryKey: ['auth'] })
  }
  const on = user?.second_factor
  const required = user?.second_factor_required
  // Where the server demands it, this is the one thing to do on the page.
  const main = Boolean(onDone)

  // The server only sends the codes once. Keep them here until the user confirms.
  const hold = waiting || step.name === 'codes'
  useLayoutEffect(() => {
    if (!hold) return
    keepOpen?.(true)
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    // Back and Forward inside BrowserRouter skip beforeunload. Keep the router
    // on this page and restore its history index without adding an entry.
    const here = window.history.state?.idx
    const stay = (event: PopStateEvent) => {
      const next = event.state?.idx
      if (!Number.isInteger(here) || !Number.isInteger(next) || here === next) return
      event.stopImmediatePropagation()
      window.history.go(here - next)
    }
    window.addEventListener('beforeunload', warn)
    window.addEventListener('popstate', stay, true)
    return () => {
      window.removeEventListener('popstate', stay, true)
      window.removeEventListener('beforeunload', warn)
      keepOpen?.(false)
    }
  }, [hold, keepOpen])
  // On the required setup page there is no dialog to take the phone's back button.
  useBack(main && hold, () => warning.current?.focus())
  useLayoutEffect(() => {
    if (step.name === 'codes' && !document.activeElement?.closest('.agent-panel')) {
      warning.current?.focus()
    }
  }, [step.name])

  return (
    <Section
      title={t('Second factor')}
      hint={t('A code from an app on your phone, so that a stolen password is not enough.')}
    >
      {step.name === 'codes' ? (
        <div className="space-y-3">
          <p ref={warning} tabIndex={-1} className="message message--warning">
            {t(
              'Keep these codes in a safe place, but not on your phone. Each one lets you log in once if you lose the phone. They are not shown again.'
            )}
          </p>
          <ul
            aria-label={t('Recovery codes')}
            className="grid select-all grid-cols-2 gap-x-6 gap-y-1 font-mono text-body"
          >
            {step.codes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              cancel()
              onDone?.()
            }}
            className={`btn ${main ? 'btn--primary' : 'btn--secondary'}`}
          >
            {t('I have kept them')}
          </button>
        </div>
      ) : step.name === 'scan' ? (
        <AccountForm
          key="scan"
          main={main}
          keepOpen={setWaiting}
          action={t('Turn on second factor')}
          onCancel={cancel}
          onSubmit={async (data) => {
            const { codes } = await turnOnSecondFactor(String(data.get('code')))
            note(true)
            setStep({ name: 'codes', codes })
          }}
        >
          <p className="text-body">
            {t(
              'Scan this picture with an authenticator app such as Aegis, 2FAS or the app of your password manager.'
            )}
          </p>
          {/* White around it, also in the dark theme: cameras need that. */}
          <img
            src={step.picture}
            alt={t('QR code for the authenticator app')}
            className="w-48 max-w-full rounded-lg bg-white"
          />
          <p className="field-hint break-all">
            {rich(
              'Or enter this key: <0>{secret}</0>',
              [<span className="select-all font-mono" />],
              { secret: step.secret }
            )}
          </p>
          <CodeField label={t('Code that the app shows')} autoFocus />
        </AccountForm>
      ) : step.name === 'start' ? (
        <AccountForm
          key="start"
          main={main}
          keepOpen={setWaiting}
          action={t('Continue')}
          onCancel={cancel}
          onSubmit={async (data) => {
            const { secret, qr_code } = await prepareSecondFactor(String(data.get('own')))
            setStep({ name: 'scan', secret, picture: qr_code })
          }}
        >
          <OwnPassword autoFocus />
        </AccountForm>
      ) : step.name === 'off' && !required ? (
        <AccountForm
          key="off"
          action={t('Turn off second factor')}
          danger
          onCancel={cancel}
          onSubmit={async (data) => {
            await turnOffSecondFactor({
              own_password: String(data.get('own')),
              code: String(data.get('code')),
            })
            note(false)
            cancel()
          }}
        >
          <OwnPassword autoFocus enterKeyHint="next" />
          <CodeField label={t('Code of the app, or a recovery code')} />
        </AccountForm>
      ) : (
        // Turning it on takes steps, so it is a button, and the state stands beside it.
        <div className="flex flex-wrap items-center gap-3">
          {on && required ? (
            <p className="text-body">{t('This server requires a second factor.')}</p>
          ) : (
            <button
              type="button"
              onClick={() => setStep({ name: on ? 'off' : 'start' })}
              className="btn btn--secondary"
            >
              {on ? t('Turn off second factor…') : t('Turn on second factor…')}
            </button>
          )}
          <StateSign word={on ? t('On') : t('Off')} tone={on ? 'good' : 'quiet'} />
        </div>
      )}
    </Section>
  )
}
