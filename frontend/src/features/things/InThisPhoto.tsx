import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { fetchAlike, fetchThings, thingPicture, type Thing } from '../../shared/api/things'
import { thingsKey } from './keys'
import MarkDialog from './MarkDialog'
import { thingName } from './names'
import ThingDialog from './ThingDialog'
import { useRecognition } from './useRecognition'
import { t } from '../../shared/i18n'

const STATUS = {
  waiting: t('Arciva will look at this photo soon.'),
  failed: t('This photo could not be looked at.'),
  done: t('Nothing was found.'),
  none: t('Arciva has not looked at this photo yet. You can start this in the settings.'),
}

function Alike({ assetId }: { assetId: string }) {
  const navigate = useNavigate()
  const alike = useMutation({
    mutationFn: () => fetchAlike(assetId),
    onSuccess: ({ photos }) => navigate('/library', { state: { alike: photos } }),
  })
  return (
    <>
      <button
        type="button"
        className="btn btn--secondary btn--compact"
        disabled={alike.isPending}
        onClick={() => alike.mutate()}
      >
        {t('Photos that look like this')}
      </button>
      {alike.error ? (
        <p role="alert" className="field-error">
          {alike.error.message}
        </p>
      ) : null}
    </>
  )
}

/** The people, animals and things in a photo. Shows nothing while the recognition is off. */
export default function InThisPhoto({ assetId }: { assetId: string }) {
  const { data: recognition } = useRecognition()
  const enabled = Boolean(recognition?.things || recognition?.people)
  const { data } = useQuery({
    queryKey: thingsKey(assetId),
    queryFn: () => fetchThings(assetId),
    enabled,
    refetchInterval: ({ state }) => (state.data?.status === 'waiting' ? 5_000 : false),
  })
  const [open, setOpen] = useState<Thing | null>(null)
  const [marking, setMarking] = useState(false)
  if (!recognition || !enabled || !data) return null

  return (
    <section aria-label={t('In this photo')} className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-subhead">{t('In this photo')}</h3>
        <button
          type="button"
          className="btn btn--plain btn--compact"
          onClick={() => setMarking(true)}
        >
          {t('Mark something')}
        </button>
      </div>
      {data.things.length ? (
        <ul className="flex flex-wrap gap-2">
          {data.things.map((thing) => {
            const name = thingName(thing)
            // A guess can be told apart from what the user said.
            const guess = Boolean(thing.subject?.name) && !thing.confirmed
            return (
              <li key={thing.id} className="w-20">
                <button
                  type="button"
                  onClick={() => setOpen(thing)}
                  aria-label={guess ? t('{name}, a suggestion', { name }) : name}
                  className="group flex w-full flex-col items-center gap-1 rounded-item focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <img
                    src={thingPicture(thing.id)}
                    alt=""
                    loading="lazy"
                    className={`h-16 w-16 border border-border object-cover group-hover:border-border-strong ${thing.kind === 'person' ? 'rounded-full' : 'rounded-item'}`}
                  />
                  <span
                    className={`line-clamp-2 w-full text-center text-caption [overflow-wrap:anywhere] ${guess ? 'text-ai' : ''}`}
                  >
                    {name}
                    {guess ? '?' : ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-footnote text-text-muted">{STATUS[data.status ?? 'none']}</p>
      )}
      {recognition.things && data.status === 'done' ? <Alike assetId={assetId} /> : null}
      {marking ? (
        <MarkDialog
          assetId={assetId}
          known={data.things}
          recognition={recognition}
          onMarked={(thing) => {
            setMarking(false)
            setOpen(thing)
          }}
          onClose={() => setMarking(false)}
        />
      ) : null}
      {open ? <ThingDialog thing={open} onClose={() => setOpen(null)} /> : null}
    </section>
  )
}
