import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  scanLibrary,
  stopScanning,
  switchRecognition,
  type RecognitionState,
} from '../../shared/api/things'
import { RECOGNITION_KEY, refreshThings } from './keys'
import { useRecognition } from './useRecognition'
import PhoneKinds from './PhoneKinds'
import { fromServer, t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'
import { countPhotos as photos } from '../../shared/countPhotos'
import Section from '../../components/Section'
import StateSign, { type Tone } from '../../components/StateSign'
import SwitchRow from '../../components/SwitchRow'
import LoadFailed from '../../components/LoadFailed'

const CHOICES = [
  {
    key: 'things',
    label: t('Find animals and things'),
    hint: t(
      'For example every photo with a bicycle, or with this bicycle. The search by meaning then also finds photos by what they look like.'
    ),
    lost: t('All animals and things that were found, and their names, will be deleted.'),
  },
  {
    key: 'people',
    label: t('Recognise people'),
    hint: t(
      'Arciva remembers what faces look like, which is biometric data. If you take photos for others, you usually need the consent of the people in them.'
    ),
    lost: t('What Arciva knows about faces, and the names of people, will be deleted.'),
  },
] as const
type Key = (typeof CHOICES)[number]['key']

/** What it does at this moment, in one word. */
const sign = ({ problem, waiting }: RecognitionState): { word: string; tone: Tone } =>
  problem
    ? { word: t('Waiting'), tone: 'warning' }
    : waiting
      ? { word: t('Working'), tone: 'good' }
      : { word: t('Ready'), tone: 'good' }

/** Turns on what the server finds in photos on its own, without sending them anywhere. */
export default function RecognitionSettings() {
  const { data: state, error, refetch } = useRecognition(true)
  const queryClient = useQueryClient()
  const [leaving, setLeaving] = useState<Key | null>(null)
  const act = useMutation({
    mutationFn: (action: () => Promise<RecognitionState>) => action(),
    onSuccess: (next) => {
      queryClient.setQueryData(RECOGNITION_KEY, next)
      setLeaving(null)
      return refreshThings(queryClient)
    },
  })
  const change = (key: Key, on: boolean) => {
    if (!state) return
    const { things, people } = state
    act.mutate(() => switchRecognition({ things, people, [key]: on }))
  }
  const failure = act.error
  const total = state ? state.waiting + state.done : 0
  const older = state ? state.new + state.failed : 0

  return (
    <Section
      title={t('People and things')}
      hint={t(
        'Finds what is in new photos, and where else it is. This happens on your server, or on computers that its owner has connected as helpers. Nothing is sent to anybody else. The first time, it loads about 740 MB of models from the internet.'
      )}
    >
      {CHOICES.map(({ key, label, hint, lost }) => (
        <div key={key} className="space-y-1">
          <SwitchRow
            label={label}
            hint={hint}
            checked={state?.[key] ?? false}
            disabled={!state || act.isPending}
            onChange={(on) => (on ? change(key, true) : setLeaving(key))}
          />
          {leaving === key ? (
            <div role="alert" className="message message--warning space-y-2">
              <p>{t('{lost} This cannot be undone.', { lost })}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  onClick={() => setLeaving(null)}
                >
                  {t('Keep')}
                </button>
                <button
                  type="button"
                  className="btn btn--danger-plain btn--compact"
                  disabled={act.isPending}
                  onClick={() => change(key, false)}
                >
                  {t('Turn off and delete')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ))}
      {/* An older server does not know it, and would ignore the switch. */}
      {(state?.things || state?.people) && state.tell_names !== undefined ? (
        <SwitchRow
          label={t('Tell the assistant the names')}
          hint={t(
            'It then finds “Anna by the lake” in the chat. The names go to Claude or ChatGPT with your request, what Arciva knows about faces never does.'
          )}
          checked={state.tell_names}
          disabled={act.isPending}
          onChange={(on) =>
            act.mutate(() =>
              switchRecognition({ things: state.things, people: state.people, tell_names: on })
            )
          }
        />
      ) : null}
      {state?.things || state?.people ? (
        <div className="space-y-2">
          <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote">
            <StateSign {...sign(state)} />
            {state.waiting
              ? t('{done} of {total} done', {
                  done: state.done.toLocaleString(LOCALE),
                  total: photos(total),
                })
              : state.done
                ? t('{value} done.', { value: photos(state.done) })
                : t('New photos are looked at after the import.')}
          </p>
          {state.waiting ? (
            <progress aria-label={t('Photos that were looked at')} max={total} value={state.done} />
          ) : null}
          {state.graphics ? (
            <p className="text-footnote text-text-muted">
              {t('Runs on the graphics card: {name}', { name: state.graphics })}
            </p>
          ) : null}
          {state.problem ? (
            <p role="status" className="message message--warning">
              {t('{problem} Photos wait and continue by themselves.', {
                problem: fromServer(state.problem),
              })}
            </p>
          ) : null}
          {state.failed ? (
            <p className="text-footnote text-text-muted">
              {t('{value} could not be looked at.', { value: photos(state.failed) })}
            </p>
          ) : null}
          {older ? (
            <div className="space-y-1">
              <button
                type="button"
                className="btn btn--secondary"
                disabled={act.isPending}
                onClick={() => act.mutate(scanLibrary)}
              >
                {t('Look at {older} from before', { older: photos(older) })}
              </button>
              <p className="text-footnote text-text-muted">
                {t('Runs in the background. On a small computer, a large library takes days.')}
              </p>
            </div>
          ) : null}
          {state.waiting ? (
            <button
              type="button"
              className="btn btn--plain"
              disabled={act.isPending}
              onClick={() => act.mutate(stopScanning)}
            >
              {t('Stop')}
            </button>
          ) : null}
        </div>
      ) : null}
      {error && !state ? <LoadFailed onRetry={refetch}>{error.message}</LoadFailed> : null}
      <PhoneKinds />
      {failure ? (
        <p role="alert" className="field-error">
          {failure.message}
        </p>
      ) : null}
    </Section>
  )
}
