import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Field from '../../../components/Field'
import ModalShell from '../../../components/modals/ModalShell'
import { askForCard, CARD_KEY, startCardImport, type Card } from '../../../shared/card'
import { needsServer } from '../../../shared/native'
import { newId } from '../../../shared/newId'
import { useAuth } from '../../auth/AuthContext'
import { countLabel } from '../../hub/utils'
import { t } from '../../../shared/i18n'
import { formatBytes } from '../../../shared/format'

type ImportFromCardProps = {
  card: Card
  /** Without one, a new project can be made. */
  projectId?: string
  projectName?: string
  onBack: () => void
  onClose: () => void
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
  // Without a server, there is no other place for the photos.
  const alone = needsServer()
  const [copy, setCopy] = useState(alone)
  // Android becomes slow, and stops apps, if nothing is left.
  const fits = card.bytes + 500_000_000 < card.freeBytes
  const hindered = !alone
    ? null
    : !card.canCopy
      ? t('Arciva can only copy a card to this phone from Android 10 on.')
      : card.photos && !fits
        ? t('The phone has only {value} left. That is not enough for the photos of this card.', {
            value: formatBytes(card.freeBytes),
          })
        : null
  const start = useMutation({
    mutationFn: async () => {
      // A copy on the phone needs no network, and the backup sends it by its own rules.
      const answer = copy ? {} : await askForCard(card.bytes)
      if (!answer) return null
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
        ...answer,
      })
    },
    onSuccess: (status) => {
      if (!status) return
      queryClient.setQueryData(CARD_KEY, status)
      onClose()
    },
  })

  return (
    <ModalShell
      title={t('Import from a card or drive')}
      onClose={onClose}
      footerLeft={
        <button type="button" onClick={onBack} className="btn btn--secondary">
          {t('Back')}
        </button>
      }
      footerRight={
        <button
          type="button"
          disabled={!card.photos || !user || Boolean(hindered) || start.isPending}
          onClick={() => start.mutate()}
          className="btn btn--primary"
        >
          {t('Import {value}', { value: countLabel(card.photos) })}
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
            {t(
              'There are no photos or videos in this folder. On most cards, they are in the folder DCIM.'
            )}
          </p>
        )}
        {projectId ? null : (
          <Field
            label={t('New project')}
            hint={
              alone
                ? t('Leave it empty to put the photos into “{name}”.', { name: t('Phone photos') })
                : t('Leave it empty to add the photos to the library only.')
            }
          >
            {(field) => (
              <input
                {...field}
                value={title}
                maxLength={200}
                onChange={(event) => setTitle(event.target.value)}
              />
            )}
          </Field>
        )}
        {hindered ? <p className="message message--warning">{hindered}</p> : null}
        {alone && !hindered ? (
          <p className="field-hint">
            {t('The photos are copied to this phone. Each copy is compared with the card.')}
          </p>
        ) : null}
        {card.canCopy && !alone ? (
          <div>
            <label className="flex min-h-control items-center gap-2.5 text-body">
              <input
                type="checkbox"
                className="accent-primary"
                checked={copy}
                disabled={!fits}
                onChange={(event) => setCopy(event.target.checked)}
              />
              {t('Copy to this phone first')}
            </label>
            <p className="field-hint">
              {fits
                ? t(
                    'Each copy is compared with the card. You can then take the card out, and the photos are sent later with Wi-Fi.'
                  )
                : t(
                    'The phone has only {value} left, so the photos are sent directly from the card.',
                    { value: formatBytes(card.freeBytes) }
                  )}
            </p>
          </div>
        ) : null}
        <p className="field-hint">{t('Nothing is deleted or changed on the card.')}</p>
        {start.error ? (
          <p role="alert" className="field-error">
            {start.error.message}
          </p>
        ) : null}
      </div>
    </ModalShell>
  )
}
