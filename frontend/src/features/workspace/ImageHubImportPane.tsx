import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ImageHubAsset } from '../../shared/api/hub'
import type { HubTile } from '../hub/types'
import { photosNotInProject } from '../hub/utils'
import ImageHubBrowser from '../hub/ImageHubBrowser'

type ImageHubImportPaneProps = {
  currentProjectId: string | null
  onSelectionChange: (photos: ImageHubAsset[]) => void
}

export default function ImageHubImportPane({
  currentProjectId,
  onSelectionChange,
}: ImageHubImportPaneProps) {
  const [selected, setSelected] = useState<Map<string, ImageHubAsset[]>>(() => new Map())

  useEffect(() => {
    onSelectionChange(Array.from(selected.values()).flat())
  }, [selected, onSelectionChange])

  const select = useCallback(
    (tiles: HubTile[], chosen: boolean) =>
      setSelected((prev) => {
        const next = new Map(prev)
        for (const tile of tiles) {
          // Of a pair, only the photo that is still missing is added.
          if (chosen) next.set(tile.id, photosNotInProject(tile, currentProjectId))
          else next.delete(tile.id)
        }
        return next
      }),
    [currentProjectId]
  )

  // The two photos of a pair can arrive on different pages. A selected tile
  // that shows both must also add both.
  const completePairs = useCallback(
    (tiles: HubTile[]) =>
      setSelected((prev) => {
        const next = new Map(prev)
        let changed = false
        for (const tile of tiles) {
          const before = prev.get(tile.id)
          if (!before) continue
          const photos = photosNotInProject(tile, currentProjectId)
          if (photos.length <= before.length) continue
          next.set(tile.id, photos)
          changed = true
        }
        return changed ? next : prev
      }),
    [currentProjectId]
  )

  const selectedIds = useMemo(() => new Set(selected.keys()), [selected])

  return (
    <ImageHubBrowser
      mode="select"
      selectedIds={selectedIds}
      onSelect={select}
      onTilesLoaded={completePairs}
      currentProjectId={currentProjectId}
    />
  )
}
