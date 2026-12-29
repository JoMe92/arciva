import { type ReactNode, useEffect, useState } from 'react'
import StoneTrailIcon from './StoneTrailIcon'
import { t } from '../shared/i18n'

/** When the sign began to wait, as long as it is there. */
let since: number | null = null

/** The sign itself. If one follows another, it goes on instead of fading in again. */
function Sign() {
  const [waited] = useState(() => (since === null ? 0 : Date.now() - since))
  useEffect(() => {
    const start = Date.now() - waited
    since = start
    return () => {
      // The next one is drawn before this one is gone.
      setTimeout(() => {
        if (since === start) since = null
      }, 100)
    }
  }, [waited])
  return (
    <div
      role="status"
      className="splash flex items-center gap-3"
      style={waited ? { animationDelay: `${300 - waited}ms` } : undefined}
    >
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-card border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] shadow-sm">
        <StoneTrailIcon size={24} />
      </span>
      <span className="text-base font-semibold tracking-tight">{t('Loading…')}</span>
    </div>
  )
}

/** Shown while the app starts, but only if that takes long enough to notice. */
export default function Splash({ children }: { children?: ReactNode }) {
  return (
    <div className="fixed inset-0 grid place-items-center bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <div className="flex flex-col items-center gap-3">
        <Sign />
        {children ? <div className="splash">{children}</div> : null}
      </div>
    </div>
  )
}

/** The same in place of a page whose code is still on its way. News above the page stay. */
export function PageLoading() {
  return (
    <main className="app-screen grid place-items-center bg-surface-subtle text-text">
      {/* In the middle of the window, where the sign of the start was. */}
      <div className="relative top-[calc(var(--notices-height,0px)/-2)]">
        <Sign />
      </div>
    </main>
  )
}
