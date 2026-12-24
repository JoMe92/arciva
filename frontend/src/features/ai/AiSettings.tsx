import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { analyzeLibrary, judgeAgain, switchAi, type AiState } from '../../shared/api/ai'
import { HELP_URL } from '../../shared/help'
import { withReset } from './limitReset'
import { AI_KEY, useAi } from './useAi'

const muted = 'text-[13px] text-[var(--text-muted,#6B645B)]'
const primary =
  'inline-flex h-11 items-center rounded-full bg-[var(--primary,#A56A4A)] px-5 text-[14px] text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)] disabled:opacity-50'
const secondary =
  'inline-flex h-11 items-center rounded-full border border-[var(--border,#E1D3B9)] px-5 text-[14px] disabled:opacity-50'

const photos = (count: number) => `${count.toLocaleString('en')} photo${count === 1 ? '' : 's'}`

/** While somebody signs in or watches the progress, nobody wants to wait for the page. */
const checkOften = (state: AiState | undefined) =>
  state && (!state.installed || (state.signed_in && !state.waiting)) ? false : 3_000

/** Unlocks descriptions, suggested ratings and the search by meaning. */
export default function AiSettings() {
  const { data: state, error } = useAi(checkOften)
  const queryClient = useQueryClient()
  const takeAnswer = {
    onSuccess: (next: AiState) => queryClient.setQueryData(AI_KEY, next),
  }
  const onOff = useMutation({ mutationFn: switchAi, ...takeAnswer })
  const library = useMutation({ mutationFn: analyzeLibrary, ...takeAnswer })
  const again = useMutation({ mutationFn: () => judgeAgain(), ...takeAnswer })
  const busy = onOff.isPending || library.isPending || again.isPending
  const failure = onOff.error ?? library.error ?? again.error ?? (state ? null : error)

  return (
    <section className="space-y-3">
      <h3 className="text-[15px] font-semibold">AI</h3>
      <p className={muted}>
        Describes every imported photo, turns it upright and suggests a rating, which you can take
        over or ignore. You can then search for what photos show, and tell an assistant what to do.
      </p>
      {!state ? null : !state.installed ? (
        <p className={muted}>
          {state.program} is not installed on the server. This page continues once it is.
        </p>
      ) : !state.signed_in ? (
        <SignIn program={state.program} command={state.sign_in_command ?? ''} />
      ) : !state.enabled ? (
        <>
          <p className="text-[13px]">
            <Dot /> Signed in to {state.program}.
          </p>
          <button
            type="button"
            className={primary}
            disabled={busy}
            onClick={() => onOff.mutate(true)}
          >
            Turn on
          </button>
        </>
      ) : (
        <Progress state={state} />
      )}
      {/* Also while it is on: before more photos are analyzed, it matters most. */}
      {state?.installed && state.signed_in ? (
        <p className={muted}>
          A small version of each photo, and what you ask, is sent to {state.company} and counts
          towards your plan.
          {state.search_service
            ? ` For the search, descriptions and questions go to ${state.search_service}.`
            : ''}
        </p>
      ) : null}
      {state?.enabled ? (
        <div className="flex flex-wrap gap-2">
          {state.signed_in && state.new + state.failed > 0 ? (
            <button
              type="button"
              className={secondary}
              disabled={busy}
              onClick={() => library.mutate()}
            >
              Analyze {photos(state.new + state.failed)} from before
            </button>
          ) : null}
          {state.signed_in && state.unexplained > 0 ? (
            <button
              type="button"
              className={secondary}
              disabled={busy}
              title="An earlier version kept no reasons. Your own stars stay."
              onClick={() => again.mutate()}
            >
              Judge {photos(state.unexplained)} again, with reasons
            </button>
          ) : null}
          <button
            type="button"
            className={secondary}
            disabled={busy}
            onClick={() => onOff.mutate(false)}
          >
            Turn off
          </button>
        </div>
      ) : null}
      {failure ? (
        <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
          {failure.message}
        </p>
      ) : null}
    </section>
  )
}

const Dot = () => (
  <span
    aria-hidden="true"
    className="mr-1 inline-block h-2 w-2 rounded-full bg-[var(--river-700,#2C5B58)]"
  />
)

function SignIn({ program, command }: { program: string; command: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  return (
    <div className="space-y-3">
      <p className="text-[13px]">
        This uses your own subscription for {program}. Arciva itself costs nothing extra.
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-[13px]">
        <li>Copy this command.</li>
        <li>
          On the computer that runs Arciva, open <strong>Terminal</strong>, or{' '}
          <strong>PowerShell</strong> on Windows. Paste the command and press Enter.
        </li>
        <li>Open the link it shows, sign in, and come back here.</li>
      </ol>
      <code className="block select-all rounded-[14px] border border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] px-3 py-2.5 text-[12px] [overflow-wrap:anywhere]">
        {command}
      </code>
      <div className="flex flex-wrap items-center gap-3">
        {/* Browsers only offer the clipboard on secure pages. */}
        {navigator.clipboard ? (
          <button
            type="button"
            className={primary}
            onClick={() =>
              void navigator.clipboard.writeText(command).then(
                () => setCopied(true),
                () => undefined
              )
            }
          >
            {copied ? 'Copied' : 'Copy command'}
          </button>
        ) : null}
        <span role="status" className={muted}>
          Waiting for your sign-in…
        </span>
      </div>
      <p className={muted}>
        Is somebody else running this server? Send them the command, and sign in together. Your
        login stays with {program}. Arciva never sees it.{' '}
        <a
          href={`${HELP_URL}ai-setup/`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          All steps with explanations
        </a>
      </p>
    </div>
  )
}

function Progress({ state }: { state: AiState }) {
  const total = state.waiting + state.done
  return (
    <div className="space-y-2">
      <p role="status" className="text-[13px]">
        {state.waiting ? (
          `${state.done.toLocaleString('en')} of ${photos(total)} analyzed`
        ) : (
          <>
            <Dot /> On.{' '}
            {state.done ? `${photos(state.done)} analyzed.` : 'New photos are analyzed on import.'}
          </>
        )}
      </p>
      {state.waiting ? (
        <progress aria-label="Analyzed photos" max={total} value={state.done} />
      ) : null}
      {state.problem ? (
        <p className="text-[13px] text-[var(--warning-text,#92400E)]">
          {withReset(state.problem, state.resets_at)}
          {state.waiting ? ' Photos wait and continue by themselves.' : ''}
        </p>
      ) : null}
      {state.failed ? <p className={muted}>{photos(state.failed)} could not be analyzed.</p> : null}
    </div>
  )
}
