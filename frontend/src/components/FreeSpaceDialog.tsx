import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BACKUP_KEY } from '../shared/backup'
import { formatBytes } from '../shared/formatBytes'
import { isApple } from '../shared/native'
import { BACKED_UP_KEY, fetchBackedUp, freeSpace } from '../shared/phone'
import ModalShell from './modals/ModalShell'
import { LOCALE } from '../shared/language'

const AGES = [
  { days: 365, label: 'Older than a year' },
  { days: 90, label: 'Older than 3 months' },
  { days: 30, label: 'Older than 30 days' },
  { days: 0, label: 'All' },
]

const photos = (count: number) =>
  count === 1 ? '1 photo or video' : `${count.toLocaleString(LOCALE)} photos and videos`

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
      title="Free up space"
      onClose={onClose}
      closeDisabled={free.isPending}
      onPrimary={() => free.mutate()}
      primaryLabel={free.isPending ? 'Deleting…' : 'Delete from this phone'}
      primaryDisabled={!data?.photos || !data.possible || free.isPending}
    >
      <div className="space-y-3">
        <p className="text-body">
          Photos that were backed up are deleted from this phone, and stay in Arciva. Right before,
          Arciva checks that the server still has each file.
          {isApple()
            ? ' Live Photos, bursts and photos that you edited in the Photos app stay, because the server does not have everything of them. If you use iCloud Photos, the others also disappear from your other devices. iOS keeps deleted photos for 30 days under Recently Deleted, and frees the space afterwards.'
            : null}
        </p>
        <label className="field-label">
          Photos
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
          <p className="message message--warning">This needs Android 11 or later.</p>
        ) : data && !result ? (
          <p className="text-body font-semibold">
            {data.photos
              ? `${photos(data.photos)}, ${formatBytes(data.bytes)}`
              : 'There is nothing to delete.'}
          </p>
        ) : null}
        {result ? (
          <div role="status" className="space-y-1 text-body">
            <p>
              {result.deleted
                ? `${photos(result.deleted)} deleted from this phone.`
                : 'Nothing was deleted.'}
            </p>
            {result.kept ? (
              <p className="text-text-muted">
                {photos(result.kept)} {result.kept === 1 ? 'stays' : 'stay'}, because the server
                does not have {result.kept === 1 ? 'it' : 'them'} any more, or{' '}
                {isApple() ? 'iOS' : 'Android'} does not allow it.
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
