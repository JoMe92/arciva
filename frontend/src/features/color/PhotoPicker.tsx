import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import type { ImageHubAsset } from '../../shared/api/hub'
import ImageHubBrowser from '../hub/ImageHubBrowser'
import type { HubTile } from '../hub/types'
import { t } from '../../shared/i18n'

/** Chooses one photo of the library. */
export function PhotoPicker({
  title,
  subtitle,
  raw,
  onChoose,
  onClose,
}: {
  title: string
  subtitle: string
  /** Which file of a RAW photo and its JPEG is meant. */
  raw: boolean
  onChoose: (photo: ImageHubAsset) => void
  onClose: () => void
}) {
  const [tile, setTile] = useState<HubTile | null>(null)
  const select = useCallback((tiles: HubTile[], selected: boolean) => {
    // The last one counts, so that another tap changes the choice.
    if (selected) setTile(tiles.at(-1) ?? null)
    else setTile((before) => (tiles.some(({ id }) => id === before?.id) ? null : before))
  }, [])
  const files = tile ? [tile.primary, ...(tile.secondary ? [tile.secondary] : [])] : []
  const photo = files.find(({ type }) => (type === 'RAW') === raw) ?? files[0]
  const isVideo = photo?.type === 'VIDEO'
  const unsuitable = raw && photo && photo.type !== 'RAW'

  return createPortal(
    <ModalShell
      title={title}
      subtitle={subtitle}
      wide
      onClose={onClose}
      onPrimary={() => photo && onChoose(photo)}
      primaryLabel={t('Read the chart')}
      primaryDisabled={!photo || isVideo || unsuitable}
    >
      <div className="flex h-full flex-col gap-2">
        <div className="flex min-h-0 flex-1 flex-col">
          <ImageHubBrowser
            mode="select"
            single
            startWith={raw ? 'RAW' : undefined}
            serverOnly
            selectedIds={new Set(tile ? [tile.id] : [])}
            onSelect={select}
          />
        </div>
        {isVideo || unsuitable ? (
          <p role="status" className="message message--warning">
            {isVideo ? t('Choose a photo, not a video.') : t('Choose a RAW photo here.')}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
