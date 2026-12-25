import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchColorProfiles, type ColorProfile, type Triple } from '../../shared/api/colorProfiles'
import {
  fetchPhotoProfiles,
  profilePreviewUrl,
  type CalibrationValues,
  type Development,
  type OwnProfile,
} from '../../shared/api/profiles'
import { calibrationForEdits, filmForEdits, kelvinText, PROFILES_KEY } from './colorValues'
import { rich, t } from '../../shared/i18n'

const headingClasses = 'mb-2 text-xs font-medium text-text-muted'

const useProfiles = () => useQuery({ queryKey: PROFILES_KEY, queryFn: fetchColorProfiles })

/** The films that the user has made profiles of, beside those that Arciva brings along. */
export function OwnFilms({
  previewSrc,
  value,
  development,
  disabled,
  onChange,
}: {
  previewSrc?: string | null
  value: OwnProfile | undefined
  /** Calibration and white balance of the photo, for the small pictures. */
  development?: Development
  disabled: boolean
  onChange: (profile: OwnProfile) => void
}) {
  const { data = [] } = useProfiles()
  const films: { key: string; profile: OwnProfile }[] = data.flatMap((film: ColorProfile) =>
    film.kind === 'film' && film.film?.look && film.film.source === 'raw'
      ? { key: film.id, profile: filmForEdits(film, film.film.look) }
      : []
  )
  // The profile was changed or deleted since, or belongs to another account.
  const isCurrent = (profile: OwnProfile) =>
    JSON.stringify(profile.look) === JSON.stringify(value?.look)
  if (value && !films.some(({ profile }) => isCurrent(profile)))
    films.unshift({ key: 'of this photo', profile: value })
  if (!films.length) return null
  return (
    <div role="radiogroup" aria-label={t('Your films')}>
      <h4 className={headingClasses}>{t('Your films')}</h4>
      <div className="grid grid-cols-2 gap-2">
        {films.map(({ key, profile }) => {
          const active = Boolean(value) && isCurrent(profile)
          const preview = { ...development, ownProfile: profile }
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(profile)}
              className={`flex min-w-0 flex-col overflow-hidden rounded-item border text-left disabled:opacity-60 ${
                active
                  ? 'border-primary bg-surface-muted ring-1 ring-primary'
                  : 'border-border bg-surface'
              }`}
            >
              <span className="relative block aspect-[3/2] w-full bg-surface-muted">
                <img
                  src={profilePreviewUrl(previewSrc, preview, 'thumb') ?? undefined}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </span>
              <span className="block truncate px-2 py-1.5 text-caption font-semibold text-text">
                {profile.name}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Which calibration a RAW photo has, and the way to a new one. */
export function CalibrationTool({
  photoId,
  calibration,
  neutral,
  disabled,
  onChange,
  onUseChart,
}: {
  photoId: string
  calibration: CalibrationValues | null
  neutral: Triple | null
  disabled: boolean
  onChange: (change: { camera?: CalibrationValues | null; neutral?: Triple | null }) => void
  /** Without it, charts cannot be read here. */
  onUseChart?: () => void
}) {
  const { data = [], isError } = useProfiles()
  // Asked by the tool for the profiles above.
  const { data: photo } = useQuery({
    enabled: false,
    queryKey: ['photo-profiles', photoId],
    queryFn: ({ signal }) => fetchPhotoProfiles(photoId, signal),
  })
  const camera = photo?.camera
  const own = data.filter((profile) => profile.kind === 'calibration')
  // Those of other cameras would make the colors wrong.
  const offered = own.filter((profile) => !camera || !profile.camera || profile.camera === camera)
  const values = offered.map(calibrationForEdits)
  const same = (one: CalibrationValues) =>
    JSON.stringify(one.lights) === JSON.stringify(calibration?.lights)
  const current = calibration ? values.findIndex(same) : -1
  const older = calibration && current < 0

  return (
    <div className="space-y-3">
      <h4 className="text-xs font-medium text-text-muted">{t('Calibration with a color chart')}</h4>
      {offered.length || calibration ? (
        <label className="field-label">
          <span className="sr-only">{t('Calibration')}</span>
          <select
            className="field"
            disabled={disabled}
            value={older ? 'older' : current >= 0 ? offered[current].id : ''}
            onChange={(event) =>
              onChange({ camera: values.find(({ id }) => id === event.target.value) ?? null })
            }
          >
            <option value="">{t('No calibration')}</option>
            {older ? (
              <option value="older">{t('{name} (as applied)', { name: calibration.name })}</option>
            ) : null}
            {offered.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
                {profile.calibration
                  ? ` · ${profile.calibration.lights
                      .map((light) => light.label ?? kelvinText(light.kelvin))
                      .join(', ')}`
                  : ''}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {neutral ? (
        <div className="flex min-h-control items-center justify-between gap-2 text-caption">
          <span>{t('White balance from a color chart')}</span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ neutral: null })}
            className="btn btn--plain btn--compact"
          >
            {t('Remove')}
          </button>
        </div>
      ) : null}
      {onUseChart ? (
        <button
          type="button"
          disabled={disabled}
          onClick={onUseChart}
          className="btn btn--secondary w-full"
        >
          {t('Use a color chart…')}
        </button>
      ) : null}
      <p className="text-xs text-text-muted">
        {isError
          ? rich(
              'Your calibrations could not be loaded. For a photo that shows a ColorChecker Classic. <0>Manage color profiles</0>',
              [<Link to="/color-profiles" className="font-semibold underline" />]
            )
          : rich('For a photo that shows a ColorChecker Classic. <0>Manage color profiles</0>', [
              <Link to="/color-profiles" className="font-semibold underline" />,
            ])}
      </p>
    </div>
  )
}
