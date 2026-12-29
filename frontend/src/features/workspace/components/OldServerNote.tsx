import type { ReactNode } from 'react'
import { t } from '../../../shared/i18n'

/** Why a tool cannot be used: an older server would lose what it saves. */
export function OldServerNote({
  text = t('This tool needs an update of the server.'),
  action,
}: {
  text?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-3 space-y-2">
      <p className="text-footnote text-text-muted">
        {text} {t('An older one would lose what you set here.')}
      </p>
      {action}
    </div>
  )
}
