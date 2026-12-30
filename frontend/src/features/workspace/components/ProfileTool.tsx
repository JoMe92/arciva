import Loading from '../../../components/Loading'
import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  fetchPhotoProfiles,
  fetchProfileNames,
  profilePreviewUrl,
  type CameraProfile,
  type Development,
} from '../../../shared/api/profiles'
import { fromServer, t } from '../../../shared/i18n'
import { formatNumber } from '../../../shared/format'
import LoadFailed from '../../../components/LoadFailed'
import { chooseWithArrows, tabStops } from '../../../components/choiceKeys'

const headingClasses = 'mb-2 text-xs font-medium text-[var(--text-muted,#6B645B)]'
const noteClasses = 'text-xs text-[var(--text-muted,#6B645B)]'

/** Reading a RAW file is work, so not for photos that are only passed by. */
const SETTLED_MS = 300

/** A name for the closed tool, which has not asked the server. */
export const profileTitle = (id: string | null) =>
  id
    ? id
        .split('-')
        .slice(1)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ')
    : t('Arciva Standard')

export type ProfilePhoto = {
  id: string
  type: 'JPEG' | 'RAW' | 'VIDEO'
  onPhone?: boolean
  reduced?: boolean
  previewSrc?: string | null
  thumbSrc?: string | null
  /** Of the original, if they are known. */
  pixelWidth?: number | null
  aspectRatio?: number | null
}

