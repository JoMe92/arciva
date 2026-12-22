import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type { ImageHubAsset, ImageHubProject } from '../../shared/api/hub'
import { withBase } from '../../shared/api/base'
import type { PendingItem } from './importTypes'
import type { HubTile, ImgType } from '../hub/types'
import ImageHubBrowser from '../hub/ImageHubBrowser'

type ImageHubImportPaneProps = {
  currentProjectId: string | null
  onSelectionChange: (items: PendingItem[]) => void
  onProjectDirectoryChange?: (directory: Record<string, string>) => void
  resetSignal?: number
  onBack?: () => void
}

function createPendingItems(tile: HubTile, folderLabel: string): PendingItem[] {
  const entries: PendingItem[] = []
  const approximateSize = (type: ImgType) => (type === 'RAW' ? 48 * 1024 * 1024 : 12 * 1024 * 1024)
  const pushItem = (asset: ImageHubAsset) => {
    const imgType = asset.type === 'RAW' ? 'RAW' : 'JPEG'
    entries.push({
      id: asset.asset_id,
      name: asset.original_filename,
      type: imgType,
      previewUrl: withBase(asset.thumb_url),
      source: 'hub',
      selected: true,
      size: approximateSize(imgType),
      meta: { folder: folderLabel },
    })
  }
  pushItem(tile.primary)
  if (tile.secondary) pushItem(tile.secondary)
  return entries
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
          next.set(tileId, createPendingItems(tile, currentFolderLabel))
        }
        return next
      })
    },
    [currentFolderLabel, onProjectDirectoryChange]
  )

  const selectedIds = useMemo(() => new Set(selectedItemsMap.keys()), [selectedItemsMap])

  return (
    <ImageHubBrowser
      mode="select"
      selectedIds={selectedIds}
      onToggleSelection={toggleSelection}
      currentProjectId={currentProjectId}
      onBack={onBack}
      onProjectChanged={handleProjectChanged}
      onDateSelectionChanged={setCurrentFolderLabel}
    />
  )
}
