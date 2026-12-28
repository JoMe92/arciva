import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import ModalShell from '../../../components/modals/ModalShell'
import { linkAssetsToProject } from '../../../shared/api/assets'
import type { ImageHubAsset } from '../../../shared/api/hub'
import { getImageHubSettings } from '../../../shared/api/settings'
import { countLabel, mayHaveProjects } from '../../hub/utils'
import ImageHubImportPane from '../ImageHubImportPane'
import { t } from '../../../shared/i18n'

type ImportFromLibraryProps = {
  projectId: string
  /** Without it, there is no other place to choose. */
  onBack?: () => void
  onClose: () => void
  onAdded: () => void
}

/** Adds photos of the library to the project. */
export default function ImportFromLibrary({
  projectId,
  onBack,
  onClose,
  onAdded,
}: ImportFromLibraryProps) {
  const [photos, setPhotos] = useState<ImageHubAsset[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { data: settings, isPending: settingsPending } = useQuery({
    queryKey: ['image-hub-settings'],
    queryFn: getImageHubSettings,
    staleTime: 5 * 60 * 1000,
  })
  const [chosenKeep, setKeep] = useState<boolean | null>(null)
  const keep = chosenKeep ?? settings?.metadata_inheritance !== 'never'
  const inProjects = photos.some(mayHaveProjects)

  const select = useCallback((next: ImageHubAsset[]) => {
    setPhotos(next)
    setError(null)
  }, [])

  const add = async () => {
    setBusy(true)
    setError(null)
    try {
      await linkAssetsToProject(projectId, {
        assetIds: photos.map((photo) => photo.asset_id),
        inheritLatest: inProjects && keep,
      })
      onAdded()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('Please try again.'))
      setBusy(false)
    }
  }

  return createPortal(
    <ModalShell
      title={t('Add from the library')}
      onClose={onClose}
      closeDisabled={busy}
      wide
      footerLeft={
        onBack ? (
          <button
            type="button"
            disabled={busy}
            onClick={onBack}
            className="btn btn--secondary"
          >
            {t('Back')}
          </button>
        ) : undefined
      }
      footerRight={
        <button
          type="button"
          disabled={busy || !photos.length || (inProjects && settingsPending)}
          onClick={() => void add()}
          className="btn btn--primary"
        >
          {busy
            ? t('Adding…')
            : photos.length
              ? t('Add {value}', { value: countLabel(photos.length) })
              : t('Add photos')}
        </button>
      }
    >
      <div className="flex h-full flex-col gap-2">
        <div className="flex min-h-0 flex-1 flex-col">
          <ImageHubImportPane currentProjectId={projectId} onSelectionChange={select} />
        </div>
        {inProjects ? (
          <label className="flex min-h-11 items-center gap-3 text-[14px]">
            <input
              type="checkbox"
              checked={keep}
              disabled={settingsPending}
              onChange={(event) => setKeep(event.target.checked)}
              className="h-5 w-5 flex-shrink-0 accent-[var(--primary,#A56A4A)]"
            />
            {t('Keep ratings and edits from other projects')}
          </label>
        ) : null}
        {error !== null ? (
          <p role="alert" className="message message--danger">
            {t('Could not add the photos. {error}', { error })}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
