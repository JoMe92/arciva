import ModalShell from '../../components/modals/ModalShell'
import { SelectMark } from '../../components/SelectMark'
import { withBase } from '../../shared/api/base'
import { thingPicture, type ThingPhoto } from '../../shared/api/things'
import { t } from '../../shared/i18n'
import { photoDateLabel } from '../hub/utils'

export const PHOTO_TILES = 'grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8'

/** A person or thing in one photo. A tap selects it, and its date opens the photo. */
export default function PhotoTile({
  photo,
  selected,
  onToggle,
  disabled = false,
  onOpen,
}: {
  photo: Pick<ThingPhoto, 'thing_id' | 'asset'>
  selected: boolean
  onToggle: (on: boolean) => void
  disabled?: boolean
  onOpen: () => void
}) {
  const { original_filename: filename } = photo.asset
  const date = photoDateLabel(photo.asset)
  const show = t('Show {filename}', { filename })
  return (
    <li className="space-y-1">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={selected}
        aria-label={t('Select {filename}', { filename })}
        onClick={() => onToggle(!selected)}
        className={`relative block aspect-square w-full overflow-hidden rounded-tile bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${selected ? 'ring-2 ring-primary' : ''}`}
      >
        {/* The part with the person or thing, as it is small in many photos. */}
        <img
          src={thingPicture(photo.thing_id)}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
        <span className="absolute right-1.5 top-1.5">
          <SelectMark selected={selected} />
        </span>
      </button>
      <button
        type="button"
        onClick={onOpen}
        title={show}
        aria-label={`${date}, ${show}`}
        className="btn btn--plain btn--compact w-full px-0"
      >
        <span className="truncate">{date}</span>
      </button>
    </li>
  )
}

/** The whole photo, as a face alone often does not say who it is. */
export function LargePhoto({
  asset,
  onClose,
}: {
  asset: ThingPhoto['asset']
  onClose: () => void
}) {
  return (
    <ModalShell
      title={asset.original_filename}
      subtitle={photoDateLabel(asset)}
      onClose={onClose}
      wide
    >
      <img
        src={withBase(asset.preview_url ?? asset.grid_url) ?? undefined}
        alt={asset.original_filename}
        className="mx-auto h-full max-w-full object-contain"
      />
    </ModalShell>
  )
}
