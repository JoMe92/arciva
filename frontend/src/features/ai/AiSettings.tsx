import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId } from 'react'
import {
  analyzeLibrary,
  chooseAiProgram,
  type AiProgram,
  judgeAgain,
  switchAi,
  type AiState,
} from '../../shared/api/ai'
import { withReset } from './limitReset'
import PhoneConsent from './PhoneConsent'
import SearchSettings from './SearchSettings'
import SignIn from './SignIn'
import { useAi, useTakeAiState } from './useAi'
import { useAuth } from '../auth/AuthContext'
import { refreshLibrary } from '../hub/libraryUpdates'
import { t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'
import { countPhotos as photos } from '../../shared/countPhotos'
import HelpLink from '../../components/HelpLink'
import OptionCards from '../../components/OptionCards'
import Section from '../../components/Section'
import StateSign from '../../components/StateSign'
import LoadFailed from '../../components/LoadFailed'

const muted = 'text-footnote text-text-muted'

/** While somebody signs in or watches the progress, nobody wants to wait for the page. */
const checkOften = (state: AiState | undefined) =>
  state && (!state.installed || (state.signed_in && !state.waiting)) ? false : 3_000

/** Unlocks descriptions, suggested ratings and the search by meaning. */
export default function AiSettings() {
  const { data: state, error, refetch } = useAi(checkOften)
  const analysisHint = useId()
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const takeAnswer = useTakeAiState()
  const choose = useMutation({
    mutationFn: ({ program, account }: { program: AiProgram; account: string }) =>
      chooseAiProgram(program, account),
    ...takeAnswer,
    onError: () => void refetch(),
  })
  const onOff = useMutation({
    mutationFn: (enabled: boolean) =>
      switchAi(enabled, user?.id, enabled ? state?.program_id : undefined),
    onError: () => void refetch(),
    ...takeAnswer,
    onSuccess: (next, enabled, before) => {
      takeAnswer.onSuccess(next, enabled, before)
      // What the AI suggests is only shown while it is on.
      void refreshLibrary(queryClient)
    },
  })
  const library = useMutation({ mutationFn: analyzeLibrary, ...takeAnswer })
  const again = useMutation({ mutationFn: () => judgeAgain(), ...takeAnswer })
  const busy = choose.isPending || onOff.isPending || library.isPending || again.isPending
  const failure = choose.error ?? onOff.error ?? library.error ?? again.error

  return (
    <>
      <Section
        title={t('AI')}
        hint={t(
          'Describes every imported photo, turns it upright and suggests a rating, which you can take over or ignore. You can then search for what photos show, and tell an assistant what to do.'
        )}
      >
        {state?.programs && state.program_id ? (
          state.enabled ? (
            <p className={muted}>
              {t('Photos and chat use {program}. Turn off AI to change programs.', {
                program: state.program,
              })}
            </p>
          ) : (
            <OptionCards
              legend={t('Program for photos and chat')}
              name="ai-program"
              value={state.program_id}
              disabled={busy || !user}
              options={state.programs.map(({ id, name, company, installed }) => ({
                value: id,
                title: name,
                text: installed
                  ? t('Photos and requests go to {company}.', { company })
                  : t('Not installed on the server.'),
                disabled: !installed,
              }))}
              onChange={(program) => {
                onOff.reset()
                if (user) choose.mutate({ program, account: user.id })
              }}
            />
          )
        ) : null}
        {state?.programs?.some((program) => !program.installed) && !state.enabled ? (
          <p className={muted}>
            <HelpLink to="aiSetup">{t('How to install Claude Code or Codex')}</HelpLink>
          </p>
        ) : null}
        {state && !state.installed && (state.enabled || !state.programs) ? (
          <p className={muted}>
            {t('{program} is not installed on the server. This page continues once it is.', {
              program: state.program,
            })}
          </p>
        ) : !state?.installed || state.signed_in ? null : (
          <SignIn
            key={state.program}
            codex={state.program_id === 'codex'}
            program={state.program}
            command={state.sign_in_command ?? ''}
          />
        )}
        {state ? (
          <>
            {/* Turning it on takes a sign-in first, so it is a button and not a switch. */}
            {(state.installed && state.signed_in) || state.enabled ? (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={busy}
                  onClick={() => {
                    choose.reset()
                    onOff.mutate(!state.enabled)
                  }}
                >
                  {state.enabled ? t('Turn off AI') : t('Turn on AI')}
                </button>
                <StateSign
                  word={state.enabled ? t('On') : t('Off')}
                  tone={state.enabled ? 'good' : 'quiet'}
                />
              </div>
            ) : null}
            {!state.installed || !state.signed_in ? null : state.enabled ? (
              <Progress state={state} />
            ) : (
              <p className={muted}>{t('Signed in to {program}.', { program: state.program })}</p>
            )}
          </>
        ) : null}
        {/* Also while it is on: before more photos are analyzed, it matters most. */}
        {state?.installed && state.signed_in ? (
          <p className={muted}>
            {state.search_service
              ? t(
                  'A small version of each photo, and what you ask, is sent to {company} and counts towards your plan. For the search, descriptions and questions go to {search_service}.',
                  { company: state.company, search_service: state.search_service }
                )
              : t(
                  'A small version of each photo, and what you ask, is sent to {company} and counts towards your plan.',
                  { company: state.company }
                )}
          </p>
        ) : null}
        {state?.search_company && state.signed_in ? (
          <p className={muted}>
            {t('For search, your questions and photo descriptions also go to {company}.', {
              company: state.search_company,
            })}
          </p>
        ) : null}
        {state?.program_id && !state.enabled && state.signed_in ? (
          <p className={muted}>
            {t(
              'If you continue an earlier chat, {company} will also receive previous messages from it.',
              { company: state.company }
            )}
          </p>
        ) : null}
        {state?.enabled && state.signed_in ? <PhoneConsent state={state} /> : null}
        {state?.enabled && state.signed_in && state.new + state.failed > 0 ? (
          <div className="space-y-2">
            <p id={analysisHint} className={muted}>
              {t(
                'Arciva sends smaller copies to {company} through {program}. Analysis counts towards your plan. There is no reliable estimate for time or usage. If you reach your limit, analysis pauses and resumes automatically.',
                { company: state.company, program: state.program }
              )}
            </p>
            <button
              type="button"
              className="btn btn--secondary"
              aria-describedby={analysisHint}
              disabled={busy}
              onClick={() => library.mutate()}
            >
              {t('Analyze {value} from before', { value: photos(state.new + state.failed) })}
            </button>
          </div>
        ) : null}
        {state?.enabled && state.signed_in && state.unexplained > 0 ? (
          <div className="space-y-1">
            <button
              type="button"
              className="btn btn--secondary"
              disabled={busy}
              onClick={() => again.mutate()}
            >
              {t('Judge {value} again, with reasons', { value: photos(state.unexplained) })}
            </button>
            <p className={muted}>{t('An earlier version kept no reasons. Your own stars stay.')}</p>
          </div>
        ) : null}
        {error && !state ? <LoadFailed onRetry={refetch}>{error.message}</LoadFailed> : null}
        {failure ? (
          <p role="alert" className="field-error">
            {failure.message}
          </p>
        ) : null}
      </Section>
      {state?.enabled ? <SearchSettings /> : null}
    </>
  )
}

function Progress({ state }: { state: AiState }) {
  const total = state.waiting + state.done
  return (
    <div className="space-y-2">
      <p role="status" className="text-footnote">
        {state.waiting
          ? t('{done} of {total} analyzed', {
              done: state.done.toLocaleString(LOCALE),
              total: photos(total),
            })
          : state.done
            ? t('{value} analyzed.', { value: photos(state.done) })
            : t('New photos are analyzed on import.')}
      </p>
      {state.waiting ? (
        <progress aria-label={t('Analyzed photos')} max={total} value={state.done} />
      ) : null}
      {state.problem ? (
        <p role="status" className="message message--warning">
          {withReset(state.problem, state.resets_at)}
          {state.waiting ? ` ${t('Photos wait and continue by themselves.')}` : ''}
        </p>
      ) : null}
      {state.failed ? (
        <p className={muted}>
          {t('{value} could not be analyzed.', { value: photos(state.failed) })}
        </p>
      ) : null}
    </div>
  )
}
