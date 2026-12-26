import { useMutation, useQueryClient } from '@tanstack/react-query'
import { analyzeLibrary, judgeAgain, switchAi, type AiState } from '../../shared/api/ai'
import { withReset } from './limitReset'
import PhoneConsent from './PhoneConsent'
import SearchSettings from './SearchSettings'
import SignIn from './SignIn'
import { AI_KEY, useAi } from './useAi'
import { t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'
import { countPhotos as photos } from '../../shared/countPhotos'

const muted = 'text-[13px] text-[var(--text-muted,#6B645B)]'
const primary =
  'inline-flex h-11 items-center rounded-full bg-[var(--primary,#A56A4A)] px-5 text-[14px] text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)] disabled:opacity-50'
const secondary =
  'inline-flex h-11 items-center rounded-full border border-[var(--border,#E1D3B9)] px-5 text-[14px] disabled:opacity-50'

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
    <>
      <section className="space-y-3">
        <h3 className="text-[15px] font-semibold">{t('AI')}</h3>
        <p className={muted}>
          {t(
            'Describes every imported photo, turns it upright and suggests a rating, which you can take over or ignore. You can then search for what photos show, and tell an assistant what to do.'
          )}
        </p>
        {!state ? null : !state.installed ? (
          <p className={muted}>
            {t('{program} is not installed on the server. This page continues once it is.', {
              program: state.program,
            })}
          </p>
        ) : !state.signed_in ? (
          <SignIn program={state.program} command={state.sign_in_command ?? ''} />
        ) : !state.enabled ? (
          <>
            <p className="text-[13px]">
              <Dot /> {t('Signed in to {program}.', { program: state.program })}
            </p>
            <button
              type="button"
              className={primary}
              disabled={busy}
              onClick={() => onOff.mutate(true)}
            >
              {t('Turn on')}
            </button>
          </>
        ) : (
          <Progress state={state} />
        )}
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
        {state?.enabled && state.signed_in ? <PhoneConsent state={state} /> : null}
        {state?.enabled ? (
          <div className="flex flex-wrap gap-2">
            {state.signed_in && state.new + state.failed > 0 ? (
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => library.mutate()}
              >
                {t('Analyze {value} from before', { value: photos(state.new + state.failed) })}
              </button>
            ) : null}
            {state.signed_in && state.unexplained > 0 ? (
              <button
                type="button"
                className={secondary}
                disabled={busy}
                title={t('An earlier version kept no reasons. Your own stars stay.')}
                onClick={() => again.mutate()}
              >
                {t('Judge {value} again, with reasons', { value: photos(state.unexplained) })}
              </button>
            ) : null}
            <button
              type="button"
              className={secondary}
              disabled={busy}
              onClick={() => onOff.mutate(false)}
            >
              {t('Turn off')}
            </button>
          </div>
        ) : null}
        {failure ? (
          <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
            {failure.message}
          </p>
        ) : null}
      </section>
      {state?.enabled ? <SearchSettings /> : null}
    </>
  )
}

const Dot = () => (
  <span
    aria-hidden="true"
    className="mr-1 inline-block h-2 w-2 rounded-full bg-[var(--river-700,#2C5B58)]"
  />
)

function Progress({ state }: { state: AiState }) {
  const total = state.waiting + state.done
  return (
    <div className="space-y-2">
      <p role="status" className="text-[13px]">
        {state.waiting ? (
          t('{done} of {total} analyzed', {
            done: state.done.toLocaleString(LOCALE),
            total: photos(total),
          })
        ) : (
          <>
            <Dot />{' '}
            {state.done
              ? t('On. {value} analyzed.', { value: photos(state.done) })
              : t('On. New photos are analyzed on import.')}
          </>
        )}
      </p>
      {state.waiting ? (
        <progress aria-label={t('Analyzed photos')} max={total} value={state.done} />
      ) : null}
      {state.problem ? (
        <p className="text-[13px] text-[var(--warning-text,#92400E)]">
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
