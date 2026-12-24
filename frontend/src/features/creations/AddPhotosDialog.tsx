import { useCallback, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import type { ImageHubAsset } from '../../shared/api/hub'
import ImageHubBrowser from '../hub/ImageHubBrowser'
import type { HubTile } from '../hub/types'
import { countLabel } from '../hub/utils'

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
  const [busy, setBusy] = useState(false)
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
  return createPortal(
    <ModalShell
      title={videos ? 'Add photos and videos' : 'Add photos'}
      wide
      onClose={onClose}
      onPrimary={() => {
        setBusy(true)
        void onAdd([...chosen.values()])
      }}
      primaryLabel={
        busy ? 'Adding…' : chosen.size ? `Add ${countLabel(chosen.size)}` : 'Add photos'
      }
      primaryDisabled={!chosen.size || tooMany || busy}
    >
      <div className="flex h-full flex-col gap-2">
        <div className="flex min-h-0 flex-1 flex-col">
          <ImageHubBrowser mode="select" selectedIds={ids} onSelect={select} />
        </div>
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
