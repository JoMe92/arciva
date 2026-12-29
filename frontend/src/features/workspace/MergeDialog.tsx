import { useEffect, useId, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'
import OptionCards from '../../components/OptionCards'
import {
  mergePhotos,
  previewMerge,
  type MergeKind,
  type PanoramaShape,
  type PhotoMerge,
} from '../../shared/api/photoMerges'
import type { Photo } from './types'
import { t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'

const TITLES: Record<MergeKind, string> = {
  hdr: t('Merge to HDR'),
  panorama: t('Merge to panorama'),
}
const SHAPES: { value: PanoramaShape | ''; title: string; text: string }[] = [
  { value: '', title: t('Automatic'), text: t('Arciva takes the shape that fits.') },
  { value: 'flat', title: t('Flat'), text: t('Keeps lines straight.') },
  { value: 'cylinder', title: t('Cylinder'), text: t('For wide panoramas.') },
  { value: 'sphere', title: t('Sphere'), text: t('For several rows.') },
]
const messageOf = (reason: unknown, otherwise: string) =>
  (reason instanceof Error && reason.message) || otherwise

type Preview =
  | { request: PhotoMerge; status: 'loading' | 'ready'; url: string }
  | { request: PhotoMerge; status: 'failed'; reason?: string }

/** Shows what several photos look like as one, and adds that photo to the project. */
export function MergeDialog({
  kind,
  photos,
  projectId,
  onMerged,
  onClose,
}: {
  kind: MergeKind
  photos: Pick<Photo, 'id' | 'hasEdits'>[]
  projectId: string
  onMerged: (photoId: string) => void
  onClose: () => void
}) {
  const formId = useId()
  // The selection may change below the dialog, for example when photos arrive.
  const [ids] = useState(() => photos.map((photo) => photo.id))
  const [shape, setShape] = useState<PanoramaShape | ''>('')
  const [stack, setStack] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  // Returning to a shape needs a new request: its previous URL was revoked on leaving.
  const request = useMemo<PhotoMerge>(
    () => ({ kind, asset_ids: ids, shape: shape || undefined }),
    [projectId, kind, ids, shape, attempt]
  )
  const [latest, setLatest] = useState<Preview | null>(null)
  const preview = latest?.request === request ? latest : null
  const canMerge = preview?.status === 'ready' && !saving

  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    previewMerge(projectId, request, controller.signal).then(
      (picture) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(picture)
        setLatest({ request, status: 'loading', url })
      },
      (reason) => {
        if (controller.signal.aborted) return
        setLatest({ request, status: 'failed', reason: messageOf(reason, '') })
      }
    )
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [projectId, request])

  const finishImage = (next: Preview) =>
    setLatest((current) => (current === preview ? next : current))

  const merge = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canMerge) return
    setSaving(true)
    setError(null)
    try {
      const merged = await mergePhotos(projectId, { ...request, stack })
      onMerged(merged.asset_id)
    } catch (reason) {
      setError(messageOf(reason, t('The photo could not be made.')))
      setSaving(false)
    }
  }

  return createPortal(
    <ModalShell
      title={TITLES[kind]}
      subtitle={countPhotos(ids.length)}
      onClose={onClose}
      closeDisabled={saving}
      formId={formId}
      primaryLabel={saving ? t('Merging…') : t('Merge')}
      primaryDisabled={!canMerge}
    >
      <form id={formId} onSubmit={merge} className="space-y-3">
        <div className="flex h-56 items-center justify-center sm:h-80">
          {preview?.status === 'failed' ? (
            <LoadFailed onRetry={() => setAttempt((n) => n + 1)}>
              {t('Could not show the preview.')} {preview.reason}
            </LoadFailed>
          ) : (
            <>
              {preview && (
                <img
                  key={preview.url}
                  src={preview.url}
                  alt={t('Preview of the merged photo')}
                  hidden={preview.status !== 'ready'}
                  onLoad={() => finishImage({ ...preview, status: 'ready' })}
                  onError={() => finishImage({ request, status: 'failed' })}
                  className="max-h-full max-w-full object-contain"
                />
              )}
              {preview?.status !== 'ready' && <Loading>{t('Making a preview…')}</Loading>}
            </>
          )}
        </div>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
        {kind === 'panorama' ? (
          <OptionCards
            legend={t('Shape')}
            name="panorama-shape"
            options={SHAPES}
            value={shape}
            dense
            onChange={setShape}
          />
        ) : null}
        <label className="flex min-h-control items-center gap-2.5 text-body">
          <input
            type="checkbox"
            checked={stack}
            onChange={(event) => setStack(event.target.checked)}
            className="accent-primary"
          />
          {t('Stack the photos below the new one')}
        </label>
        <p className="field-hint">
          {photos.some((photo) => photo.hasEdits)
            ? t(
                'The new photo is a JPEG next to the others, which stay as they are. Their edits are not used.'
              )
            : t('The new photo is a JPEG next to the others, which stay as they are.')}
        </p>
      </form>
    </ModalShell>,
    document.body
  )
}
