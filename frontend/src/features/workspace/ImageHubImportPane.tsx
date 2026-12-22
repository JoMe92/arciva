import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type { ImageHubAsset, ImageHubProject } from '../../shared/api/hub'
import { withBase } from '../../shared/api/base'
import type { PendingItem } from './importTypes'
import type { HubTile, ImgType } from '../hub/types'
import { photosNotInProject } from '../hub/utils'
import ImageHubBrowser from '../hub/ImageHubBrowser'

type ImageHubImportPaneProps = {
  currentProjectId: string | null
  onSelectionChange: (items: PendingItem[]) => void
  onProjectDirectoryChange?: (directory: Record<string, string>) => void
  resetSignal?: number
  onBack?: () => void
}

function createPendingItems(photos: ImageHubAsset[], folderLabel: string): PendingItem[] {
  const approximateSize = (type: ImgType) => (type === 'RAW' ? 48 * 1024 * 1024 : 12 * 1024 * 1024)
  return photos.map((asset) => {
    const imgType = asset.type === 'RAW' ? 'RAW' : 'JPEG'
    return {
      id: asset.asset_id,
      name: asset.original_filename,
      type: imgType,
      previewUrl: withBase(asset.thumb_url),
      source: 'hub',
      selected: true,
      size: approximateSize(imgType),
      meta: { folder: folderLabel },
    }
  })
}

export default function ImageHubImportPane({
  currentProjectId,
  onSelectionChange,
  onProjectDirectoryChange,
  resetSignal,
  onBack,
}: ImageHubImportPaneProps) {
  // Names the origin of a selected photo in the import summary.
  const [currentFolderLabel, setCurrentFolderLabel] = useState('Library')
  const [selectedItemsMap, setSelectedItemsMap] = useState<Map<string, PendingItem[]>>(
    () => new Map()
  )

  useEffect(() => {
    onSelectionChange(Array.from(selectedItemsMap.values()).flat())
  }, [selectedItemsMap, onSelectionChange])

  // Clear the selection when the reset signal changes, e.g. after an import.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedItemsMap(new Map())
  }, [resetSignal])

  const handleProjectChanged = useCallback((project: ImageHubProject | null) => {
    setCurrentFolderLabel(project?.name ?? 'Library')
  }, [])

  const toggleSelection = useCallback(
    (tileId: string, tile: HubTile) => {
      const names = (tile.primary.projects ?? []).map((project) => [
        project.project_id,
        project.title,
      ])
      onProjectDirectoryChange?.(Object.fromEntries(names))
      setSelectedItemsMap((prev) => {
        const next = new Map(prev)
        if (next.has(tileId)) {
          next.delete(tileId)
        } else {
          // Of a pair, only the photo that is still missing is added.
          const photos = photosNotInProject(tile, currentProjectId)
          next.set(tileId, createPendingItems(photos, currentFolderLabel))
        }
        return next
      })
    },
    [currentFolderLabel, currentProjectId, onProjectDirectoryChange]
  )

  // The two photos of a pair can arrive on different pages. A selected tile
  // that shows both must also add both.
  const completePairs = useCallback(
    (tiles: HubTile[]) =>
      setSelectedItemsMap((prev) => {
        const next = new Map(prev)
        let changed = false
        for (const tile of tiles) {
          const items = prev.get(tile.id)
          if (!items) continue
          const photos = photosNotInProject(tile, currentProjectId)
          if (photos.length <= items.length) continue
          next.set(tile.id, createPendingItems(photos, items[0]?.meta?.folder ?? 'Library'))
          changed = true
        }
        return changed ? next : prev
      }),
    [currentProjectId]
  )

  const selectedIds = useMemo(() => new Set(selectedItemsMap.keys()), [selectedItemsMap])

  return (
    <ImageHubBrowser
      mode="select"
      selectedIds={selectedIds}
      onToggleSelection={toggleSelection}
      onTilesLoaded={completePairs}
      currentProjectId={currentProjectId}
      onBack={onBack}
      onProjectChanged={handleProjectChanged}
      onDateSelectionChanged={setCurrentFolderLabel}
    />
  )
}
