import { Link } from 'react-router-dom'
import { t } from '../../shared/i18n'

/** For somebody who has nothing here yet, but photos in another app. */
export default function SwitchHint() {
  return (
    <Link
      to="/switch"
      className="mt-2 w-full rounded-card border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] p-4 text-left text-sm hover:border-[var(--text-muted,#6B645B)]"
    >
      <span className="block font-semibold">{t('Switch from another app')}</span>
      <span className="mt-0.5 block text-[var(--text-muted,#6B645B)]">
        {t(
          'Bring your photos from Lightroom, Capture One, Apple Photos, Google Photos and others, with ratings, keywords, albums and edits.'
        )}
      </span>
    </Link>
  )
}
