import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../../components/modals/ModalShell'
import { CARD_KEY, startCardImport, type Card } from '../../../shared/card'
import { useAuth } from '../../auth/AuthContext'
import { countLabel } from '../../hub/utils'
import { formatBytes } from '../photoFacts'

type ImportFromCardProps = {
  card: Card
  /** Without one, a new project can be made. */
  projectId?: string
  projectName?: string
  onBack: () => void
  onClose: () => void
}

/** `crypto.randomUUID` exists with HTTPS only. */
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

/** Asks where the photos of a memory card go. The app then imports them, also while it is closed. */
export default function ImportFromCard({
  card,
  projectId,
  projectName,
  onBack,
  onClose,
}: ImportFromCardProps) {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [title, setTitle] = useState('')
  const [copy, setCopy] = useState(false)
  // Android becomes slow, and stops apps, if nothing is left.
  const fits = card.bytes + 500_000_000 < card.freeBytes
  const start = useMutation({
    mutationFn: () => {
      const newTitle = projectId ? undefined : title.trim() || undefined
      return startCardImport({
        tree: card.tree,
        name: card.name,
        photos: card.photos,
        account: user!.id,
        project: projectId ?? (newTitle && newId()),
        title: newTitle,
        folder: projectName,
        copy,
      })
    },
    onSuccess: (status) => {
      queryClient.setQueryData(CARD_KEY, status)
      onClose()
    },
  })

  return (
    <ModalShell
      title="Import from a card or drive"
      onClose={onClose}
      footerLeft={
        <button type="button" onClick={onBack} className="btn btn--secondary">
          Back
        </button>
      }
      footerRight={
        <button
          type="button"
          disabled={!card.photos || !user || start.isPending}
          onClick={() => start.mutate()}
          className="btn btn--primary"
        >
          Import {countLabel(card.photos)}
        </button>
      }
    >
      <div className="space-y-4">
        <p className="break-words text-body">
          <span className="font-semibold">{card.name}</span> · {countLabel(card.photos)} ·{' '}
          {formatBytes(card.bytes)}
        </p>
        {card.photos ? null : (
          <p className="message message--warning">
            There are no photos or videos in this folder. On most cards, they are in the folder
            DCIM.
          </p>
        )}
        {projectId ? null : (
          <label className="block">
            <span className="field-label">New project</span>
            <input
              className="field mt-1"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
            />
            <span className="field-hint mt-1 block">
              Leave it empty to add the photos to the library only.
            </span>
          </label>
        )}
        {card.canCopy ? (
          <div>
            <label className="flex min-h-control items-center justify-between gap-3 text-body">
              Copy to this phone first
              <input
                type="checkbox"
                role="switch"
                className="switch"
                checked={copy}
                disabled={!fits}
                onChange={(event) => setCopy(event.target.checked)}
              />
            </label>
            <p className="field-hint">
              {fits
                ? 'Each copy is compared with the card. You can then take the card out, and the photos are sent later with Wi-Fi.'
                : `The phone has only ${formatBytes(card.freeBytes)} left, so the photos are sent directly from the card.`}
            </p>
          </div>
        ) : null}
        <p className="field-hint">Nothing is deleted or changed on the card.</p>
        {start.error ? (
          <p role="alert" className="field-error">
            {start.error.message}
          </p>
        ) : null}
      </div>
    </ModalShell>
  )
}
