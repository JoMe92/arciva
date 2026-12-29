import { Suspense, useMemo, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getAsset } from '../../shared/api/assets'
import { fetchPhotoPlaces, type PhotoPlacesChange, type Place } from '../../shared/api/hub'
import { captureTime } from '../../shared/captureTime'
import { joinTracks, readCoordinates, readGpx, type TrackPoint } from '../../shared/gpsTrack'
import { townName } from '../../features/hub/photoMap'
import SegmentedChoice from '../SegmentedChoice'
import Loading from '../Loading'
import Field from '../Field'
import ModalShell from './ModalShell'
import { t } from '../../shared/i18n'
import NoConnection from '../NoConnection'
import { lazyFile } from '../lazyFile'
import { countPhotos } from '../../shared/countPhotos'
import { formatDateTime } from '../../shared/format'

const PlacePicker = lazyFile(
  () => import('../../features/hub/components/PlacePicker'),
  () => (
    <div className="flex h-64">
      <NoConnection />
    </div>
  )
)
// With the map, because both need its towns.
const loadTowns = async () =>
  (await (await import('../../features/hub/components/useMap')).fetchWorldMap()).towns

const FORM_ID = 'photo-place-form'
type Way = 'map' | 'track' | 'file' | 'none'
const WAYS: { value: Way; label: string }[] = [
  { value: 'map', label: t('Map') },
  { value: 'track', label: t('Track') },
  { value: 'file', label: t('From file') },
  { value: 'none', label: t('None', undefined, 'place') },
]
const HOUR = 60
/** Time zones, in minutes ahead of UTC. */
const OFFSETS = [
  ...Array.from({ length: 27 }, (_, at) => (at - 12) * HOUR),
  ...[-9.5, -3.5, -2.5, 3.5, 4.5, 5.5, 5.75, 6.5, 9.5, 10.5, 12.75].map((hours) => hours * HOUR),
].sort((a, b) => a - b)

