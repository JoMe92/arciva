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

/** Turns on what the server finds in photos on its own, without sending them anywhere. */
export default function RecognitionSettings() {
  const { data: state, error } = useRecognition(true)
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
  const failure = act.error ?? (state ? null : error)
  const total = state ? state.waiting + state.done : 0
  const older = state ? state.new + state.failed : 0

  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('People and things')}</h3>
      <p className="text-footnote text-text-muted">
        {t(
          'Finds what is in new photos, and where else it is. This happens on your server, or on computers that its owner has connected as helpers. Nothing is sent to anybody else. The first time, it loads about 740 MB of models from the internet.'
        )}
      </p>
      {CHOICES.map(({ key, label, hint, lost }) => (
        <div key={key} className="space-y-1">
          <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
            {label}
            <input
              type="checkbox"
              role="switch"
              className="switch"
              aria-describedby={`recognition-${key}`}
              checked={state?.[key] ?? false}
              disabled={!state || act.isPending}
              onChange={(event) => (event.target.checked ? change(key, true) : setLeaving(key))}
            />
          </label>
          <p id={`recognition-${key}`} className="text-caption text-text-muted">
            {hint}
          </p>
          {leaving === key ? (
            <div role="alert" className="message message--warning space-y-2">
              <p>{t('{lost} This cannot be undone.', { lost })}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  onClick={() => setLeaving(null)}
                >
                  {t('Cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn--danger btn--compact"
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
      {state?.things || state?.people ? (
        <div className="space-y-2">
          <p role="status" className="text-footnote">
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
          {state.problem ? (
            <p className="text-footnote text-warning-text">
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
          <div className="flex flex-wrap gap-2">
            {older ? (
              <button
                type="button"
                className="btn btn--secondary"
                disabled={act.isPending}
                title={t(
                  'Runs in the background. On a small computer, a large library takes days.'
                )}
                onClick={() => act.mutate(scanLibrary)}
              >
                {t('Look at {older} from before', { older: photos(older) })}
              </button>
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
        </div>
      ) : null}
      <PhoneKinds />
      {failure ? (
        <p role="alert" className="field-error">
          {failure.message}
        </p>
      ) : null}
    </section>
  )
}
