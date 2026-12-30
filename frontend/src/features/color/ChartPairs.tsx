import { useId, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import LoadFailed from '../../components/LoadFailed'
import DeleteQuestion from '../../components/DeleteQuestion'
import { getAsset } from '../../shared/api/assets'
import { withBase } from '../../shared/api/base'
import type { ChartPair, ColorChart, FilmDocument } from '../../shared/api/colorProfiles'
import type { ImageHubAsset } from '../../shared/api/hub'
import { PairChartDialog } from './PairChartDialog'
import { PhotoPicker } from './PhotoPicker'
import { t } from '../../shared/i18n'
import { fixed } from '../../shared/language'

type Side = 'camera' | 'picture'
type Task = { pair: number; side: Side; photo?: ImageHubAsset }
export const MAX_PAIRS = 30

export const isComplete = (pair: ChartPair) => Boolean(pair.camera && pair.picture)

const stopsText = (stops: number) => {
  const rounded = Math.round(stops * 10) / 10
  return rounded
    ? t('{stops} stops', { stops: `${rounded < 0 ? '−' : '+'}${fixed(Math.abs(rounded), 1)}` })
    : t('as measured')
}

const TITLES: Record<FilmDocument['source'], Record<Side, string>> = {
  raw: { camera: t('RAW photo'), picture: t('Film') },
  picture: { camera: t('Start'), picture: t('Goal') },
}

function Slot({
  title,
  photoId,
  filled,
  label,
  onClick,
}: {
  title: string
  photoId?: string | null
  filled: boolean
  label: string
  onClick: () => void
}) {
  const description = useId()
  const { data, isError, refetch } = useQuery({
    queryKey: ['chart-photo', photoId],
    queryFn: () => getAsset(photoId!),
    enabled: Boolean(photoId),
    staleTime: Infinity,
    retry: false,
  })
  const thumb = withBase(data?.thumb_url)
  const unavailable = filled && photoId && isError && !data
  return (
    <div role="group" aria-label={label} className="min-w-0 space-y-2">
      <button
        type="button"
        onClick={onClick}
        aria-label={
          filled ? t('Change the photo: {label}', { label }) : `${t('Choose a photo…')} ${label}`
        }
        aria-describedby={description}
        className={`choice-tile w-full ${filled ? '' : 'border-dashed border-border-strong bg-surface-subtle'}`}
      >
        <span className="flex aspect-[3/2] w-full items-center justify-center bg-surface-muted text-footnote text-text-muted">
          {thumb ? (
            <img src={thumb} alt="" className="h-full w-full object-cover" />
          ) : filled ? (
            t('Chart read')
          ) : (
            t('Choose a photo…')
          )}
        </span>
        <span className="block px-3 py-2">
          <span className="block text-footnote font-semibold">{title}</span>
          {!unavailable ? (
            <span id={description} className="block truncate text-caption text-text-muted">
              {!filled
                ? t('Missing')
                : !photoId
                  ? t('The photo is gone, its colors are kept.')
                  : (data?.original_filename ?? t('Reading the filename…'))}
            </span>
          ) : null}
        </span>
      </button>
      {unavailable ? (
        <LoadFailed onRetry={() => refetch()}>
          <span id={description}>{t('Photo unavailable. Its colors are kept.')}</span>
        </LoadFailed>
      ) : null}
    </div>
  )
}

/** Photos of the same chart in the same light: by the camera, and on film. */
export function ChartPairs({
  pairs,
  source,
  exposures,
  onChange,
}: {
  pairs: ChartPair[]
  source: FilmDocument['source']
  /** In stops, for the complete pairs. */
  exposures: number[]
  onChange: (pairs: ChartPair[]) => void
}) {
  const [task, setTask] = useState<Task | null>(null)
  const [removing, setRemoving] = useState<ChartPair | null>(null)
  const kept = useRef<ChartPair | null>(null)
  const titles = TITLES[source]
  // An empty one at the end is where the next exposure goes.
  const last = pairs.at(-1)
  const shown = !last || (isComplete(last) && pairs.length < MAX_PAIRS) ? [...pairs, {}] : pairs

  const use = (photo: ImageHubAsset, chart: ColorChart) => {
    if (!task || !chart.reading) return
    const { reading } = chart
    const { side } = task
    const values: ChartPair =
      side === 'camera'
        ? {
            // The calibration takes away what is special about this camera.
            camera: source === 'raw' ? reading.calibrated : reading.colors,
            camera_used: reading.used,
            camera_photo: photo.asset_id,
          }
        : {
            picture: reading.colors,
            picture_used: reading.used,
            picture_photo: photo.asset_id,
          }
    onChange(shown.map((pair, index) => (index === task.pair ? { ...pair, ...values } : pair)))
    setTask(null)
  }

  const role = task?.side === 'camera' && source === 'raw' ? 'camera' : 'picture'
  const complete = pairs.filter(isComplete)
  return (
    <>
      <ul className="space-y-4">
        {shown.map((pair, index) => {
          const stops = exposures[complete.indexOf(pair)]
          return (
            <li key={index} className="space-y-2">
              <div className="flex min-h-control items-center justify-between gap-2">
                <h3 className="text-body font-semibold">
                  {index < pairs.length || !pairs.length
                    ? t('Exposure {value}', { value: index + 1 })
                    : t('One more exposure')}
                  {stops !== undefined && isComplete(pair) ? (
                    <span className="ml-2 font-normal text-text-muted">{stopsText(stops)}</span>
                  ) : null}
                </h3>
                {index < pairs.length && removing !== pair ? (
                  <button
                    type="button"
                    ref={(button) => {
                      if (button && kept.current === pair) {
                        kept.current = null
                        button.focus()
                      }
                    }}
                    onClick={() => setRemoving(pair)}
                    aria-label={t('Remove exposure {value}', { value: index + 1 })}
                    className="btn btn--danger-plain btn--compact"
                  >
                    {t('Remove')}
                  </button>
                ) : null}
              </div>
              {removing === pair ? (
                <DeleteQuestion
                  deleteLabel={t('Remove')}
                  deleteName={t('Remove exposure {value}', { value: index + 1 })}
                  onDelete={() => {
                    setRemoving(null)
                    onChange(pairs.filter((_, other) => other !== index))
                  }}
                  onKeep={() => {
                    kept.current = pair
                    setRemoving(null)
                  }}
                >
                  {t(
                    'Exposure {value} will be removed from this profile. The photos stay in your library.',
                    {
                      value: index + 1,
                    }
                  )}
                </DeleteQuestion>
              ) : null}
              <div className="grid max-w-lg grid-cols-2 gap-3">
                {(['camera', 'picture'] as const).map((side) => (
                  <Slot
                    key={side}
                    title={titles[side]}
                    label={t('{value}, exposure {value2}', {
                      value: titles[side],
                      value2: index + 1,
                    })}
                    photoId={pair[`${side}_photo`]}
                    filled={Boolean(pair[side])}
                    onClick={() => setTask({ pair: index, side })}
                  />
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      {task && !task.photo ? (
        <PhotoPicker
          title={t('Choose a photo')}
          subtitle={t('{value}, with the color chart', { value: titles[task.side] })}
          raw={role === 'camera'}
          onChoose={(photo) => setTask({ ...task, photo })}
          onClose={() => setTask(null)}
        />
      ) : null}
      {task?.photo ? (
        <PairChartDialog
          photo={task.photo}
          role={role}
          onUse={(chart) => use(task.photo!, chart)}
          onBack={() => setTask({ pair: task.pair, side: task.side })}
          onClose={() => setTask(null)}
        />
      ) : null}
    </>
  )
}
