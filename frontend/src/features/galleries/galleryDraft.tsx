import { useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import type { GalleryOptions } from '../../shared/api/galleries'
import { t } from '../../shared/i18n'

/** Inactive details belong to the draft, not to the link. */
export function activeOptions(options: GalleryOptions): GalleryOptions {
  return {
    ...options,
    full_size: options.downloads && !!options.full_size,
    selection_limit: options.selection ? options.selection_limit : null,
  }
}

/** Protect the draft also when another destination temporarily hides it. */
export function useGalleryClose(options: GalleryOptions, changed: boolean, onClose: () => void) {
  const [initial] = useState(options)
  const [asking, setAsking] = useState(false)
  const close = () => {
    const keys = Object.keys(options) as (keyof GalleryOptions)[]
    if (changed || keys.some((key) => (options[key] ?? '') !== (initial[key] ?? ''))) {
      setAsking(true)
    } else onClose()
  }
  const question = asking
    ? createPortal(
        <ModalShell
          danger
          title={t('Unsaved changes')}
          onClose={() => setAsking(false)}
          primaryLabel={t('Discard changes')}
          onPrimary={onClose}
        >
          <p>{t('If you leave now, you will lose your unsaved changes.')}</p>
        </ModalShell>,
        document.body
      )
    : null
  return { close, question }
}
