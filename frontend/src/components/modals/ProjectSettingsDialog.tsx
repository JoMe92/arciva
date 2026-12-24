import React, { useId, useState } from 'react'
import ModalShell from './ModalShell'
import ProjectFields from './ProjectFields'
import { createDraft, finishDraft } from './projectDraft'
import { backupUrl } from '../../shared/api/backups'
import { CheckIcon } from '../../features/workspace/components/icons'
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
  onSelectCover: (projectId: string, assetId: string) => Promise<void>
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
  onSelectCover,
  onRequestDelete,
}: Omit<ProjectSettingsDialogProps, 'open' | 'project'> & { project: Project }) {
  const [draft, setDraft] = useState(() => createDraft(project))
  const [titleError, setTitleError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [choosing, setChoosing] = useState(false)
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

  const chooseCover = async (assetId: string) => {
    setSubmitError(null)
    setChoosing(true)
    try {
      await onSelectCover(project.id, assetId)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : '')
    } finally {
      setChoosing(false)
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
          <section role="group" aria-label="Cover">
            <p className="mb-1 text-[13px] font-medium" aria-hidden="true">
              Cover
            </p>
            <div className="flex gap-2 overflow-x-auto p-1">
              {previews.map(({ assetId, url, srcSet }, index) => (
                <button
                  key={assetId ?? url}
                  type="button"
                  aria-label={`Preview image ${index + 1}`}
                  aria-pressed={index === 0}
                  disabled={!assetId || choosing}
                  onClick={() => void chooseCover(assetId!)}
                  className="relative h-24 w-32 flex-shrink-0 overflow-hidden rounded-xl aria-pressed:ring-2 aria-pressed:ring-[var(--primary,#A56A4A)]"
                >
                  <img
                    src={url}
                    srcSet={srcSet}
                    sizes="128px"
                    alt=""
                    className="h-full w-full object-cover"
                  />
                  {index === 0 ? (
                    <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)]">
                      <CheckIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </section>
        ) : null}
        {project.source === 'api' ? (
          <section aria-label="Backup" className="border-t border-border pt-4">
            <a href={backupUrl(project.id)} download className="btn btn--secondary">
              Download a backup
            </a>
            <p className="field-hint">
              One file with the photos, ratings, edits and versions of this project. Restore it
              under New project, here or in another Arciva.
            </p>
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
