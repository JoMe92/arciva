import React, { useId, useState } from 'react'
import ModalShell from './ModalShell'
import ProjectFields from './ProjectFields'
import RestoreBackup from './RestoreBackup'
import type { ProjectApiResponse } from '../../shared/api/projects'
import { createDraft, finishDraft } from './projectDraft'
import { useBackup } from '../../features/phone/useBackup'
import { t } from '../../shared/i18n'
import { canDo } from '../../shared/library'

export interface CreateModalProps {
  open: boolean
  onClose: () => void
  onCreate: (
    title: string,
    desc: string,
    client: string,
    tags: string[],
    /** Goes on with the rule of the backup for this project. */
    phonePhotos: boolean
  ) => void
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
  const [withPhone, setWithPhone] = useState(false)
  const hasRules = Boolean(useBackup().data?.rules) && canDo('server')
  const formId = useId()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || restoring) return
    const { title, desc, client, tags } = finishDraft(draft)
    if (title) onCreate(title, desc, client, tags, withPhone)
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
        {hasRules ? (
          <label className="flex min-h-control items-center gap-3 text-body">
            <input
              type="checkbox"
              checked={withPhone}
              onChange={(event) => setWithPhone(event.target.checked)}
              className="accent-primary"
            />
            {t('Back up photos of this phone into it')}
          </label>
        ) : null}
        {error ? (
          <p role="alert" className="message message--danger">
            {t('The project could not be created. {error}', { error })}
          </p>
        ) : null}
      </form>
      {canDo('import') ? (
        <div className="mt-6 border-t border-border pt-4">
          <RestoreBackup onRestored={onRestored} onBusyChange={setRestoring} />
        </div>
      ) : null}
    </ModalShell>
  )
}

/** Asks for a name, and for more only on request. */
export default function CreateModal({ open, ...props }: CreateModalProps) {
  return open ? <CreateModalContent {...props} /> : null
}
