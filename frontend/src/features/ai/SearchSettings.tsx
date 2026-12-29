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
import StateSign, { type Tone } from '../../components/StateSign'
import SignIn from './SignIn'
import { AI_KEY, SEARCH_KEY, useAi } from './useAi'
import { fromServer, rich, t } from '../../shared/i18n'
import { formatNumber } from '../../shared/format'
import DeleteQuestion from '../../components/DeleteQuestion'
import List, { ListItem, ListRow } from '../../components/List'
import OptionCards, { type OptionCard } from '../../components/OptionCards'
import Section from '../../components/Section'
import SwitchRow from '../../components/SwitchRow'
import LoadFailed from '../../components/LoadFailed'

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
  const [removing, setRemoving] = useState(false)
  const [signingIn, setSigningIn] = useState<Chooser | null>(null)
  const {
    data: state,
    error,
    refetch,
  } = useQuery({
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
  const remove = useMutation({
    mutationFn: deleteServiceKey,
    ...takeAnswer,
    onSettled: () => setRemoving(false),
  })
  if (!state) return error ? <LoadFailed onRetry={refetch}>{error.message}</LoadFailed> : null

  const { service } = state
  const busy = change.isPending || remove.isPending
  const failure = change.error ?? remove.error
  const waitingFor = state.programs.find(({ id, signed_in }) => id === signingIn && !signed_in)
  const withoutPlan = t('Your plan is only used if {service} gives no answer.', { service })
  const choices: (OptionCard<Chooser> & { ready: boolean })[] = [
    ...state.programs.map(({ id, name, installed, signed_in }) => ({
      value: id as Chooser,
      title: name,
      ready: signed_in,
      side:
        installed && !signed_in && signingIn !== id ? (
          <button
            type="button"
            className="btn btn--secondary btn--compact"
            aria-label={t('Sign in to {name}', { name })}
            onClick={() => setSigningIn(id as Chooser)}
          >
            {t('Sign in')}
          </button>
        ) : null,
      text: !installed
        ? t('Not installed on the server.')
        : name === ai?.program
          ? t('Uses your plan, which photos and the assistant need as well.')
          : t('Uses your plan for {name}.', { name }),
    })),
    {
      value: 'service',
      title: service,
      ready: Boolean(state.key),
      text: !state.key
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
  const chosen = choices.find(({ value }) => value === state.chooser)
  const chooser = chosen?.title ?? service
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

  const comparison = t('Comparison by {service}', { service })
  const aboutComparison = (
    <>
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
      <span className="mt-1 block">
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
      </span>
    </>
  )
  const key = (
    <div className="space-y-3">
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
          {removing ? (
            // It cannot be brought back: the key is never shown again.
            <DeleteQuestion
              deleteLabel={t('Remove key')}
              busy={busy}
              onDelete={() => remove.mutate()}
              onKeep={() => setRemoving(false)}
            >
              {t(
                'Remove the key? Searches then work without {service}, and it cannot be shown again.',
                { service }
              )}
            </DeleteQuestion>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn--secondary"
                disabled={busy}
                onClick={() => setEditing(true)}
              >
                {state.key === 'own' ? t('Replace key…') : t('Add {service} key…', { service })}
              </button>
              {state.key === 'own' ? (
                <button
                  type="button"
                  className="btn btn--danger-plain"
                  disabled={busy}
                  onClick={() => setRemoving(true)}
                >
                  {t('Remove key…')}
                </button>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  )

  return (
    <Section
      title={t('Search by meaning')}
      hint={t('A search has two steps. Neither needs a key, and no photo is sent for it.')}
    >
      <StateSign {...status} />
      <Section
        title={t('1. Find candidates')}
        hint={
          state.described && state.described <= state.candidates
            ? t(
                'Up to {count} descriptions are all read in step 2. Only with more of them, the {count} that fit best are picked first.',
                { count: state.candidates }
              )
            : t('Picks up to {count} photos that could fit. All ways that are on count together.', {
                count: state.candidates,
              })
        }
      >
        <List label={t('1. Find candidates')}>
          <ListRow
            title={t('Search words')}
            badges={
              state.described && chosen?.ready ? (
                <StateSign word={t('On')} tone="good" />
              ) : (
                <StateSign word={t('Not ready yet')} tone="quiet" />
              )
            }
            detail={
              compares
                ? t('The words of your question are looked up in the descriptions.')
                : t(
                    'With more than {count} described photos, {chooser} is asked first, to turn your question into search words.',
                    { count: state.candidates, chooser }
                  )
            }
          />
          {state.look ? (
            <ListRow
              title={t('Look of the photos')}
              badges={<StateSign {...looks[state.look]} />}
              detail={
                <>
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
                </>
              }
            />
          ) : null}
          {state.key ? (
            <ListItem>
              <SwitchRow
                label={<span className="font-semibold">{comparison}</span>}
                hint={aboutComparison}
                checked={state.prepare}
                disabled={busy}
                onChange={(prepare) => change.mutate({ prepare })}
              />
              <div className="pb-3 pt-1">{key}</div>
            </ListItem>
          ) : (
            <ListRow
              title={comparison}
              badges={<StateSign word={t('Off')} tone="quiet" />}
              detail={aboutComparison}
            >
              {key}
            </ListRow>
          )}
        </List>
      </Section>
      <Section
        title={t('2. Choose the photos')}
        hint={t(
          'An AI reads description, date and stars of the candidates and decides which photos fit.'
        )}
      >
        <OptionCards
          legend={t('2. Choose the photos')}
          legendHidden
          name="search-chooser"
          options={choices.map(({ ready, ...choice }) => ({ ...choice, disabled: !ready }))}
          value={state.chooser}
          disabled={busy}
          onChange={(next) => change.mutate({ chooser: next })}
        />
        {waitingFor ? (
          <SignIn
            key={waitingFor.id}
            codex={waitingFor.id === 'codex'}
            program={waitingFor.name}
            command={waitingFor.sign_in_command ?? ''}
          />
        ) : null}
        {state.key && state.chooser === 'service' ? (
          <SwitchRow
            label={t('Search by itself')}
            hint={t('When no photo has the words you typed. Each time is billed.')}
            checked={state.by_itself}
            disabled={busy}
            onChange={(by_itself) => change.mutate({ by_itself })}
          />
        ) : null}
      </Section>
      {failure ? <Failure message={failure.message} /> : null}
    </Section>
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
              prepared: formatNumber(state.prepared),
              described: formatNumber(state.described),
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
              { described: formatNumber(state.described), service: state.service }
            )
          : t('After saving, the descriptions of your photos are sent to {service}.', {
              service: state.service,
            })}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn--secondary" onClick={onDone}>
          {t('Cancel')}
        </button>
        <button
          type="submit"
          className="btn btn--secondary"
          disabled={!key.trim() || save.isPending}
        >
          {save.isPending ? t('Checking…') : t('Check and save')}
        </button>
      </div>
    </form>
  )
}
