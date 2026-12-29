import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { leaveLibrary, takeOverLibrary, type OtherLibrary } from '../../shared/library'
import { useAuth } from '../auth/AuthContext'
import { countPhotos } from '../../shared/countPhotos'
import { count, t } from '../../shared/i18n'
import { useLibraryAction } from './usePhoneLibrary'

/**
 * Asks what happens with a library that this phone had with another server, or without one. With
 * `email`, the user has looked for one of another login, and there is nothing to decide about.
 */
export default function OtherLibraryDialog({
  library,
  email,
  onClose,
}: {
  library: OtherLibrary
  email?: string
  onClose: () => void
}) {
  const settle = useLibraryAction((take: boolean) =>
    take ? takeOverLibrary(library.scope, email) : leaveLibrary(library.scope)
  )
  // It never had an account. Several people can use the phone, so the question says whose it becomes.
  const isOfPhone = library.scope === ''
  const { user } = useAuth()
  const answer = (take: boolean) => settle.mutate(take, { onSuccess: onClose })
  return createPortal(
    <ModalShell
      title={isOfPhone ? t('Photos of this phone') : t('Photos of another server')}
      subtitle={countPhotos(library.photos)}
      onClose={onClose}
      closeDisabled={settle.isPending}
      footerRight={
        <>
          <button
            type="button"
            disabled={settle.isPending}
            onClick={() => (email ? onClose() : answer(false))}
            className="btn btn--secondary"
          >
            {email ? t('Cancel') : isOfPhone ? t('Keep apart') : t('Begin empty')}
          </button>
          <button
            type="button"
            disabled={settle.isPending}
            onClick={() => answer(true)}
            // Neither answer is the usual one.
            className={`btn ${isOfPhone ? 'btn--secondary' : 'btn--primary'}`}
          >
            {settle.isPending && settle.variables ? t('Taking over…') : t('Take over')}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-body">
        <p>
          {isOfPhone
            ? t('Arciva on this phone was used without an account.')
            : t('Arciva on this phone was connected with another server.')}{' '}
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
          {isOfPhone
            ? t(
                'Projects, stars and edits belong to {email} from now on, and go to this server with the photos that are backed up.',
                { email: user?.email ?? '' }
              )
            : t('Projects, stars and edits are copied, and go to this server with the photos.')}
        </p>
        {email ? null : (
          <p>
            <strong>{isOfPhone ? t('Keep apart') : t('Begin empty')}</strong>:{' '}
            {isOfPhone
              ? t(
                  'Nothing of it goes to the server, and nothing is deleted. You can still take it over under “This phone”.'
                )
              : t(
                  'They stay locked on this phone. You can still take them over under “This phone”.'
                )}
          </p>
        )}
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
