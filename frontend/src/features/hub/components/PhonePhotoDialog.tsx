import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../../components/modals/ModalShell'
import { BACKUP_KEY, runBackup } from '../../../shared/backup'
import { formatBytes } from '../../../shared/formatBytes'
import { isApple } from '../../../shared/native'
import { openInGallery, phonePicture, type PhonePhoto } from '../../../shared/phone'
import { LOCALE } from '../../../shared/language'
import { waitsText } from '../../phone/waits'
import { t } from '../../../shared/i18n'

/** A photo that is only on this phone until the next backup. */
export default function PhonePhotoDialog({
  photo,
  onClose,
}: {
  photo: PhonePhoto
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const open = useMutation({ mutationFn: () => openInGallery(photo.id) })
  const backUp = useMutation({
    mutationFn: () => runBackup(),
    onSuccess: (status) => {
      queryClient.setQueryData(BACKUP_KEY, status)
      onClose()
    },
  })
  const error = open.error ?? backUp.error
  const film = photo.type.startsWith('video/')
  return (
    <ModalShell
      title={photo.name}
      subtitle={`${new Date(photo.taken).toLocaleString(LOCALE, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })}${photo.size ? ` · ${formatBytes(photo.size)}` : ''}`}
      wide
      onClose={onClose}
      footerRight={
        <>
          <button type="button" className="btn btn--secondary" onClick={() => open.mutate()}>
            {film ? t('Play') : isApple() ? t('Open') : t('Open in the gallery')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={backUp.isPending}
            onClick={() => backUp.mutate()}
          >
            {t('Back up now')}
          </button>
        </>
      }
    >
      <div className="flex h-full flex-col gap-3">
        <img
          src={phonePicture(photo.id, film ? 1024 : undefined)}
          alt=""
          className="min-h-0 w-full flex-1 object-contain"
        />
        {photo.problem ? (
          <p className="message message--warning">
            {t('It could not be backed up. {problem}', { problem: photo.problem })}
          </p>
        ) : (
          <p className="text-body text-text-muted">
            {t(
              'Only on this phone so far. After the backup, you can edit it and add it to projects.'
            )}
          </p>
        )}
        {photo.waitsFor ? (
          <p className="text-body">
            {waitsText(photo.waitsFor)}{' '}
            <Link to="/this-phone" className="font-semibold underline">
              {t('This phone')}
            </Link>
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="field-error">
            {error.message}
          </p>
        ) : null}
      </div>
    </ModalShell>
  )
}
