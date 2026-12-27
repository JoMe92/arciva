import { t } from '../../shared/i18n'

/**
 * What a gallery at the address of this server cannot do yet. Delete this file and its
 * one use in `ShareGalleryDialog.tsx` once visitors see the same page in both places.
 */
export const LocalLimits = () => (
  <p className="message">
    {t(
      'Comments, marked places and downloading all photos at once only work in galleries on the internet.'
    )}
  </p>
)
