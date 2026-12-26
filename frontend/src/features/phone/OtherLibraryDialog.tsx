import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { leaveLibrary, takeOverLibrary, type OtherLibrary } from '../../shared/library'
import { countPhotos } from '../../shared/countPhotos'
import { count, t } from '../../shared/i18n'
import { useLibraryAction } from './usePhoneLibrary'

/** Asks what happens with a library that this phone had with another server. */
export default function OtherLibraryDialog({
  library,
  onClose,
}: {
  library: OtherLibrary
  onClose: () => void
}) {
  const settle = useLibraryAction((take: boolean) =>
    (take ? takeOverLibrary : leaveLibrary)(library.scope)
  )
  const answer = (take: boolean) => settle.mutate(take, { onSuccess: onClose })
  return createPortal(
    <ModalShell
      title={library.server ? t('Photos of another server') : t('Photos from before')}
      subtitle={countPhotos(library.photos)}
      onClose={onClose}
      closeDisabled={settle.isPending}
      footerRight={
        <>
          <button
            type="button"
            disabled={settle.isPending}
            onClick={() => answer(false)}
            className="btn btn--secondary"
          >
            {t('Begin empty')}
          </button>
          <button
            type="button"
            disabled={settle.isPending}
            onClick={() => answer(true)}
            className="btn btn--primary"
          >
            {settle.isPending && settle.variables ? t('Taking over…') : t('Take over')}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-body">
        <p>
          {library.server
            ? t('Arciva on this phone was connected with another server.')
            : t('Arciva on this phone was used without a server.')}{' '}
          {library.changed
            ? count(
                library.changed,
                '{n} photo of that time has stars or edits.',
                '{n} photos of that time have stars or edits.'
              )
            : null}
        </p>
        <p>
          <strong>{t('Take over')}</strong>:{' '}
          {t('Projects, stars and edits are copied, and go to this server with the photos.')}
        </p>
        <p>
          <strong>{t('Begin empty')}</strong>:{' '}
          {t('They stay locked on this phone. You can still take them over under “This phone”.')}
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
