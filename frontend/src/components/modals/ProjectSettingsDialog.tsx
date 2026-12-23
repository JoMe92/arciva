import React, { useId, useState } from 'react'
import ModalShell from './ModalShell'
import ProjectFields from './ProjectFields'
import { createDraft, finishDraft } from './projectDraft'
import type { Project } from '../../features/projects/types'

export interface ProjectSettingsDialogProps {
  open: boolean
  project: Project | null
  onClose: () => void
  onSave: (p: Project) => void | Promise<void>
  archived: boolean
  onArchive: (id: string) => void
  onUnarchive: (id: string) => void
  existingTags: string[]
  onRequestDelete?: (project: Project) => void
}

function ProjectSettingsContent({
  project,
  onClose,
  onSave,
  archived,
  onArchive,
  onUnarchive,
  existingTags,
  onRequestDelete,
}: Omit<ProjectSettingsDialogProps, 'open' | 'project'> & { project: Project }) {
  const [draft, setDraft] = useState(() => createDraft(project))
  const [titleError, setTitleError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const formId = useId()
  const previews = [...(project.previewImages ?? [])].sort((a, b) => a.order - b.order)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    const { title, desc, client, tags } = finishDraft(draft)
    if (!title) {
      setTitleError('Project name is required.')
      return
    }
    setSubmitError(null)
    setSaving(true)
    try {
      await onSave({ ...project, title, blurb: desc, note: desc || null, client, tags })
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : '')
    } finally {
      setSaving(false)
    }
  }

  const canDelete = onRequestDelete && project.source === 'api'

  return (
    <ModalShell
      title={`Edit — ${project.title}`}
      onClose={onClose}
      formId={formId}
      primaryLabel={saving ? 'Saving…' : 'Save'}
      primaryDisabled={saving}
      footerLeft={
        <>
          <button
            type="button"
            onClick={() => (archived ? onUnarchive : onArchive)(project.id)}
            className="h-11 rounded-full border border-[var(--border,#E1D3B9)] px-4 text-[14px]"
          >
            {archived ? 'Unarchive' : 'Archive'}
          </button>
          {canDelete ? (
            <button
              type="button"
              onClick={() => {
                onClose()
                onRequestDelete(project)
              }}
              className="h-11 rounded-full px-4 text-[14px] text-[var(--danger,#C73A37)] hover:underline"
            >
              Delete…
            </button>
          ) : null}
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(event) => void save(event)} className="space-y-4">
        <ProjectFields
          draft={draft}
          onChange={(patch) => {
            setDraft((prev) => ({ ...prev, ...patch }))
            setTitleError(null)
          }}
          existingTags={existingTags}
          titleError={titleError}
        />
        {submitError !== null ? (
          <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
            The project could not be saved. {submitError}
          </p>
        ) : null}
        {previews.length ? (
          <section>
            <p className="mb-1 text-[13px] font-medium">Preview images</p>
            <div className="flex gap-3 overflow-x-auto rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-3">
              {previews.map((img, idx) => {
                const key = img.assetId ?? `${img.url}-${idx}`
                const isPrimary = idx === 0
                return (
                  <div
                    key={key}
                    className={`relative h-24 w-32 shrink-0 overflow-hidden rounded-xl border ${isPrimary ? 'border-[var(--primary,#A56A4A)]' : 'border-[var(--border,#E1D3B9)] opacity-90'}`}
                    title={isPrimary ? 'Current cover' : `Preview ${idx + 1}`}
                  >
                    {img.url ? (
                      <img
                        src={img.url}
                        alt={`${project.title} preview ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[11px] text-[var(--text-muted,#6B645B)]">
                        No preview
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-black/45 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-white">
                      {isPrimary ? 'Cover' : `#${idx + 1}`}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        ) : null}
      </form>
    </ModalShell>
  )
}

/** Changes the details of a project, archives or deletes it. */
export default function ProjectSettingsDialog({
  open,
  project,
  ...props
}: ProjectSettingsDialogProps) {
  // Another project starts with its own values.
  return open && project ? (
    <ProjectSettingsContent key={project.id} project={project} {...props} />
  ) : null
}
