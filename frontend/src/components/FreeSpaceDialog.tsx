import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BACKUP_KEY } from '../shared/backup'
import { formatBytes, formatNumber } from '../shared/format'
import { isApple } from '../shared/native'
import { BACKED_UP_KEY, fetchBackedUp, fetchWithDeleted, freeSpace } from '../shared/phone'
import ModalShell from './modals/ModalShell'
import OptionCards from './OptionCards'
import { count as countOf, t } from '../shared/i18n'
import DeleteQuestion from './DeleteQuestion'
import LoadFailed from './LoadFailed'

const AGES = [
  { value: '365', title: t('Older than a year') },
  { value: '90', title: t('Older than 3 months') },
  { value: '30', title: t('Older than 30 days') },
  { value: '0', title: t('All') },
]

/** No photo is a hundred years old. An app from before understands it as well. */
const NONE = { value: '36500', title: t('None of them') }

const photos = (count: number) =>
  count === 1
    ? t('1 photo or video')
    : t('{count} photos and videos', { count: formatNumber(count) })

const InTrash = ({ count }: { count: number }) => (
  <p className="text-body text-text-muted">
    {countOf(
      count,
      '{value} stays, because it is still in the trash of Arciva.',
      '{value} stay, because they are still in the trash of Arciva.',
      { value: photos(count) }
    )}
  </p>
)

/** Deletes photos from the phone that are safe on the server, or that were deleted there. */
export default function FreeSpaceDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const [days, setDays] = useState(30)
  const [deletedToo, setDeletedToo] = useState(false)
  const [asking, setAsking] = useState(false)
  const backedUp = useQuery({
    queryKey: [...BACKED_UP_KEY, days],
    queryFn: () => fetchBackedUp(days),
  })
  const possible = backedUp.data?.possible
  const withDeleted = useQuery({
    queryKey: [...BACKED_UP_KEY, days, 'deleted'],
    queryFn: () => fetchWithDeleted(days),
    enabled: deletedToo,
    // Somebody may have deleted or restored photos since the last time.
    gcTime: 0,
  })
  const { data, error, refetch } = deletedToo ? withDeleted : backedUp
  const more = deletedToo ? withDeleted.data : undefined
  // While the dialog asks for another age, the last answer still says what the app can do.
  const [offered, setOffered] = useState(false)
  if (!offered && possible && backedUp.data?.deletedToo) setOffered(true)
  const free = useMutation({
    mutationFn: (unasked: number) => freeSpace(days, deletedToo, unasked),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: BACKED_UP_KEY })
      void queryClient.invalidateQueries({ queryKey: BACKUP_KEY })
    },
  })
  const failure = free.error
  const result = free.data
  return (
    <ModalShell
      title={t('Free up space')}
      onClose={onClose}
      closeDisabled={free.isPending}
      // Android asks about all others itself.
      onPrimary={() => (more?.unasked ? setAsking(true) : free.mutate(0))}
      danger
      primaryLabel={free.isPending ? t('Deleting…') : t('Delete from this phone')}
      primaryDisabled={!data?.photos || !possible || free.isPending || asking}
    >
      <div className="space-y-3">
        <p className="text-body">
          {t(
            'Photos that were backed up are deleted from this phone, and stay in Arciva. Right before, Arciva checks that the server still has each file.'
          )}
          {isApple()
            ? ` ${t('Live Photos, bursts and photos that you edited in the Photos app stay, because the server does not have everything of them. If you use iCloud Photos, the others also disappear from your other devices. iOS keeps deleted photos for 30 days under Recently Deleted, and frees the space afterwards.')}`
            : null}
        </p>
        <OptionCards
          legend={t('Photos')}
          name="free-space-age"
          options={offered ? [...AGES, NONE] : AGES}
          value={String(days)}
          disabled={free.isPending}
          onChange={(value) => {
            setDays(Number(value))
            setAsking(false)
            free.reset()
          }}
        />
        {offered ? (
          <label className="flex min-h-control items-center gap-3 text-body">
            <input
              type="checkbox"
              checked={deletedToo}
              disabled={free.isPending}
              onChange={(event) => {
                setDeletedToo(event.target.checked)
                setAsking(false)
                free.reset()
              }}
              className="accent-primary"
            />
            <span>
              {t('Also what I deleted in Arciva')}
              <span className="block text-caption text-text-muted">
                {t(
                  'Of every age. Photos in the trash stay until you empty it, or Arciva does so after some time.'
                )}
              </span>
            </span>
          </label>
        ) : null}
        {possible === false ? (
          <p className="message message--warning">{t('This needs Android 11 or later.')}</p>
        ) : data && !result ? (
          <p className="text-body font-semibold">
            {data.photos
              ? `${photos(data.photos)}, ${formatBytes(data.bytes)}`
              : t('There is nothing to delete.')}
          </p>
        ) : deletedToo && !result && !error ? (
          <p role="status" className="text-body text-text-muted">
            {t('Asking your server about each photo…')}
          </p>
        ) : null}
        {more?.deleted && !result ? (
          <p className="message message--warning">
            {countOf(
              more.deleted,
              '{value} of them is deleted in Arciva, and is gone for good afterwards.',
              '{value} of them are deleted in Arciva, and are gone for good afterwards.',
              { value: formatNumber(more.deleted) }
            )}
          </p>
        ) : null}
        {more?.unasked && asking ? (
          <DeleteQuestion
            deleteLabel={t('Delete for good')}
            onDelete={() => {
              setAsking(false)
              free.mutate(more.unasked)
            }}
            onKeep={() => setAsking(false)}
          >
            {countOf(
              more.unasked,
              'Android does not ask about {value} of them, because it does not know this file as a photo, such as a RAW file. Afterwards, there is no copy any more.',
              'Android does not ask about {value} of them, because it does not know these files as photos, such as RAW files. Afterwards, there is no copy any more.',
              { value: formatNumber(more.unasked) }
            )}
          </DeleteQuestion>
        ) : null}
        {more?.inTrash && !result ? <InTrash count={more.inTrash} /> : null}
        {result ? (
          <div role="status" className="space-y-1 text-body">
            <p>
              {result.deleted
                ? t('{value} deleted from this phone.', { value: photos(result.deleted) })
                : t('Nothing was deleted.')}
            </p>
            {result.kept ? (
              <p className="text-text-muted">
                {isApple()
                  ? countOf(
                      result.kept,
                      '{value} stays, because the server does not have exactly this file, or iOS does not allow it.',
                      '{value} stay, because the server does not have exactly these files, or iOS does not allow it.',
                      { value: photos(result.kept) }
                    )
                  : countOf(
                      result.kept,
                      '{value} stays, because the server does not have exactly this file, or Android does not allow it.',
                      '{value} stay, because the server does not have exactly these files, or Android does not allow it.',
                      { value: photos(result.kept) }
                    )}
              </p>
            ) : null}
            {result.inTrash ? <InTrash count={result.inTrash} /> : null}
            {result.withChanges ? (
              <p className="text-text-muted">
                {countOf(
                  result.withChanges,
                  '{value} stays, because your server does not have its stars or edits yet.',
                  '{value} stay, because your server does not have their stars or edits yet.',
                  { value: photos(result.withChanges) }
                )}
              </p>
            ) : null}
          </div>
        ) : null}
        {error ? <LoadFailed onRetry={refetch}>{error.message}</LoadFailed> : null}
        {failure ? (
          <p role="alert" className="field-error">
            {failure.message}
          </p>
        ) : null}
      </div>
    </ModalShell>
  )
}
