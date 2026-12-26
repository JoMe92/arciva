import { useQuery } from '@tanstack/react-query'
import ModalShell from '../../../components/modals/ModalShell'
import { getAsset } from '../../../shared/api/assets'
import type { ImageHubAsset } from '../../../shared/api/hub'
import RatingReasons from '../../ai/RatingReasons'
import InThisPhoto from '../../things/InThisPhoto'
import { captureTime } from '../../../shared/captureTime'
import { withChanges } from '../../workspace/components/ChangeableFacts'
import KeyDataGrid from '../../workspace/components/KeyDataGrid'
import { ChevronRightIcon } from '../../workspace/components/icons'
import PhotoWarnings from '../../../components/PhotoWarnings'
import { buildMetadataRows, buildPhotoFacts, isInWork } from '../../workspace/photoFacts'
import { canDo } from '../../../shared/library'
import { t } from '../../../shared/i18n'

type PhotoDetailsDialogProps = {
  photo: ImageHubAsset
  onChangeDate: () => void
  onChangePlace: () => void
  onChangeTexts: () => void
  onChangeFilmData: () => void
  onClose: () => void
}

/** Camera, lens, exposure and the data of the file of a photo in the library. */
export default function PhotoDetailsDialog({
  photo,
  onChangeDate,
  onChangePlace,
  onChangeTexts,
  onChangeFilmData,
  onClose,
}: PhotoDetailsDialogProps) {
  const { data, error } = useQuery({
    queryKey: ['asset-detail', photo.asset_id],
    queryFn: () => getAsset(photo.asset_id),
    refetchInterval: ({ state }) => (isInWork(state.data?.status) ? 4000 : false),
  })
  const facts = buildPhotoFacts(data, {
    name: photo.original_filename,
    type: photo.type,
    capturedAt: captureTime(photo.taken_at),
    importedAt: photo.created_at,
  })
  const canChange = canDo('details', photo)
  const rows = buildMetadataRows(data?.metadata)

  return (
    <ModalShell title={t('Info')} onClose={onClose}>
      <div className="space-y-4">
        <PhotoWarnings
          assetId={photo.asset_id}
          status={data?.status}
          codes={data?.metadata_warnings ?? []}
        />
        {data?.description ? <p className="text-[13px]">{data.description}</p> : null}
        <KeyDataGrid
          rows={
            canChange
              ? withChanges(facts, {
                  [t('Capture date')]: onChangeDate,
                  [t('Place')]: onChangePlace,
                })
              : facts
          }
        />
        {photo.type === 'VIDEO' || !canDo('ai', photo) ? null : (
          <InThisPhoto assetId={photo.asset_id} />
        )}
        {photo.ai_rating ? <RatingReasons assetId={photo.asset_id} /> : null}
        {canChange ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onChangeTexts} className="btn btn--secondary">
              {t('Title and keywords')}
            </button>
            <button type="button" onClick={onChangeFilmData} className="btn btn--secondary">
              {t('Film data')}
            </button>
          </div>
        ) : (
          <p className="message">
            {t(
              'Only this phone has it so far. As soon as your server has it, you can change its date, place and texts.'
            )}
          </p>
        )}
        {error ? (
          <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
            {t('The data of the file could not be loaded.')}
          </p>
        ) : null}
        {rows.length ? (
          <details className="group rounded-2xl border border-[var(--border,#E1D3B9)]">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[14px] font-semibold">
              <ChevronRightIcon
                className="h-4 w-4 transition-transform group-open:rotate-90"
                aria-hidden="true"
              />
              {t('All data of the file')}
            </summary>
            <div className="px-3 pb-3">
              <KeyDataGrid rows={rows} />
            </div>
          </details>
        ) : null}
      </div>
    </ModalShell>
  )
}
