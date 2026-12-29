import { useState } from 'react'
import { createPortal } from 'react-dom'
import { SelectMark } from '../../components/SelectMark'
import ModalShell from '../../components/modals/ModalShell'
import { withBase } from '../../shared/api/base'
import { formatDate } from '../../shared/format'
import { setRemoved, type OddPhoto } from '../../shared/library'
import { count, t } from '../../shared/i18n'
import { useLibraryAction } from './usePhoneLibrary'

const PAGE = 60

/** Chooses photos that the user has removed from Arciva, to have them in the library again. */
export default function BringBackDialog({
  photos,
  onClose,
}: {
  photos: OddPhoto[]
  onClose: () => void
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [shown, setShown] = useState(PAGE)
  const bring = useLibraryAction((ids: string[]) => setRemoved(ids, false))
  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
  }
  // One may have left the gallery while the dialog was open.
  const ids = photos.flatMap(({ id }) => (chosen.has(id) ? [id] : []))
  const all = ids.length === photos.length
  return createPortal(
    <ModalShell
      title={t('Bring photos back')}
      onClose={onClose}
      closeDisabled={bring.isPending}
      primaryLabel={
        ids.length
          ? count(ids.length, 'Bring back {n} photo', 'Bring back {n} photos')
          : t('Bring back')
      }
      primaryDisabled={!ids.length || bring.isPending}
      onPrimary={() => bring.mutate(ids, { onSuccess: onClose })}
    >
      <div className="space-y-3 text-body">
        <p>{t('They appear in the library and in their projects again, with stars and edits.')}</p>
        <button
          type="button"
          className="btn btn--plain"
          disabled={bring.isPending}
          onClick={() => setChosen(new Set(all ? [] : photos.map(({ id }) => id)))}
        >
          {all ? t('Select none') : t('Select all')}
        </button>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.slice(0, shown).map(({ id, name, taken }) => (
            <li key={id} className="min-w-0">
              <button
                type="button"
                aria-pressed={chosen.has(id)}
                aria-label={[name ?? t('Photo'), taken && formatDate(taken)]
                  .filter(Boolean)
                  .join(', ')}
                disabled={bring.isPending}
                onClick={() => toggle(id)}
                className="relative block w-full rounded-tile focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <img
                  src={withBase(`/_phone/library/${id}?size=256`) ?? undefined}
                  alt=""
                  loading="lazy"
                  className="aspect-square w-full rounded-tile bg-surface-muted object-cover"
                />
                <span className="absolute right-1.5 top-1.5">
                  <SelectMark selected={chosen.has(id)} />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {photos.length > shown ? (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => setShown(shown + PAGE)}
          >
            {t('Show more')}
          </button>
        ) : null}
        {bring.error ? (
          <p role="alert" className="field-error">
            {bring.error.message}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
