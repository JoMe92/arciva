import StoneTrailIcon from './StoneTrailIcon'
import { t } from '../shared/i18n'

/** Shown while the app starts, but only if that takes long enough to notice. */
export default function Splash() {
  return (
    <div className="fixed inset-0 grid place-items-center bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <div role="status" className="splash flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-card border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] shadow-sm">
          <StoneTrailIcon size={24} />
        </span>
        <span className="text-base font-semibold tracking-tight">{t('Loading…')}</span>
      </div>
    </div>
  )
}
