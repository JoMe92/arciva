import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  changeSearch,
  deleteServiceKey,
  getSearch,
  saveServiceKey,
  type Chooser,
  type SearchState,
} from '../../shared/api/ai'
import SignIn from './SignIn'
import { AI_KEY } from './useAi'
import { fromServer, rich, t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'

export const SEARCH_KEY = ['ai-search-settings']

const TENSORX_KEYS = 'https://app.tensorx.ai/dashboard/keys'

const preparing = (state: SearchState | undefined) =>
  Boolean(state?.key && state.prepare && state.prepared < state.described && !state.problem)

/** Who prepares and who answers the search by meaning. */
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
  const change = useMutation({ mutationFn: changeSearch, ...takeAnswer })
  const remove = useMutation({ mutationFn: deleteServiceKey, ...takeAnswer })
  if (!state) return error ? <Failure message={error.message} /> : null

  const busy = change.isPending || remove.isPending
  const failure = change.error ?? remove.error
  const waitingFor = state.programs.find(({ id, signed_in }) => id === signingIn && !signed_in)
  const choices = [
    ...state.programs.map(({ id, name, installed, signed_in }) => ({
      id: id as Chooser,
      name,
      ready: signed_in,
      canSignIn: installed && !signed_in,
      hint: installed
        ? t('Uses your plan, which photos and the assistant need as well.')
        : t('Not installed on the server.'),
    })),
    {
      id: 'service' as Chooser,
      name: state.service,
      ready: Boolean(state.key),
      canSignIn: false,
      hint: state.key ? t('Each search is billed there.') : t('Needs a key.'),
    },
  ]

  return (
    <section className="mt-6 space-y-4 border-t border-border pt-5">
      <div className="space-y-1">
        <h3 className="text-subhead">{t('Search by meaning')}</h3>
        <p className="text-footnote text-text-muted">
          {t('Finds photos by their descriptions. No photo is sent for a search.')}
        </p>
      </div>
      <fieldset disabled={busy} className="space-y-1">
        <legend className="field-label mb-1">{t('Who chooses the photos')}</legend>
        {choices.map(({ id, name, ready, canSignIn, hint }) => (
          <div key={id} className="flex flex-wrap items-center gap-x-3">
            <label className="flex min-h-control min-w-0 flex-1 items-start gap-3 py-1.5 text-body">
              <input
                type="radio"
                name="search-chooser"
                checked={state.chooser === id}
                disabled={!ready}
                onChange={() => change.mutate({ chooser: id })}
                className="mt-1 h-4 w-4 shrink-0 accent-primary"
              />
              <span>
                {name}
                <span className="field-hint block">{hint}</span>
              </span>
            </label>
            {canSignIn && signingIn !== id ? (
              <button
                type="button"
                className="btn btn--secondary btn--compact"
                aria-label={t('Sign in to {name}', { name })}
                onClick={() => setSigningIn(id)}
              >
                {t('Sign in')}
              </button>
            ) : null}
          </div>
        ))}
      </fieldset>
      {waitingFor ? (
        <SignIn program={waitingFor.name} command={waitingFor.sign_in_command ?? ''} />
      ) : null}
      <div className="space-y-3">
        <h4 className="field-label">
          {t('Faster search with {service}', { service: state.service })}
        </h4>
        {state.problem ? (
          <p role="status" className="message message--warning">
            {t('{problem} Until then, searches work without it.', {
              problem: fromServer(state.problem),
            })}
          </p>
        ) : null}
        {editing ? (
          <KeyForm state={state} onDone={() => setEditing(false)} takeAnswer={takeAnswer} />
        ) : (
          <>
            <KeyStatus state={state} />
            {state.key ? (
              <label className="flex min-h-control items-center justify-between gap-3 text-body">
                <span>
                  {rich(
                    'Prepare searches with {service}<0>Descriptions and questions are sent there, never photos.</0>',
                    [<span className="field-hint block" />],
                    { service: state.service }
                  )}
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  checked={state.prepare}
                  disabled={busy}
                  onChange={(event) => change.mutate({ prepare: event.target.checked })}
                />
              </label>
            ) : null}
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
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn--secondary"
                disabled={busy}
                onClick={() => setEditing(true)}
              >
                {state.key === 'own'
                  ? t('Replace key')
                  : t('Add {service} key', { service: state.service })}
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
          </>
        )}
      </div>
      {failure ? <Failure message={failure.message} /> : null}
    </section>
  )
}

const Failure = ({ message }: { message: string }) => (
  <p role="alert" className="field-error">
    {message}
  </p>
)

function KeyStatus({ state }: { state: SearchState }) {
  if (!state.key)
    return (
      <p className="text-footnote text-text-muted">
        {t(
          'Optional. With your own key, {service} finds the candidates, so the program above has less to do. {service} bills you for it.',
          { service: state.service }
        )}
      </p>
    )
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
