import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import EmptyState from '../../../components/EmptyState'
import LoadFailed from '../../../components/LoadFailed'
import NoConnection from '../../../components/NoConnection'
import ProgressState from '../../../components/ProgressState'
import SegmentedChoice from '../../../components/SegmentedChoice'
import {
  findPortraits,
  type PortraitPart,
  type PortraitPerson,
} from '../../../shared/api/editTools'
import { formatNumber } from '../../../shared/format'
import { useSeconds } from '../../../shared/hooks/useSeconds'
import { count, t } from '../../../shared/i18n'
import PeopleIcon from '../../../shared/icons/PeopleIcon'
import { MASK_COLORS, useMaskDisplay } from '../layers/maskDisplay'
import { portraitName } from '../layers/portrait'
import { CheckIcon, MinusIcon, PlusIcon } from './icons'
import { LineIcon, PATHS } from './maskIcons'

type Props = {
  assetId: string
  url: string
  free: number
  disabled?: boolean
  onCancel: () => void
  /** One-based, and omitted from layer names for just one person. */
  onCreate: (parts: PortraitPart[], person: number | null) => void
}

/** Closing the picker aborts a pending search and releases its masks. */
export function PortraitPicker(props: Props) {
  const { assetId, url, onCancel } = props
  const { data, error, isPaused, refetch } = useQuery({
    queryKey: ['portrait-masks', assetId, url],
    queryFn: ({ signal }) => findPortraits(assetId, signal),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  })

  if (error)
    return (
      <LoadFailed onRetry={refetch}>
        {'status' in error ? error.message : t('Arciva could not find the portrait areas.')}
      </LoadFailed>
    )
  if (!data) return <Searching paused={isPaused} onCancel={onCancel} />
  if (!data.length)
    return (
      <div role="status">
        <EmptyState icon={<PeopleIcon />} title={t('No face found')}>
          {t('Choose Brush under Tools to paint the mask yourself.')}
        </EmptyState>
      </div>
    )
  return <Areas key={assetId} people={data} {...props} />
}

function Searching({ paused, onCancel }: { paused: boolean; onCancel: () => void }) {
  const [since] = useState(Date.now)
  const seconds = useSeconds(paused ? null : since)
  const cancel = (
    <button type="button" className="btn btn--secondary btn--compact" onClick={onCancel}>
      {t('Cancel')}
    </button>
  )
  if (paused)
    return (
      <div className="text-center">
        <NoConnection />
        {cancel}
      </div>
    )
  return (
    <ProgressState icon={<PeopleIcon />} title={t('Looking for portrait areas…')} action={cancel}>
      <p className="text-footnote text-text-muted">
        {t('The first time, your server downloads about 22 MB.')}
      </p>
      <span className="text-footnote tabular-nums">{t('{value} s', { value: seconds })}</span>
    </ProgressState>
  )
}

function Areas({
  people,
  url,
  free,
  disabled,
  onCancel,
  onCreate,
}: Props & { people: PortraitPerson[] }) {
  const [person, setPerson] = useState(0)
  const [selected, setSelected] = useState<PortraitPart[]>([])
  const { parts, box } = people[person]
  const several = people.length > 1
  const full = selected.length >= free
  return (
    <div className="flex flex-col gap-3 short:flex-row">
      <Preview
        box={box}
        url={url}
        parts={selected.length ? selected : parts}
        selected={!!selected.length}
      />
      <div className="min-w-0 flex-1 space-y-3">
        {several ? (
          <SegmentedChoice
            label={t('Person')}
            name="portrait-person"
            wraps
            options={people.map((_, at) => ({
              value: String(at),
              label: t('Person {number}', { number: formatNumber(at + 1) }),
            }))}
            value={String(person)}
            onChange={(at) => {
              setPerson(Number(at))
              setSelected([])
            }}
          />
        ) : null}
        <fieldset className="min-w-0">
          <legend className="mb-2 text-footnote">
            {t('Each selected area gets its own layer.')}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {parts.map((part) => {
              const active = selected.includes(part)
              return (
                <button
                  key={part.kind}
                  type="button"
                  aria-pressed={active}
                  disabled={!active && full}
                  onClick={() =>
                    setSelected(
                      active ? selected.filter((item) => item !== part) : [...selected, part]
                    )
                  }
                  className="chip min-w-0 px-3 [overflow-wrap:anywhere]"
                >
                  {active ? (
                    <CheckIcon aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <LineIcon path={PATHS.plus} className="h-4 w-4" />
                  )}
                  {portraitName(part.kind)}
                </button>
              )
            })}
          </div>
          {free < parts.length ? (
            <p className="field-hint">
              {count(free, 'Room for {n} more layer.', 'Room for {n} more layers.')}
            </p>
          ) : null}
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn--secondary btn--compact" onClick={onCancel}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary btn--compact"
            disabled={disabled || !selected.length || selected.length > free}
            onClick={() => onCreate(selected, several ? person + 1 : null)}
          >
            <span aria-live="polite">
              {selected.length
                ? count(selected.length, 'Create {n} layer', 'Create {n} layers')
                : t('Create layers')}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}

/** SVG reads the brightness of a grayscale PNG as coverage. Each PNG, like the preview,
 * shows the whole upright photo, so fitting both into the same box keeps the edges aligned. */
function Preview({
  box,
  url,
  parts,
  selected,
}: {
  url: string
  parts: PortraitPart[]
  selected: boolean
  box: PortraitPerson['box']
}) {
  const [close, setClose] = useState(false)
  const [x, y, w, h] = box
  const label = close ? t('Fit the photo') : t('Look closely')
  const prefix = useId()
  const [display] = useMaskDisplay()
  const { rgb } = MASK_COLORS.find(({ value }) => value === display.color)!
  return (
    <div className="relative h-48 overflow-hidden rounded-item bg-photo-backdrop sm:h-56 short:sticky short:top-0 short:h-40 short:w-2/5">
      <div
        className={close ? 'absolute top-1/2 left-1/2 w-max' : 'relative h-full'}
        style={
          close
            ? {
                height: `${100 / (h * 1.35)}%`,
                transform: `translate(${-(x + w / 2) * 100}%, ${-(y + h / 2) * 100}%)`,
              }
            : undefined
        }
      >
        <img
          src={url}
          alt={selected ? t('Selected areas') : t('Detected areas')}
          className={`h-full object-contain text-on-photo ${close ? 'w-auto max-w-none' : 'w-full'}`}
        />
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
          fill={`rgb(${rgb.join(' ')})`}
          opacity={selected ? 0.55 : 0.3}
        >
          {parts.map(({ kind, png }) => (
            <g key={kind}>
              <mask id={`${prefix}-${kind}`}>
                <image width="100%" height="100%" href={`data:image/png;base64,${png}`} />
              </mask>
              <rect width="100%" height="100%" mask={`url(#${prefix}-${kind})`} />
            </g>
          ))}
        </svg>
      </div>
      <button
        type="button"
        className="icon-button icon-button--photo absolute right-2 bottom-2"
        title={label}
        aria-label={label}
        onClick={() => setClose(!close)}
      >
        {close ? <MinusIcon className="h-5 w-5" /> : <PlusIcon className="h-5 w-5" />}
      </button>
    </div>
  )
}
