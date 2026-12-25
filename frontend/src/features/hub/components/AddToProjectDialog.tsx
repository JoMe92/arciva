import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../../components/modals/ModalShell'
import { linkAssetsToProject } from '../../../shared/api/assets'
import { createProject, type ProjectApiResponse } from '../../../shared/api/projects'
import { getImageHubSettings } from '../../../shared/api/settings'
import type { HubTile } from '../types'
import { countLabel, mayHaveProjects, photosNotInProject } from '../utils'
import ProjectPicker from './ProjectPicker'
import { t } from '../../../shared/i18n'

const SETTINGS_QUERY = {
  queryKey: ['image-hub-settings'],
  queryFn: getImageHubSettings,
  staleTime: 5 * 60 * 1000,
}

type AddToProjectDialogProps = {
  tiles: HubTile[]
  /** `newPairs` tells that photos became a pair of RAW and JPEG by this. */
  onAdded: (project: ProjectApiResponse, assetIds: string[], newPairs: boolean) => void
  onClose: () => void
}

/** Asks for a project and adds photos of the library to it. */
export default function AddToProjectDialog({ tiles, onAdded, onClose }: AddToProjectDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<ProjectApiResponse | null>(null)
  const queryClient = useQueryClient()
  const { data: settings, isPending: settingsPending } = useQuery(SETTINGS_QUERY)
  const [chosenKeep, setKeep] = useState<boolean | null>(null)
  const keep = chosenKeep ?? settings?.metadata_inheritance !== 'never'
  const inProjects = tiles.some((tile) => photosNotInProject(tile).some(mayHaveProjects))

  const add = async (destination: () => Promise<ProjectApiResponse>) => {
    setBusy(true)
    setError(null)
    try {
      let inheritLatest = inProjects && keep
      if (inheritLatest && chosenKeep === null) {
        // A quick choice must not overrule a setting that is still loading.
        const { metadata_inheritance } = await queryClient.ensureQueryData(SETTINGS_QUERY)
        inheritLatest = metadata_inheritance !== 'never'
      }
      const project = await destination()
      const photos = tiles.flatMap((tile) => photosNotInProject(tile, project.id))
      const assetIds = photos.map((photo) => photo.asset_id)
      const { items } = await linkAssetsToProject(project.id, { assetIds, inheritLatest })
      const single = new Set(photos.filter((p) => !p.is_paired).map((p) => p.asset_id))
      onAdded(
        project,
        assetIds,
        items.some((item) => item.pair_id && single.has(item.id))
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '')
      setBusy(false)
    }
  }

  return createPortal(
    <ModalShell
      title={t('Add to project')}
      subtitle={countLabel(tiles.length)}
      onClose={onClose}
      closeDisabled={busy}
      footerRight={<></>}
      footerLeft={
        inProjects ? (
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={keep}
              disabled={settingsPending}
              onChange={(event) => setKeep(event.target.checked)}
              className="h-5 w-5 flex-shrink-0 accent-[var(--primary,#A56A4A)]"
            />
            {t('Keep ratings and edits from other projects')}
          </label>
        ) : undefined
      }
    >
      {error !== null ? (
        <p role="alert" className="mb-4 text-sm text-[var(--danger,#C73A37)]">
          {t('Could not add the photos. {error}', { error })}
        </p>
      ) : null}
      {busy ? (
        <p role="status" className="py-6 text-center text-sm font-semibold">
          {t('Adding {value}…', { value: countLabel(tiles.length) })}
        </p>
      ) : (
        <ProjectPicker
          onPick={(project) => void add(async () => project)}
          onCreate={(title) =>
            void add(async () => {
              // Trying again after an error must not create the project twice.
              const project = created?.title === title ? created : await createProject({ title })
              setCreated(project)
              return project
            })
          }
          unavailable={(project) =>
            tiles.every((tile) => !photosNotInProject(tile, project.id).length)
              ? t('Already added')
              : undefined
          }
        />
      )}
    </ModalShell>,
    document.body
  )
}
