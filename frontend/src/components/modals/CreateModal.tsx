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
  const formId = useId()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    const { title, desc, client, tags } = finishDraft(draft)
    if (title) onCreate(title, desc, client, tags)
    else setTitleError(t('Project name is required.'))
  }

  return (
    <ModalShell
      title={t('New project')}
      onClose={onClose}
      formId={formId}
      primaryLabel={busy ? t('Creating…') : t('Create project')}
      primaryDisabled={busy}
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
      <div className="mt-6">
        <RestoreBackup onRestored={onRestored} />
      </div>
    </ModalShell>
  )
}

/** Asks for a name, and for more only on request. */
export default function CreateModal({ open, ...props }: CreateModalProps) {
  return open ? <CreateModalContent {...props} /> : null
}
