import { useState } from 'react'
import ModalShell from './ModalShell'
import RestoreBackup from './RestoreBackup'
import type { ProjectApiResponse } from '../../shared/api/projects'
import { t } from '../../shared/i18n'

/** Makes a project of a backup file. */
export default function RestoreDialog({
  onClose,
  onRestored,
}: {
  onClose: () => void
  onRestored: (project: ProjectApiResponse) => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <ModalShell
      title={t('Restore a backup')}
      onClose={onClose}
      closeDisabled={busy}
      footerRight={
        <button type="button" onClick={onClose} disabled={busy} className="btn btn--secondary">
          {t('Close')}
        </button>
      }
    >
      <RestoreBackup onRestored={onRestored} onBusyChange={setBusy} />
    </ModalShell>
  )
}
