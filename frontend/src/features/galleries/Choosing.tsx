import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import {
  choosePhoto,
  sendSelection,
  type SharedGallery,
  type SharedPhoto,
} from '../../shared/api/galleries'
import { formatNumber } from '../../shared/format'
import { rich, count, t } from '../../shared/i18n'

/** Marks photos at once, and takes it back if the server does not accept it. */
export function useChoosing(token: string) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const change = useCallback(
    async (photo: SharedPhoto, patch: Partial<Pick<SharedPhoto, 'chosen' | 'note'>>) => {
      const key = ['shared-gallery', token]
      const put = (values: Partial<SharedPhoto>) =>
        queryClient.setQueryData<SharedGallery>(
          key,
          (gallery) =>
            gallery && {
              ...gallery,
              photos: gallery.photos.map((other) =>
                other.number === photo.number ? { ...other, ...values } : other
              ),
            }
        )
      setError(null)
      put(patch)
      try {
        await choosePhoto(token, { ...photo, ...patch })
      } catch (reason) {
        put({ chosen: photo.chosen, note: photo.note })
        setError((reason as Error).message)
        // Somebody else may have sent the selection meanwhile.
        void queryClient.invalidateQueries({ queryKey: key })
      }
    },
    [queryClient, token]
  )
  return { change, error }
}

/** How many photos are selected, and the way to tell the owner. */
export function SelectionBar({
  token,
  gallery,
  error,
}: {
  token: string
  gallery: SharedGallery
  error: string | null
}) {
  const queryClient = useQueryClient()
  const [sending, setSending] = useState(false)
  const chosen = gallery.photos.filter((photo) => photo.chosen).length
  const value = formatNumber(chosen)
  const limit = gallery.selection_limit
  return (
    <div className="safe-x safe-bottom border-t border-border bg-surface">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 lg:px-8">
        <div className="min-w-0 flex-1 text-body">
          <p role="status">
            {gallery.selection_sent ? (
              t('Your selection was sent. Thank you.')
            ) : (
              <>
                {limit
                  ? chosen > limit
                    ? rich(
                        '<0>{value} of {limit}</0> selected, {more} more than agreed',
                        [<strong />],
                        {
                          value,
                          limit: formatNumber(limit),
                          more: formatNumber(chosen - limit),
                        }
                      )
                    : rich('<0>{value} of {limit}</0> selected', [<strong />], {
                        value,
                        limit: formatNumber(limit),
                      })
                  : rich('<0>{value}</0> selected', [<strong />], { value })}
              </>
            )}
          </p>
          {error ? (
            <p role="alert" className="field-error">
              {error}
            </p>
          ) : null}
        </div>
        {gallery.selection_sent ? null : (
          <button
            type="button"
            disabled={!gallery.photos.some((photo) => photo.chosen || photo.note)}
            onClick={() => setSending(true)}
            className="btn btn--primary"
          >
            {t('Send selection')}
          </button>
        )}
      </div>
      {sending ? (
        <SendDialog
          token={token}
          chosen={chosen}
          onClose={() => setSending(false)}
          onSent={() => {
            setSending(false)
            void queryClient.invalidateQueries({ queryKey: ['shared-gallery', token] })
          }}
        />
      ) : null}
    </div>
  )
}

function SendDialog({
  token,
  chosen,
  onClose,
  onSent,
}: {
  token: string
  chosen: number
  onClose: () => void
  onSent: () => void
}) {
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setPending(true)
    setError(null)
    try {
      await sendSelection(token, message)
      onSent()
    } catch (reason) {
      setError((reason as Error).message)
      setPending(false)
    }
  }
  return createPortal(
    <ModalShell
      title={count(chosen, 'Send {n} selected photo', 'Send {n} selected photos')}
      onClose={onClose}
      closeDisabled={pending}
      onPrimary={() => void send()}
      primaryLabel={pending ? t('Sending…') : t('Send')}
      primaryDisabled={pending}
    >
      <div className="space-y-3">
        <p className="text-body">
          {t(
            'Afterwards, the selection cannot be changed, unless the person who shared the photos allows it again.'
          )}
        </p>
        <label className="field-label">
          {t('Message (optional)')}
          <textarea
            rows={4}
            maxLength={2000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="field"
          />
        </label>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}

/** Below the open photo: choose it, and write about it. Give it the number of the photo as key. */
export function PhotoChoice({
  photo,
  locked,
  onChange,
}: {
  photo: SharedPhoto
  locked: boolean
  onChange: (patch: Partial<Pick<SharedPhoto, 'chosen' | 'note'>>) => void
}) {
  const [note, setNote] = useState<string | null>(null)
  const save = () => {
    if (note !== null && note.trim() !== photo.note) onChange({ note: note.trim() })
    setNote(null)
  }
  if (note !== null) {
    return (
      <form
        // The arrow keys belong to the text here.
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Escape') setNote(null)
        }}
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
        className="mx-auto flex max-w-xl items-end gap-2 rounded-card bg-surface p-2 text-text"
      >
        <textarea
          autoFocus
          rows={2}
          maxLength={500}
          aria-label={t('Note about this photo')}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          // Also when the next photo is opened with a swipe.
          onBlur={save}
          className="field min-w-0 flex-1"
        />
        <button type="submit" className="btn btn--primary">
          {t('Save')}
        </button>
      </form>
    )
  }
  return (
    <div className="flex flex-col items-center gap-2">
      {photo.note ? (
        <p className="max-w-xl break-words rounded-card bg-photo-control px-3 py-2 text-body">
          {photo.note}
        </p>
      ) : null}
      {locked ? (
        photo.chosen ? (
          <span className="badge badge--photo">{t('Selected')}</span>
        ) : null
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            aria-pressed={photo.chosen}
            onClick={() => onChange({ chosen: !photo.chosen })}
            className={photo.chosen ? 'btn btn--primary' : 'btn btn--photo'}
          >
            {photo.chosen ? t('Selected') : t('Select')}
          </button>
          <button type="button" onClick={() => setNote(photo.note)} className="btn btn--photo">
            {photo.note ? t('Change note') : t('Add note')}
          </button>
        </div>
      )}
    </div>
  )
}
