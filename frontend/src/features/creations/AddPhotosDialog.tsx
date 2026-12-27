import { useCallback, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import type { ImageHubAsset } from '../../shared/api/hub'
import ImageHubBrowser from '../hub/ImageHubBrowser'
import { withDetails } from '../hub/lightPhotos'
import type { HubTile } from '../hub/types'
import { countLabel } from '../hub/utils'
import { t } from '../../shared/i18n'

/** Chooses photos of the library for a page. */
export default function AddPhotosDialog({
  most,
  videos = false,
  onAdd,
  onClose,
}: {
  /** So many still fit on the page. */
  most: number
  /** Whether videos can be chosen as well. */
  videos?: boolean
  onAdd: (photos: ImageHubAsset[]) => Promise<void>
  onClose: () => void
}) {
  const [chosen, setChosen] = useState<Map<string, ImageHubAsset>>(() => new Map())
  const select = useCallback(
    (tiles: HubTile[], selected: boolean) =>
      setChosen((before) => {
        const next = new Map(before)
        for (const { id, primary } of tiles) {
          if (!selected) next.delete(id)
          // Only a film can play a video.
          else if (videos || primary.type !== 'VIDEO') next.set(id, primary)
        }
        return next
      }),
    [videos]
  )
  const ids = useMemo(() => new Set(chosen.keys()), [chosen])
  const tooMany = chosen.size > most
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const add = async () => {
    setBusy(true)
    setError(null)
    try {
      await onAdd(await withDetails([...chosen.values()]))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '')
      setBusy(false)
    }
  }
  return createPortal(
    <ModalShell
      title={videos ? t('Add photos and videos') : t('Add photos')}
      wide
      onClose={onClose}
      onPrimary={() => void add()}
      primaryLabel={
        busy
          ? t('Adding…')
          : chosen.size
            ? t('Add {value}', { value: countLabel(chosen.size) })
            : t('Add photos')
      }
      primaryDisabled={!chosen.size || tooMany || busy}
    >
      <div className="flex h-full flex-col gap-2">
        <div className="flex min-h-0 flex-1 flex-col">
          <ImageHubBrowser mode="select" serverOnly selectedIds={ids} onSelect={select} />
        </div>
        {error !== null ? (
          <p role="alert" className="field-error">
            {t('Could not add the photos. {error}', { error })}
          </p>
        ) : null}
        {tooMany ? (
          <p role="alert" className="field-error">
            {t('Only {most} more fit on this page.', { most: countLabel(most) })}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
