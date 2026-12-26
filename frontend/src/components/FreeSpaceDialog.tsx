import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BACKUP_KEY } from '../shared/backup'
import { formatBytes } from '../shared/formatBytes'
import { isApple } from '../shared/native'
import { BACKED_UP_KEY, fetchBackedUp, freeSpace } from '../shared/phone'
import ModalShell from './modals/ModalShell'
import { LOCALE } from '../shared/language'
import { count as countOf, t } from '../shared/i18n'

const AGES = [
  { days: 365, label: t('Older than a year') },
  { days: 90, label: t('Older than 3 months') },
  { days: 30, label: t('Older than 30 days') },
  { days: 0, label: t('All') },
]

const photos = (count: number) =>
  count === 1
    ? t('1 photo or video')
    : t('{count} photos and videos', { count: count.toLocaleString(LOCALE) })

/** Deletes photos from the phone that are safe on the server. */
export default function FreeSpaceDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const [days, setDays] = useState(30)
  const { data, error } = useQuery({
    queryKey: [...BACKED_UP_KEY, days],
    queryFn: () => fetchBackedUp(days),
  })
  const free = useMutation({
    mutationFn: () => freeSpace(days),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: BACKED_UP_KEY })
      void queryClient.invalidateQueries({ queryKey: BACKUP_KEY })
    },
  })
  const failure = error ?? free.error
  const result = free.data
  return (
    <ModalShell
      title={t('Free up space')}
      onClose={onClose}
      closeDisabled={free.isPending}
      onPrimary={() => free.mutate()}
      primaryLabel={free.isPending ? t('Deleting…') : t('Delete from this phone')}
      primaryDisabled={!data?.photos || !data.possible || free.isPending}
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
        <label className="field-label">
          {t('Photos')}
          <select
            value={days}
            disabled={free.isPending}
            onChange={({ target }) => {
              setDays(Number(target.value))
              free.reset()
            }}
            className="field"
          >
            {AGES.map(({ days: value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {data && !data.possible ? (
          <p className="message message--warning">{t('This needs Android 11 or later.')}</p>
        ) : data && !result ? (
          <p className="text-body font-semibold">
            {data.photos
              ? `${photos(data.photos)}, ${formatBytes(data.bytes)}`
              : t('There is nothing to delete.')}
          </p>
        ) : null}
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
                      '{value} stays, because the server does not have it any more, or iOS does not allow it.',
                      '{value} stay, because the server does not have them any more, or iOS does not allow it.',
                      { value: photos(result.kept) }
                    )
                  : countOf(
                      result.kept,
                      '{value} stays, because the server does not have it any more, or Android does not allow it.',
                      '{value} stay, because the server does not have them any more, or Android does not allow it.',
                      { value: photos(result.kept) }
                    )}
              </p>
            ) : null}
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
        {failure ? (
          <p role="alert" className="field-error">
            {failure.message}
          </p>
        ) : null}
      </div>
    </ModalShell>
  )
}
