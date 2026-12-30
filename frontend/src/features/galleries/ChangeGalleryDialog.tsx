import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { changeGallery, type Gallery, type GalleryOptions } from '../../shared/api/galleries'
import { t } from '../../shared/i18n'
import { activeOptions, useGalleryClose } from './galleryDraft'
import { GalleryFields, MIN_GALLERY_PASSWORD_LENGTH, type PasswordAction } from './GalleryFields'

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
  const [passwordAction, setPasswordAction] = useState<PasswordAction>('keep')
  const { close, question } = useGalleryClose(options, passwordAction !== 'keep', onClose)
  // A hidden draft must never reach the server. Only an explicit removal sends an empty string.
  const { password: draft = '', ...fields } = options
  const remove = gallery.has_password && passwordAction === 'remove'
  const replace = gallery.has_password ? passwordAction === 'replace' : !!draft
  const password = draft.trim()
  const change = useMutation({
    mutationFn: () => {
      const body: GalleryOptions = { ...fields, title: fields.title.trim() }
      if (remove) body.password = ''
      else if (replace) body.password = password
      return changeGallery(gallery.id, activeOptions(body))
    },
    onSuccess: onChanged,
  })
  const canSave =
    !change.isPending &&
    !!fields.title.trim() &&
    (!replace || Array.from(password).length >= MIN_GALLERY_PASSWORD_LENGTH)
  return createPortal(
    <ModalShell
      title={t('Change gallery')}
      onClose={close}
      closeDisabled={change.isPending}
      formId={formId}
      primaryLabel={change.isPending ? t('Saving…') : t('Save')}
      primaryDisabled={!canSave}
      footerRight={
        remove ? (
          <>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={close}
              disabled={change.isPending}
            >
              {t('Cancel')}
            </button>
            <button
              type="submit"
              form={formId}
              className="btn btn--danger-plain"
              disabled={!canSave}
            >
              {change.isPending ? t('Saving…') : t('Save and remove password')}
            </button>
          </>
        ) : undefined
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          if (canSave) change.mutate()
        }}
        className="space-y-3"
      >
        <fieldset className="min-w-0" disabled={change.isPending}>
          <GalleryFields
            options={options}
            keptEnd={gallery.expires_at}
            passwordChange={
              gallery.has_password
                ? {
                    action: passwordAction,
                    onChange: setPasswordAction,
                    disabled: change.isPending,
                  }
                : undefined
            }
            onHost={gallery.on_host}
            onChange={setOptions}
          />
        </fieldset>
        {change.error ? (
          <p role="alert" className="message message--danger">
            {change.error.message}
          </p>
        ) : null}
      </form>
      {question}
    </ModalShell>,
    document.body
  )
}