/** Chooses how the RAW file becomes a picture. All other edits come after it. */
export function ProfileTool({
  photo,
  value,
  replaced = false,
  development,
  disabled,
  onChange,
}: {
  photo: ProfilePhoto
  /** Null for the standard profile. */
  value: string | null
  /** A profile of the user counts instead. */
  replaced?: boolean
  /** Calibration and white balance of the photo, for the small pictures. */
  development?: Development
  disabled: boolean
  onChange: (profile: string | null) => void
}) {
  const [settledOn, setSettledOn] = useState<string | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setSettledOn(photo.id), SETTLED_MS)
    return () => clearTimeout(timer)
  }, [photo.id])
  const names = useQuery({
    enabled: settledOn === photo.id,
    queryKey: ['photo-profiles', photo.id, 'names'],
    queryFn: ({ signal }) => fetchProfileNames(photo.id, signal),
    staleTime: Infinity,
    retry: false,
  })
  const checked = useQuery({
    enabled: settledOn === photo.id,
    // Most photos beside each other are from one camera: its profiles stay in place.
    placeholderData: keepPreviousData,
    queryKey: ['photo-profiles', photo.id],
    queryFn: ({ signal }) => fetchPhotoProfiles(photo.id, signal),
    staleTime: Infinity,
  })
  const { isError, refetch } = checked
  // The names are there long before the file is read.
  const early = checked.isPlaceholderData || !checked.data ? names.data : undefined
  const data = early ?? checked.data
  const isPlaceholderData = !early && checked.isPlaceholderData
  const [allShown, setAllShown] = useState(false)
  // An edit can be copied or restored after the catalog was loaded. Only look up
  // a missing ID, keeping the camera's own catalog in place throughout.
  const matches = (profile: CameraProfile) => profile.id === value || profile.previous?.id === value
  const listed = data?.profiles.find(matches)
  const missing =
    data?.available && !isPlaceholderData && !replaced && !listed ? value : null
  const copied = useQuery({
    enabled: !!missing && settledOn === photo.id,
    queryKey: ['photo-profiles', photo.id, 'copied', missing],
    queryFn: async ({ signal }) => {
      const result = await fetchProfileNames(photo.id, signal, missing ?? undefined)
      return result.profiles.find(matches) ?? null
    },
    staleTime: Infinity,
    retry: false,
  })

  if (isError) {
    return <LoadFailed onRetry={refetch}>{t('The profiles could not be loaded.')}</LoadFailed>
  }
  if (!data) return <Loading>{t('Loading the profiles…')}</Loading>
  if (!data.available) {
    return (
      <p className={noteClasses}>
        {t('This RAW file cannot be developed. You see and edit the picture the camera made.')}
      </p>
    )
  }

  const [standard, ...others] = data.profiles
  // The look that was set in the camera is what most people compare with.
  const own = others
    .filter((profile) => profile.in_camera)
    .sort((a, b) => Number(b.id === data.used) - Number(a.id === data.used))
  const newer = others.filter((profile) => !profile.in_camera)
  const saved = listed ?? copied.data
  const current =
    saved?.previous?.id === value
      ? {
          ...saved.previous,
          name: t('v1 · {name}', { name: saved.name }),
          in_camera: saved.in_camera,
        }
      : saved
  if (current && !replaced && !data.profiles.includes(current)) {
    // A different maker does not belong under “other cameras of this maker”.
    if (copied.data || current.in_camera) own.push(current)
    else newer.push(current)
  }
  // Also after the profile was copied from a photo of another camera.
  const newerShown = allShown || newer.some((profile) => profile.id === value)

  const lookingUp = missing && copied.isPending
  const isChosen = (profile: CameraProfile) =>
    !replaced && !lookingUp && (current ?? standard) === profile
  const shownProfiles = [standard, ...own, ...(newerShown ? newer : [])]
  const stops = tabStops(shownProfiles, isChosen)
  const option = (profile: CameraProfile) => {
    const id = profile === standard ? null : profile.id
    const active = isChosen(profile)
    const used = !isPlaceholderData && profile.id === data.used
    return (
      <button
        key={profile.id}
        type="button"
        role="radio"
        aria-checked={active}
        tabIndex={stops[shownProfiles.indexOf(profile)]}
        aria-label={[
          // In the order in which it is seen.
          used && t('In camera'),
          profile.name,
          !profile.measured && t('approximated'),
        ]
          .filter(Boolean)
          .join(', ')}
        title={`${profile.name}: ${fromServer(profile.description)}`}
        disabled={disabled || isPlaceholderData}
        onClick={() => onChange(id)}
        className={`flex min-w-0 flex-col overflow-hidden rounded-xl border text-left disabled:opacity-60 ${
          active
            ? 'border-[var(--primary,#A56A4A)] bg-[var(--sand-100,#F3EBDD)] ring-1 ring-[var(--primary,#A56A4A)]'
            : 'border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)]'
        }`}
      >
        <span className="relative block aspect-[3/2] w-full bg-[var(--surface-muted,#F3EBDD)]">
          {isPlaceholderData ? null : (
            <img
              src={
                profilePreviewUrl(
                  photo.previewSrc,
                  { ...development, profile: profile.id },
                  'thumb'
                ) ?? undefined
              }
              alt=""
              loading="lazy"
              decoding="async"
              // The photo itself comes first.
              fetchPriority="low"
              draggable={false}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          {used ? (
            <span className="badge badge--photo absolute left-1 top-1">{t('In camera')}</span>
          ) : null}
        </span>
        <span className="block truncate px-2 py-1.5 text-[12px] font-semibold text-[var(--text,#1F1E1B)]">
          {profile.name}
          {profile.measured ? null : (
            <span aria-hidden="true" className="font-normal text-[var(--text-muted,#6B645B)]">
              {' '}
              ≈
            </span>
          )}
        </span>
      </button>
    )
  }

  const shown = current ?? standard
  return (
    <div
      role="radiogroup"
      aria-label={t('Camera profile')}
      onKeyDown={chooseWithArrows}
      className="space-y-4"
    >
      {data.colors_known ? null : (
        <p role="note" className={noteClasses}>
          {data.camera
            ? t(
                'Arciva does not know the {camera} yet. The colors are those of a similar camera and may be a little off.',
                { camera: data.camera }
              )
            : t(
                'Arciva does not know this camera yet. The colors are those of a similar camera and may be a little off.'
              )}
        </p>
      )}
      {data.automatic && !isPlaceholderData ? (
        <p className={noteClasses}>{t('The camera was set to “Auto”.')}</p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">{[standard, ...own].map(option)}</div>
      {newer.length ? (
        newerShown ? (
          <div>
            <h4 className={headingClasses}>{t('From other cameras of this maker')}</h4>
            <div className="grid grid-cols-2 gap-2">{newer.map(option)}</div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAllShown(true)}
            className="btn btn--secondary btn--compact w-full"
          >
            {t('Show {length} from other cameras', { length: formatNumber(newer.length) })}
          </button>
        )
      ) : null}
      <p className={noteClasses}>
        {replaced || lookingUp ? null : (
          <>
            <span className="font-semibold">{shown.name}:</span> {fromServer(shown.description)}.
          </>
        )}
        {shownProfiles.some((profile) => !profile.measured)
          ? ` ${t('≈ marks an approximation. The other profiles were measured from photos.')}`
          : null}
      </p>
    </div>
  )
}
