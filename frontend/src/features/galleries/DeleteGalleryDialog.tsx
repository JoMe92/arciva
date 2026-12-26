import { createPortal } from 'react-dom'
import { useMutation } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { deleteGallery, type Gallery } from '../../shared/api/galleries'
import { t } from '../../shared/i18n'

export function DeleteGalleryDialog({
  gallery,
  onClose,
  onDeleted,
}: {
  gallery: Gallery
  onClose: () => void
  onDeleted: () => void
}) {
  const remove = useMutation({ mutationFn: () => deleteGallery(gallery.id), onSuccess: onDeleted })
  return createPortal(
    <ModalShell
      title={t('Delete gallery')}
      subtitle={gallery.title}
      onClose={onClose}
      closeDisabled={remove.isPending}
      onPrimary={() => remove.mutate()}
      danger
      primaryLabel={remove.isPending ? t('Deleting…') : t('Delete gallery')}
      primaryDisabled={remove.isPending}
    >
      <p className="text-body">
        {gallery.on_host
          ? t(
              'The gallery goes offline within a minute, or as soon as the gallery host can be reached, with everything visitors wrote. The link cannot be brought back. Your photos stay in the library.'
            )
          : t(
              'The link stops working at once and cannot be brought back. Your photos stay in the library.'
            )}
      </p>
      {remove.error ? (
        <p role="alert" className="message message--danger">
          {remove.error.message}
        </p>
      ) : null}
    </ModalShell>,
    document.body
  )
}
