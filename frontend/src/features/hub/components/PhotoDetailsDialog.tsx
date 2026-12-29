import Disclosure from '../../../components/Disclosure'
import { useQuery } from '@tanstack/react-query'
import { getAsset } from '../../../shared/api/assets'
import type { ImageHubAsset } from '../../../shared/api/hub'
import RatingReasons from '../../ai/RatingReasons'
import InThisPhoto from '../../things/InThisPhoto'
import { captureTime } from '../../../shared/captureTime'
import { withChanges } from '../../workspace/components/ChangeableFacts'
import { OverlayDialog } from '../../workspace/components/Common'
import KeyDataGrid from '../../workspace/components/KeyDataGrid'
import PhotoWarnings from '../../../components/PhotoWarnings'
import { buildMetadataRows, buildPhotoFacts, isInWork } from '../../workspace/photoFacts'
import { canDo } from '../../../shared/library'
import { t } from '../../../shared/i18n'
import { needsServer } from '../../../shared/native'
import LoadFailed from '../../../components/LoadFailed'

type PhotoDetailsDialogProps = {
  photo: ImageHubAsset
  onChangeDate: () => void
  onChangePlace: () => void
  onChangeTexts: () => void
  onChangeFilmData: () => void
  /** Without them, only photos that have film data offer to change it. */
  analogTools: boolean
  onClose: () => void
}

/** Camera, lens, exposure and the data of the file of a photo in the library. */
export default function PhotoDetailsDialog({
  photo,
  onChangeDate,
  onChangePlace,
  onChangeTexts,
  onChangeFilmData,
  analogTools,
  onClose,
}: PhotoDetailsDialogProps) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['asset-detail', photo.asset_id],
    queryFn: () => getAsset(photo.asset_id),
    refetchInterval: ({ state }) => (isInWork(state.data?.status) ? 4000 : false),
  })
  const facts = buildPhotoFacts(
    data,
    {
      name: photo.original_filename,
      type: photo.type,
      capturedAt: captureTime(photo.taken_at),
      importedAt: photo.created_at,
    },
    isFetching
  )
  const canChange = canDo('details', photo)
  const rows = buildMetadataRows(data?.metadata)

  return (
    <OverlayDialog title={t('Info')} onClose={onClose} maxWidthClass="max-w-lg">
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
              {t('Title and keywords…')}
            </button>
            {analogTools || Object.keys(data?.film ?? {}).length ? (
              <button type="button" onClick={onChangeFilmData} className="btn btn--secondary">
                {t('Film data…')}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="message">
            {needsServer()
              ? t('Changing the date, place and texts needs a server.')
              : t(
                  'Only this phone has it so far. As soon as your server has it, you can change its date, place and texts.'
                )}
          </p>
        )}
        {error ? (
          <LoadFailed onRetry={refetch}>
            {t('The data of the file could not be loaded.')}
          </LoadFailed>
        ) : null}
        {rows.length ? (
          <Disclosure title={t('All data of the file')}>
            <KeyDataGrid rows={rows} />
          </Disclosure>
        ) : null}
      </div>
    </OverlayDialog>
  )
}