function offsetLabel(minutes: number) {
  const [hours, rest] = [Math.floor(Math.abs(minutes) / HOUR), Math.abs(minutes) % HOUR]
  if (!minutes) return 'UTC'
  return `UTC${minutes < 0 ? '−' : '+'}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const shown = ({ latitude, longitude }: Place) => `${latitude}, ${longitude}`
/** On the clock of the camera, to compare with the photos. */
const onClock = ([time]: TrackPoint, offset: number) =>
  formatDateTime((time + offset * 60) * 1000, 'UTC')

type Props = {
  photoIds: string[]
  /** Capture date of the first photo that has one. */
  takenAt?: string | null
  /** Rejects with the reason if the places could not be changed. */
  onChange: (change: PhotoPlacesChange) => Promise<void>
  onClose: () => void
}

/** Where photos were taken: on a map, from a GPS track, or as the file says. */
export default function PhotoPlaceDialog(props: Props) {
  const single = props.photoIds.length === 1
  const [first] = props.photoIds
  const places = useQuery({ queryKey: ['imagehub-places'], queryFn: () => fetchPhotoPlaces() })
  const detail = useQuery({
    queryKey: ['photo-place', first],
    queryFn: () => getAsset(first),
    enabled: single,
    // The map starts with this place, so it must be new and must not change.
    gcTime: 0,
    staleTime: Infinity,
  })
  if (places.isPending || (single && detail.isPending))
    return (
      <ModalShell title={t('Place')} onClose={props.onClose}>
        <Loading>{t('Loading the place…')}</Loading>
      </ModalShell>
    )
  const { latitude, longitude } = detail.data ?? {}
  const before = latitude != null && longitude != null ? { latitude, longitude } : null
  return <PlaceForm {...props} tiles={places.data?.tiles ?? null} before={before} />
}

function PlaceForm({
  photoIds,
  takenAt,
  onChange,
  onClose,
  tiles,
  before,
}: Props & { tiles: Parameters<typeof PlacePicker>[0]['tiles']; before: Place | null }) {
  const count = photoIds.length
  const known = captureTime(takenAt)
  const [way, setWay] = useState<Way>('map')
  const [text, setText] = useState(before ? shown(before) : '')
  const [place, setPlace] = useState(before)
  const [track, setTrack] = useState<TrackPoint[] | null>(null)
  const [files, setFiles] = useState('')
  const [offset, setOffset] = useState(() => {
    // Summer or winter counts as it was when the photo was taken.
    const date = known ? new Date(known) : new Date()
    return Number.isNaN(date.getTime()) ? 0 : 0 - date.getTimezoneOffset()
  })
  const [replace, setReplace] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const word = plain(text)
  const searching = way === 'map' && word.length > 1 && !readCoordinates(text)
  const towns = useQuery({
    queryKey: ['towns'],
    queryFn: loadTowns,
    enabled: searching,
    staleTime: Infinity,
  })
  const found = useMemo(
    () =>
      searching
        ? // The largest come first.
          (towns.data ?? [])
            .filter((town) => [town[0], town[4] ?? ''].some((name) => plain(name).startsWith(word)))
            .slice(0, 5)
        : [],
    [searching, towns.data, word]
  )
  const complete = way === 'map' ? Boolean(place) : way === 'track' ? Boolean(track) : true

  const type = (value: string) => {
    setText(value)
    setPlace(readCoordinates(value))
  }
  const choose = (chosen: Place) => {
    setPlace(chosen)
    setText(shown(chosen))
  }
  const read = async (chosen: File[]) => {
    if (!chosen.length) return
    setError(null)
    try {
      setTrack(
        joinTracks(await Promise.all(chosen.map(async (file) => readGpx(await file.text()))))
      )
      setFiles(chosen.map((file) => file.name).join(', '))
    } catch (reason) {
      setTrack(null)
      setError(reason instanceof Error ? reason.message : t('The file could not be read.'))
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !complete) return
    if (way === 'map' && before && place && shown(before) === shown(place)) return onClose()
    setBusy(true)
    setError(null)
    try {
      await onChange(
        way === 'map'
          ? { place }
          : way === 'track'
            ? { track: { points: track!, utc_offset_minutes: offset, replace } }
            : way === 'file'
              ? { from_file: true }
              : { place: { latitude: null, longitude: null } }
      )
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('The place could not be changed.'))
      setBusy(false)
    }
  }

  return (
    <ModalShell
      title={t('Place')}
      subtitle={count > 1 ? countPhotos(count) : undefined}
      onClose={onClose}
      closeDisabled={busy}
      formId={FORM_ID}
      primaryLabel={busy ? t('Saving…') : t('Save')}
      primaryDisabled={busy || !complete}
    >
      <form id={FORM_ID} onSubmit={submit} className="space-y-4">
        <SegmentedChoice
          label={t('Where the place comes from')}
          name="photo-place-way"
          options={WAYS}
          value={way}
          onChange={(next) => {
            setWay(next)
            setError(null)
          }}
        />
        {way === 'map' ? (
          <>
            <Field label={t('Town or coordinates')}>
              {(field) => (
                <input
                  {...field}
                  value={text}
                  placeholder={t('Lisbon, or 38.71, -9.14')}
                  autoComplete="off"
                  onChange={(event) => type(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || !found.length) return
                    event.preventDefault()
                    choose({ latitude: found[0][1], longitude: found[0][2] })
                  }}
                />
              )}
            </Field>
            {found.length ? (
              <div role="group" aria-label={t('Towns')} className="flex flex-wrap gap-2">
                {found.map((town) => (
                  <button
                    key={`${town[0]}${town[1]}`}
                    type="button"
                    className="btn btn--secondary btn--compact"
                    onClick={() => choose({ latitude: town[1], longitude: town[2] })}
                  >
                    {townName(town)}
                  </button>
                ))}
              </div>
            ) : searching && towns.data ? (
              <p className="field-hint">{t('No town with this name. Tap the map instead.')}</p>
            ) : null}
            <Suspense fallback={<div className="h-64" />}>
              <PlacePicker tiles={tiles} place={place} onPick={choose} />
            </Suspense>
            <p className="field-hint">
              {count > 1
                ? t('Tap the map to choose the place. All photos get the same one.')
                : t('Tap the map to choose the place.')}
            </p>
          </>
        ) : way === 'track' ? (
          <>
            <p className="field-hint">
              {t(
                'Many watches, phones and cameras record where you go. Choose the GPX file, and each photo gets the place at its capture time.'
              )}
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".gpx,application/gpx+xml"
              multiple
              hidden
              aria-label={t('GPX files')}
              onChange={(event) => {
                void read([...(event.target.files ?? [])])
                event.target.value = ''
              }}
            />
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => fileRef.current?.click()}
            >
              {t('Choose GPX files')}
            </button>
            {track ? (
              <p role="status" className="text-body break-words">
                {t('{files}: {value} to {value2}', {
                  files,
                  value: onClock(track[0], offset),
                  value2: onClock(track[track.length - 1], offset),
                })}
              </p>
            ) : null}
            <Field label={t('Time zone of the camera clock')}>
              {(field) => (
                <select
                  {...field}
                  value={offset}
                  onChange={(event) => setOffset(Number(event.target.value))}
                >
                  {[...new Set([...OFFSETS, offset])].map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {offsetLabel(minutes)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {known ? (
              <p className="field-hint">
                {t('First photo: {value}', { value: formatDateTime(`${known}Z`, 'UTC') })}
              </p>
            ) : null}
            <label className="flex min-h-control items-center gap-2.5 text-body">
              <input
                type="checkbox"
                checked={replace}
                onChange={(event) => setReplace(event.target.checked)}
                className="accent-primary"
              />
              {t('Also photos that have a place already')}
            </label>
          </>
        ) : (
          <p className="field-hint">
            {way === 'file'
              ? t(
                  'Takes the place that the phone or the camera stored in the file, if there is one.'
                )
              : t('The photos are not on the map any more.')}
          </p>
        )}
        <p className="field-hint">
          {t('The original files are not changed. Exports have the place only if you include it.')}
        </p>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
      </form>
    </ModalShell>
  )
}
