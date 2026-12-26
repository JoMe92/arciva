import React, { useId, useState } from 'react'
import ModalShell from './ModalShell'
import ProjectFields from './ProjectFields'
import RestoreBackup from './RestoreBackup'
import type { ProjectApiResponse } from '../../shared/api/projects'
import { createDraft, finishDraft } from './projectDraft'
import { t } from '../../shared/i18n'

export interface CreateModalProps {
  open: boolean
  onClose: () => void
  onCreate: (title: string, desc: string, client: string, tags: string[]) => void
  onRestored: (project: ProjectApiResponse) => void
  existingTags: string[]
  busy?: boolean
  error?: string | null
}

function CreateModalContent({
  onClose,
  onCreate,
  onRestored,
  existingTags,
  busy = false,
  error,
}: Omit<CreateModalProps, 'open'>) {
  const [draft, setDraft] = useState(createDraft)
  const [titleError, setTitleError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const formId = useId()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || restoring) return
    const { title, desc, client, tags } = finishDraft(draft)
    if (title) onCreate(title, desc, client, tags)
    else setTitleError(t('Project name is required.'))
  }

  return (
    <ModalShell
      title={t('New project')}
      onClose={onClose}
      closeDisabled={restoring}
      footerRight={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={restoring}
            className="btn btn--secondary"
          >
            {t('Cancel')}
          </button>
          <button
            type="submit"
            form={formId}
            disabled={busy || restoring}
            className="btn btn--primary"
          >
            {busy ? t('Creating…') : t('Create project')}
          </button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="space-y-4">
        <ProjectFields
          brief
          draft={draft}
          onChange={(patch) => {
            setDraft((prev) => ({ ...prev, ...patch }))
            setTitleError(null)
          }}
          existingTags={existingTags}
          titleError={titleError}
        />
        {error ? (
          <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
            {t('The project could not be created. {error}', { error })}
          </p>
        ) : null}
      </form>
      <div className="mt-6 border-t border-border pt-4">
        <RestoreBackup onRestored={onRestored} onBusyChange={setRestoring} />
      </div>
    </ModalShell>
  )
}

/** Asks for a name, and for more only on request. */
export default function CreateModal({ open, ...props }: CreateModalProps) {
  return open ? <CreateModalContent {...props} /> : null
}
