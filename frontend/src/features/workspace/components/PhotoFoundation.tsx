import { FILM_PROFILES } from '../film/profiles'
import type { FilmKind } from '../film/types'
import { isQuickFixGroupDefault, type QuickFixState } from '../quickFixState'
import { useEditPanel } from './editContext'
import { TOOLS } from './editTools'
import { LookPreview } from './LookPreview'
import { profileTitle, type ProfilePhoto } from './ProfileTool'
import { count, t } from '../../../shared/i18n'

const FILM_KINDS: Record<FilmKind, string> = {
  color: t('Color negative'),
  bw: t('B&W negative'),
  slide: t('Slide'),
}

/** How the file became a photo, in a few words. */
function developmentOf(photo: ProfilePhoto | null, { film, profile }: QuickFixState): string {
  if (film) {
    const name = FILM_PROFILES.find(({ id }) => id === film.profile)?.name
    return name ? `${FILM_KINDS[film.kind]} · ${name}` : FILM_KINDS[film.kind]
  }
  if (photo?.type !== 'RAW') return 'JPEG'
  return `RAW · ${profile.own?.name ?? profileTitle(profile.id)}`
}

/** How many tools have changed the photo. The first half of the line says the development. */
function countChanges(state: QuickFixState): number {
  const groups = new Set(TOOLS.flatMap(({ group }) => group ?? []))
  for (const other of ['film', 'profile', 'calibration', 'layers'] as const) groups.delete(other)
  return [...groups].filter((group) => !isQuickFixGroupDefault(state, group)).length
}

/**
 * The photo below all layers. It is no layer: it cannot be moved, hidden or deleted, and what it
 * looks like is a real picture.
 */
export function PhotoFoundation({ chosen, onChoose }: { chosen: boolean; onChoose: () => void }) {
  const { photo, saved } = useEditPanel()
  const src = photo?.thumbSrc ?? photo?.previewSrc
  const changes = countChanges(saved)
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onChoose}
      className="photo-foundation"
      data-testid="photo-foundation"
    >
      <span className="photo-foundation__picture">
        {photo && src ? (
          <LookPreview
            photoId={photo.id}
            src={src}
            name="foundation"
            look={saved}
            film={saved.film}
          />
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-footnote font-semibold">{t('Photo')}</span>
        <span className="flex gap-2 text-caption text-text-muted">
          <span className="min-w-0 flex-1 truncate">{developmentOf(photo, saved)}</span>
          <span className="flex-shrink-0">
            {changes ? count(changes, '{n} change', '{n} changes') : t('No changes')}
          </span>
        </span>
      </span>
    </button>
  )
}
