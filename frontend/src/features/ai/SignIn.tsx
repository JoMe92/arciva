import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { cancelCodexSignIn, startCodexSignIn, waitingForCodex } from '../../shared/api/ai'
import { useServerCan } from '../../shared/hooks/useServerCan'
import { useAuth } from '../auth/AuthContext'
import { AI_KEY, SEARCH_KEY } from './useAi'
import LoadFailed from '../../components/LoadFailed'
import HelpLink from '../../components/HelpLink'
import { rich, t } from '../../shared/i18n'

type Props = { program: string; command: string; codex: boolean }

export default function SignIn({ program, command, codex }: Props) {
  const available = useServerCan('codex-sign-in')
  return (
    <div className="space-y-3">
      <p className="text-footnote">
        {t('This uses your own subscription for {program}. Arciva itself costs nothing extra.', {
          program,
        })}
      </p>
      {codex && available ? (
        <DeviceSignIn program={program} command={command} />
      ) : (
        <Command program={program} command={command} />
      )}
    </div>
  )
}

function Copy({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  if (!navigator.clipboard) return null
  return (
    <button
      type="button"
      className="btn btn--secondary"
      onClick={() =>
        void navigator.clipboard.writeText(value).then(
          () => setCopied(true),
          () => undefined
        )
      }
    >
      {copied ? t('Copied') : label}
    </button>
  )
}

type Details = Pick<Props, 'command' | 'program'>

function Command({ program, command }: Details) {
  return (
    <>
      <ol className="list-decimal space-y-1 pl-5 text-footnote">
        <li>{t('Copy this command.')}</li>
        <li>
          {rich(
            'On the computer that runs Arciva, open <0>Terminal</0>, or <1>PowerShell</1> on Windows. Paste the command and press Enter.',
            [<strong />, <strong />]
          )}
        </li>
        <li>{t('Open the link it shows, sign in, and come back here.')}</li>
      </ol>
      <code className="block select-all rounded-card border border-border bg-surface-subtle px-3 py-2.5 text-caption [overflow-wrap:anywhere]">
        {command}
      </code>
      <div className="flex flex-wrap items-center gap-3">
        <Copy value={command} label={t('Copy command')} />
        <span role="status" className="text-footnote text-text-muted">
          {t('Waiting for your sign-in…')}
        </span>
      </div>
      <p className="text-footnote text-text-muted">
        {rich(
          'Is somebody else running this server? Send them the command, and sign in together. Your login stays with {program}. Arciva never sees it. <0>All steps with explanations</0>',
          [<HelpLink to="aiSetup" />],
          { program }
        )}
      </p>
    </>
  )
}

function DeviceSignIn({ program, command }: Details) {
  const { user } = useAuth()
  const [terminal, setTerminal] = useState(false)
  const client = useQueryClient()
  const start = useMutation({ mutationFn: startCodexSignIn, gcTime: 0 })
  const cancel = useMutation({ mutationFn: cancelCodexSignIn, onSuccess: () => start.reset() })
  const login = start.variables === user?.id ? start.data : undefined
  const waiting = useQuery({
    queryKey: ['codex-sign-in', login?.id],
    enabled: Boolean(login),
    queryFn: async () => {
      if (!login || (await waitingForCodex(login.id))) return true
      // Only a fresh status from the program can unlock the switch or the search choice.
      await Promise.all(
        [AI_KEY, SEARCH_KEY].map((queryKey) => client.invalidateQueries({ queryKey }))
      )
      return false
    },
    refetchInterval: ({ state }) => (state.data === false ? false : 3000),
    retry: false,
    gcTime: 0,
  })
  const active = login && waiting.data !== false
  const failure = start.error ?? cancel.error
  return (
    <>
      {active ? (
        <>
          <p className="text-footnote">
            {t(
              'Enter this code on the OpenAI page. Only use a code you requested here. Never share it.'
            )}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="select-all font-semibold">{login.code}</code>
            <Copy value={login.code} label={t('Copy code')} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              className="btn btn--secondary"
              href="https://auth.openai.com/codex/device"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('Open OpenAI sign-in')}
            </a>
            <button
              type="button"
              className="btn btn--plain"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate(login.id)}
            >
              {t('Cancel sign-in')}
            </button>
          </div>
          {waiting.isError ? (
            <LoadFailed onRetry={() => waiting.refetch()} busy={waiting.isFetching}>
              {t('Could not check your sign-in.')}
            </LoadFailed>
          ) : (
            <p role="status" className="text-footnote text-text-muted">
              {t('Waiting for your sign-in…')}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-footnote">
            {t(
              'Sign in to Codex with a device code. Turn on device code login in your ChatGPT security settings first.'
            )}
          </p>
          <p className="text-footnote text-text-muted">
            {t('Codex keeps your sign-in on this server. Only continue if you trust its owner.')}
          </p>
          {login ? (
            <p role="alert" className="field-error">
              {t('This code is no longer active. Request a new one.')}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn--secondary"
              disabled={!user || start.isPending}
              onClick={() => {
                cancel.reset()
                setTerminal(false)
                if (user) start.mutate(user.id)
              }}
            >
              {start.isPending
                ? t('Requesting code…')
                : start.error || login
                  ? t('Try again')
                  : t('Sign in with ChatGPT')}
            </button>
            <button
              type="button"
              className="btn btn--plain"
              aria-expanded={terminal}
              disabled={start.isPending}
              onClick={() => setTerminal(!terminal)}
            >
              {t('Use a terminal')}
            </button>
          </div>
          {terminal ? <Command program={program} command={command} /> : null}
        </>
      )}
      {failure ? (
        <p role="alert" className="field-error">
          {failure.message}
        </p>
      ) : null}
    </>
  )
}
