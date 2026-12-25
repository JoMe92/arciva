import type { ReactNode } from 'react'
import StoneTrailLogo from '../../components/StoneTrailLogo'
import { t } from '../../shared/i18n'

/** The pages before somebody is logged in: one card in front of the picture. */
export default function AuthPage({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <div className="auth-visual" aria-hidden />
      <div className="auth-visual-veil" aria-hidden />
      <div className="safe-top safe-bottom safe-x relative flex min-h-dvh flex-col">
        <div className="mx-auto w-full max-w-7xl px-6 pt-8 sm:px-8 lg:px-10 short:pt-3">
          <StoneTrailLogo
            title="Arciva"
            slogan={t('Organize once, find forever.')}
            className="drop-shadow-sm"
          />
        </div>
        <div className="mx-auto flex w-full max-w-6xl flex-1 items-start justify-center px-4 sm:items-center pb-12 pt-6 sm:pt-10 lg:pb-16 short:pb-3 short:pt-2">
          {children}
        </div>
      </div>
    </div>
  )
}
