import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { changeGallery, type Gallery, type GalleryOptions } from '../../shared/api/galleries'
import { t } from '../../shared/i18n'
import { GalleryFields } from './GalleryFields'

export const optionsOf = (gallery: Gallery): GalleryOptions => ({
  title: gallery.title,
  downloads: gallery.downloads,
  expires_at: gallery.expires_at,
  selection: gallery.selection,
  selection_limit: gallery.selection_limit,
  text: gallery.text ?? '',
  sender: gallery.sender ?? '',
  stars: gallery.stars ?? false,
  comments_allowed: gallery.comments_allowed ?? false,
  full_size: gallery.full_size ?? false,
  cover: gallery.cover ?? null,
})

export function ChangeGalleryDialog({
  gallery,
  onClose,
  onChanged,
}: {
  gallery: Gallery
  onClose: () => void
  onChanged: () => void
}) {
  const formId = useId()
  const [options, setOptions] = useState(() => optionsOf(gallery))
  const change = useMutation({
    mutationFn: () => changeGallery(gallery.id, { ...options, title: options.title.trim() }),
    onSuccess: onChanged,
  })
  return createPortal(
    <ModalShell
      title={t('Change gallery')}
      onClose={onClose}
      formId={formId}
      primaryLabel={change.isPending ? t('Saving…') : t('Save')}
      primaryDisabled={change.isPending || !options.title.trim()}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          change.mutate()
        }}
        className="space-y-3"
      >
        <GalleryFields
          options={options}
          keptEnd={gallery.expires_at}
          hasPassword={gallery.has_password}
          onHost={gallery.on_host}
          onChange={setOptions}
        />
        {change.error ? (
          <p role="alert" className="message message--danger">
            {change.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
