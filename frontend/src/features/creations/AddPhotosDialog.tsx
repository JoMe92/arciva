import { useCallback, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import type { ImageHubAsset } from '../../shared/api/hub'
import ImageHubBrowser from '../hub/ImageHubBrowser'
import { withDetails } from '../hub/lightPhotos'
import type { HubTile } from '../hub/types'
import { countLabel } from '../hub/utils'

/** Chooses photos of the library for a page. */
export default function AddPhotosDialog({
  most,
  onAdd,
  onClose,
}: {
  /** So many still fit on the page. */
  most: number
  onAdd: (photos: ImageHubAsset[]) => void
  onClose: () => void
}) {
  const [chosen, setChosen] = useState<Map<string, ImageHubAsset>>(() => new Map())
  const select = useCallback(
    (tiles: HubTile[], selected: boolean) =>
      setChosen((before) => {
        const next = new Map(before)
        for (const { id, primary } of tiles) {
          if (!selected) next.delete(id)
          // A page cannot play a video.
          else if (primary.type !== 'VIDEO') next.set(id, primary)
        }
        return next
      }),
    []
  )
  const ids = useMemo(() => new Set(chosen.keys()), [chosen])
  const tooMany = chosen.size > most
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const add = async () => {
    setBusy(true)
    setError(null)
    try {
      onAdd(await withDetails([...chosen.values()]))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '')
      setBusy(false)
    }
  }
  return createPortal(
    <ModalShell
      title="Add photos"
      wide
      onClose={onClose}
      onPrimary={() => void add()}
      primaryLabel={chosen.size ? `Add ${countLabel(chosen.size)}` : 'Add photos'}
      primaryDisabled={!chosen.size || tooMany || busy}
    >
      <div className="flex h-full flex-col gap-2">
        <div className="flex min-h-0 flex-1 flex-col">
          <ImageHubBrowser mode="select" selectedIds={ids} onSelect={select} />
        </div>
        {error !== null ? (
          <p role="alert" className="field-error">
            Could not add the photos. {error}
          </p>
        ) : null}
        {tooMany ? (
          <p role="alert" className="field-error">
            Only {countLabel(most)} more fit on this page.
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
