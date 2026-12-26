import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  changeSearch,
  deleteServiceKey,
  getSearch,
  saveServiceKey,
  type Chooser,
  type SearchState,
} from '../../shared/api/ai'
import StateSign, { type Tone } from '../../components/StateSign'
import SignIn from './SignIn'
import { AI_KEY, useAi } from './useAi'
import { fromServer, rich, t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'

export const SEARCH_KEY = ['ai-search-settings']

const TENSORX_KEYS = 'https://app.tensorx.ai/dashboard/keys'
/** The prices in the texts are those of this service. The server can use another one. */
const WITH_PRICES = 'TensorX'
const HINT = 'text-caption text-text-muted'

const preparing = (state: SearchState | undefined) =>
  Boolean(state?.key && state.prepare && state.prepared < state.described && !state.problem)
/** The server compares once 9 of 10 have a vector, see `photo_vectors.nearest`. */
const enoughPrepared = ({ prepared, described }: SearchState) =>
  described > 0 && prepared >= 0.9 * described

/**
 * The ways in which a search by meaning finds photos, and who decides which of them fit.
 * It has to be plain that none of this needs a key: the key only adds one more way.
 */
export default function SearchSettings() {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [signingIn, setSigningIn] = useState<Chooser | null>(null)
  const { data: state, error } = useQuery({
    queryKey: SEARCH_KEY,
    queryFn: getSearch,
    retry: false,
    refetchInterval: ({ state: { data } }) => (signingIn || preparing(data) ? 5_000 : false),
  })
  const takeAnswer = {
    onSuccess: (next: SearchState) => {
      queryClient.setQueryData(SEARCH_KEY, next)
      void queryClient.invalidateQueries({ queryKey: AI_KEY })
    },
  }
  const { data: ai } = useAi()
  const change = useMutation({ mutationFn: changeSearch, ...takeAnswer })
  const remove = useMutation({ mutationFn: deleteServiceKey, ...takeAnswer })
  if (!state) return error ? <Failure message={error.message} /> : null

  const { service } = state
  const busy = change.isPending || remove.isPending
  const failure = change.error ?? remove.error
  const waitingFor = state.programs.find(({ id, signed_in }) => id === signingIn && !signed_in)
  const withoutPlan = t('Your plan is only used if {service} gives no answer.', { service })
  const choices = [
    ...state.programs.map(({ id, name, installed, signed_in }) => ({
      id: id as Chooser,
      name,
      ready: signed_in,
      canSignIn: installed && !signed_in,
      hint: !installed
        ? t('Not installed on the server.')
        : name === ai?.program
          ? t('Uses your plan, which photos and the assistant need as well.')
          : t('Uses your plan for {name}.', { name }),
    })),
    {
      id: 'service' as Chooser,
      name: service,
      ready: Boolean(state.key),
      canSignIn: false,
      hint: !state.key
        ? t('Needs a key, see step 1.')
        : state.key === 'own'
          ? `${
              service === WITH_PRICES
                ? t('{service} bills about 1 US cent per search (December 2026).', { service })
                : t('{service} bills each search.', { service })
            } ${withoutPlan}`
          : `${t('With the key of this server.')} ${withoutPlan}`,
    },
  ]
  const chosen = choices.find(({ id }) => id === state.chooser)
  const chooser = chosen?.name ?? service
  const status: { word: string; tone: Tone } = !chosen?.ready
    ? { word: t('{chooser} is not ready, see step 2.', { chooser }), tone: 'warning' }
    : state.described
      ? { word: t('Ready, with {chooser}', { chooser }), tone: 'good' }
      : { word: t('No photo has a description yet'), tone: 'quiet' }
  // Until then, the chosen program still makes the search words.
  const compares = Boolean(state.key && state.prepare && !state.problem && enoughPrepared(state))
  const looks: Record<NonNullable<SearchState['look']>, { word: string; tone: Tone }> = {
    on: { word: t('On'), tone: 'good' },
    waiting: { word: t('Not ready yet'), tone: 'quiet' },
    off: { word: t('Off'), tone: 'quiet' },
  }

  return (
    <section className="mt-6 space-y-5 border-t border-border pt-5">
      <div className="space-y-1">
        <h3 className="text-subhead">{t('Search by meaning')}</h3>
        <p className="text-footnote text-text-muted">
          {t('A search has two steps. Neither needs a key, and no photo is sent for it.')}
        </p>
        <StateSign {...status} />
      </div>
      <div className="space-y-2">
        <div>
          <h4 id="search-ways" className="text-body font-semibold">
            {t('1. Find candidates')}
          </h4>
          <p className="field-hint">
            {state.described && state.described <= state.candidates
              ? t(
                  'Up to {count} descriptions are all read in step 2. Only with more of them, the {count} that fit best are picked first.',
                  { count: state.candidates }
                )
              : t(
                  'Picks up to {count} photos that could fit. All ways that are on count together.',
                  { count: state.candidates }
                )}
          </p>
        </div>
        <ul aria-labelledby="search-ways" className="divide-y divide-border border-y border-border">
          <Way
            name={t('Search words')}
            state={
              state.described && chosen?.ready ? (
                <StateSign word={t('On')} tone="good" />
              ) : (
                <StateSign word={t('Not ready yet')} tone="quiet" />
              )
            }
          >
            <p className={HINT}>
              {compares
                ? t('The words of your question are looked up in the descriptions.')
                : t(
                    'With more than {count} described photos, {chooser} is asked first, to turn your question into search words.',
                    { count: state.candidates, chooser }
                  )}
            </p>
          </Way>
          {state.look ? (
            <Way name={t('Look of the photos')} state={<StateSign {...looks[state.look]} />}>
              <p className={HINT}>
                {t(
                  'Compared on your server, free and without sending anything. Also finds photos without a description.'
                )}
                {state.look === 'off'
                  ? ` ${t('You can turn it on below, with {name}.', {
                      name: t('“{name}”', { name: t('Find animals and things') }),
                    })}`
                  : null}
                {state.look === 'waiting'
                  ? ` ${t('It starts by itself, once the server has loaded its model and looked at photos.')}`
                  : null}
              </p>
            </Way>
          ) : null}
          <Way
            name={t('Comparison by {service}', { service })}
            state={<StateSign word={t('Off')} tone="quiet" />}
            control={
              state.key ? (
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  aria-describedby="search-comparison"
                  checked={state.prepare}
                  disabled={busy}
                  onChange={(event) => change.mutate({ prepare: event.target.checked })}
                />
              ) : null
            }
          >
            <p id="search-comparison" className={HINT}>
              {state.key ? null : `${t('Optional: searches work without it.')} `}
              {state.chooser === 'service'
                ? t(
                    '{service} compares the meaning of your question with every description, in place of search words.',
                    { service }
                  )
                : t(
                    '{service} compares the meaning of your question with every description. With more than {count} of them, {chooser} is then asked once per search instead of twice.',
                    { service, chooser, count: state.candidates }
                  )}
            </p>
            <p className={HINT}>
              {state.key === 'server'
                ? null
                : `${
                    service === WITH_PRICES
                      ? t(
                          '{service} bills you about 7 US cents once for 10,000 photos, and next to nothing per search (December 2026).',
                          { service }
                        )
                      : t('{service} bills you for it.', { service })
                  } `}
              {t('Descriptions and questions are sent there, never photos.')}
            </p>
            {state.problem ? (
              <p role="status" className="message message--warning">
                {t('{problem} Until then, searches work without it.', {
                  problem: fromServer(state.problem),
                })}
              </p>
            ) : null}
            {editing ? (
              <div className="pt-2">
                <KeyForm state={state} onDone={() => setEditing(false)} takeAnswer={takeAnswer} />
              </div>
            ) : (
              <div className="space-y-2 pt-1">
                <KeyStatus state={state} />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={busy}
                    onClick={() => setEditing(true)}
                  >
                    {state.key === 'own' ? t('Replace key') : t('Add {service} key', { service })}
                  </button>
                  {state.key === 'own' ? (
                    <button
                      type="button"
                      className="btn btn--danger-plain"
                      disabled={busy}
                      onClick={() => remove.mutate()}
                    >
                      {t('Remove key')}
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </Way>
        </ul>
      </div>
      <fieldset disabled={busy}>
        <legend className="text-body font-semibold">{t('2. Choose the photos')}</legend>
        <p className="field-hint">
          {t(
            'An AI reads description, date and stars of the candidates and decides which photos fit.'
          )}
        </p>
        <div className="mt-2 space-y-2">
          {choices.map(({ id, name, ready, canSignIn, hint }) => (
            <div
              key={id}
              className="flex items-center rounded-card border border-border has-checked:border-primary has-checked:bg-surface-subtle"
            >
              <label className="flex min-w-0 flex-1 cursor-pointer gap-3 p-3 text-body has-disabled:cursor-default">
                <input
                  type="radio"
                  name="search-chooser"
                  checked={state.chooser === id}
                  disabled={!ready}
                  onChange={() => change.mutate({ chooser: id })}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                />
                <span>
                  {name}
                  <span className={`block ${HINT}`}>{hint}</span>
                </span>
              </label>
              {canSignIn && signingIn !== id ? (
                <button
                  type="button"
                  className="btn btn--secondary btn--compact mr-3 shrink-0"
                  aria-label={t('Sign in to {name}', { name })}
                  onClick={() => setSigningIn(id)}
                >
                  {t('Sign in')}
                </button>
              ) : null}
            </div>
          ))}
          {state.key && state.chooser === 'service' ? (
            <label className="flex min-h-control items-center justify-between gap-3 text-body">
              <span>
                {rich(
                  'Search by itself<0>When no photo has the words you typed. Each time is billed.</0>',
                  [<span className="field-hint block" />]
                )}
              </span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                checked={state.by_itself}
                disabled={busy}
                onChange={(event) => change.mutate({ by_itself: event.target.checked })}
              />
            </label>
          ) : null}
        </div>
      </fieldset>
      {waitingFor ? (
        <SignIn program={waitingFor.name} command={waitingFor.sign_in_command ?? ''} />
      ) : null}
      {failure ? <Failure message={failure.message} /> : null}
    </section>
  )
}

/** One way to find candidates: what it is called, whether it is on, and what it does. */
function Way({
  name,
  state,
  control,
  children,
}: {
  name: string
  state: ReactNode
  /** Turns the way on and off. Without it, the state is only shown. */
  control?: ReactNode
  children: ReactNode
}) {
  const row = 'flex items-center justify-between gap-x-3 text-body'
  return (
    <li className="space-y-1.5 py-3">
      {control ? (
        <label className={`${row} -my-2 min-h-control`}>
          {name}
          {control}
        </label>
      ) : (
        <div className={`${row} flex-wrap`}>
          {name}
          {state}
        </div>
      )}
      {children}
    </li>
  )
}

const Failure = ({ message }: { message: string }) => (
  <p role="alert" className="field-error">
    {message}
  </p>
)

function KeyStatus({ state }: { state: SearchState }) {
  if (!state.key) return null
  return (
    <div className="space-y-2 text-footnote">
      <p>
        {state.key === 'own' ? (
          <>
            {rich('Your key ends in <0>{end}</0>.', [<span className="font-mono" />], {
              end: state.key_end,
            })}
          </>
        ) : (
          t('The key is provided by this server.')
        )}
      </p>
      {preparing(state) ? (
        <>
          <p role="status">
            {t('{prepared} of {described} descriptions prepared', {
              prepared: state.prepared.toLocaleString(LOCALE),
              described: state.described.toLocaleString(LOCALE),
            })}
          </p>
          <progress
            aria-label={t('Prepared descriptions')}
            max={state.described}
            value={state.prepared}
          />
          {enoughPrepared(state) ? null : (
            <p className={HINT}>
              {t('Until nearly all are prepared, searches work as without a key.')}
            </p>
          )}
        </>
      ) : null}
    </div>
  )
}

function KeyForm({
  state,
  onDone,
  takeAnswer,
}: {
  state: SearchState
  onDone: () => void
  takeAnswer: { onSuccess: (next: SearchState) => void }
}) {
  const [key, setKey] = useState('')
  const save = useMutation({
    mutationFn: saveServiceKey,
    onSuccess: (next) => {
      takeAnswer.onSuccess(next)
      onDone()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (key.trim()) save.mutate(key.trim())
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {window.isSecureContext === false ? (
        <p className="message message--warning">
          {t(
            'This connection is not encrypted. Others in the network could read the key. Open Arciva with HTTPS or on the computer it runs on.'
          )}
        </p>
      ) : null}
      <div>
        <label className="field-label">
          {t('{service} key', { service: state.service })}
          <input
            className="field font-mono"
            type="password"
            // Password managers would otherwise offer the password of Arciva.
            autoComplete="new-password"
            autoFocus
            enterKeyHint="done"
            spellCheck={false}
            value={key}
            onChange={(event) => setKey(event.target.value)}
            aria-invalid={save.error ? true : undefined}
            aria-describedby={save.error ? 'service-key-error' : 'service-key-hint'}
          />
        </label>
        {save.error ? (
          <p id="service-key-error" role="alert" className="field-error">
            {save.error.message}
          </p>
        ) : null}
        <p id="service-key-hint" className="field-hint">
          {state.service === 'TensorX' ? (
            <>
              {rich('Best create <0>a key only for Arciva</0>, with a spend limit.', [
                <a href={TENSORX_KEYS} target="_blank" rel="noreferrer" className="underline" />,
              ])}{' '}
            </>
          ) : null}
          {t('It is stored encrypted and never shown again.')}
        </p>
      </div>
      <p className="text-footnote text-text-muted">
        {state.described
          ? t(
              'After saving, {described} descriptions are sent to {service} once, and later those of new photos.',
              { described: state.described.toLocaleString(LOCALE), service: state.service }
            )
          : t('After saving, the descriptions of your photos are sent to {service}.', {
              service: state.service,
            })}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn--primary" disabled={!key.trim() || save.isPending}>
          {save.isPending ? t('Checking…') : t('Check and save')}
        </button>
        <button type="button" className="btn btn--secondary" onClick={onDone}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  )
}
