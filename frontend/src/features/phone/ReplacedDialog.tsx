import { useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { withBase } from '../../shared/api/base'
import { settleReplaced, type ReplacedPhoto } from '../../shared/library'
import { count, t } from '../../shared/i18n'
import { useLibraryAction } from './usePhoneLibrary'

const SHOWN = 12

/** Asks once what happens with the edits of photos that another app has changed. */
export default function ReplacedDialog({
  photos,
  onClose,
}: {
  photos: ReplacedPhoto[]
  onClose: () => void
}) {
  // What the dialog began with. Others that follow are asked for later.
  const [asked] = useState(photos)
  const settle = useLibraryAction((take: boolean) =>
    settleReplaced(
      asked.map(({ id }) => id),
      take
    )
  )
  const answer = (take: boolean) => settle.mutate(take, { onSuccess: onClose })
  return createPortal(
    <ModalShell
      title={t('Changed by another app')}
      danger
      onClose={onClose}
      closeDisabled={settle.isPending}
      footerRight={
        <>
          <button
            type="button"
            disabled={settle.isPending}
            onClick={onClose}
            className="btn btn--secondary"
          >
            {t('Cancel')}
          </button>
          <button
            type="button"
            disabled={settle.isPending}
            onClick={() => answer(false)}
            className="btn btn--danger"
          >
            {t('Delete edits')}
          </button>
          <button
            type="button"
            disabled={settle.isPending}
            onClick={() => answer(true)}
            className="btn btn--secondary"
          >
            {t('Take over')}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-body">
        <p>
          {count(
            asked.length,
            'Another app has saved a photo anew that you had rated or edited in Arciva. Shall the new picture get its stars, edits and projects?',
            'Another app has saved {n} photos anew that you had rated or edited in Arciva. Shall the new pictures get their stars, edits and projects?'
          )}
        </p>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {asked.slice(0, SHOWN).map(({ id, next, name }) => (
            <li key={id} className="min-w-0">
              <img
                src={withBase(`/_phone/library/${next}?size=256`) ?? undefined}
                alt=""
                className="aspect-square w-full rounded-tile bg-surface-muted object-cover"
              />
              <span className="block truncate text-caption text-text-muted">{name}</span>
            </li>
          ))}
        </ul>
        {asked.length > SHOWN ? (
          <p className="text-footnote text-text-muted">
            {t('and {n} more', { n: asked.length - SHOWN })}
          </p>
        ) : null}
        <p className="text-footnote text-text-muted">
          {t('A crop may not fit any more. The photo in the gallery stays as it is.')}
        </p>
        <p className="text-footnote text-text-muted">
          <strong>{t('Delete edits')}</strong>:{' '}
          {t('Stars and edits of before are gone for good. This cannot be undone.')}
        </p>
        {settle.error ? (
          <p role="alert" className="field-error">
            {settle.error.message}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
