import { useEffect, useRef, useState } from 'react'
import Section from '../Section'
import ModalShell from './ModalShell'
import ProjectFields from './ProjectFields'
import { createDraft, finishDraft, type ProjectDraft } from './projectDraft'
import { backupUrl } from '../../shared/api/backups'
import { CheckIcon } from '../../features/workspace/components/icons'
import type { Project } from '../../features/projects/types'
import { canDo } from '../../shared/library'
import { t } from '../../shared/i18n'

export interface ProjectSettingsDialogProps {
  open: boolean
  project: Project | null
  onClose: () => void
  onSave: (p: Project) => Promise<void>
  archived: boolean
  onArchive: (id: string) => void
  onUnarchive: (id: string) => void
  existingTags: string[]
  onSelectCover: (projectId: string, assetId: string) => Promise<void>
  onRequestDelete?: (project: Project) => void
}

const SAVE_AFTER_MS = 800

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
  const [state, setState] = useState<'saving' | 'saved' | null>(null)
  const [choosing, setChoosing] = useState(false)
  /** The newest values, also for a request that starts later. */
  const draftRef = useRef(draft)
  const savedRef = useRef(JSON.stringify(Object.values(finishDraft(draft))))
  const busyRef = useRef<Promise<boolean> | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timerRef.current), [])
  // The server keeps the cover, so it has to have the photo.
  const previews = (project.previewImages ?? [])
    .filter(({ onPhone }) => canDo('cover', { on_phone: onPhone }))
    .sort((a, b) => a.order - b.order)

  /** Saves what has changed, one after the other. Says whether everything has arrived. */
  const save = async (): Promise<boolean> => {
    clearTimeout(timerRef.current)
    if (busyRef.current) await busyRef.current
    const { title, desc, client, tags } = finishDraft(draftRef.current)
    if (!title) {
      setTitleError(t('Project name is required.'))
      return false
    }
    const values = JSON.stringify([title, desc, client, tags])
    if (values === savedRef.current) return true
    setState('saving')
    const request = onSave({ ...project, title, blurb: desc, note: desc || null, client, tags })
      .then(() => {
        savedRef.current = values
        setSubmitError(null)
        setState('saved')
        return true
      })
      .catch((error: unknown) => {
        setSubmitError(error instanceof Error ? error.message : '')
        setState(null)
        return false
      })
    busyRef.current = request
    const done = await request
    if (busyRef.current === request) busyRef.current = null
    return done
  }

  const change = (patch: Partial<ProjectDraft>) => {
    draftRef.current = { ...draftRef.current, ...patch }
    setDraft(draftRef.current)
    setTitleError(null)
    clearTimeout(timerRef.current)
    // A name that is being replaced is empty for a moment, and half a tag is none.
    if (draftRef.current.title.trim() && patch.newTag === undefined)
      timerRef.current = setTimeout(() => void save(), SAVE_AFTER_MS)
  }

  /** Stays open with the reason if something did not arrive. */
  const saveThen = async (next: () => void) => {
    if (await save()) next()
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
      title={t('Project settings')}
      subtitle={project.title}
      onClose={() => void saveThen(onClose)}
      footerRight={
        <>
          <span role="status" className="text-footnote text-text-muted">
            {state === 'saving' ? t('Saving…') : state === 'saved' ? t('Saved') : ''}
          </span>
          {submitError !== null || titleError ? (
            <button type="button" onClick={onClose} className="btn btn--secondary">
              {t('Discard changes')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void saveThen(onClose)}
            className="btn btn--secondary"
          >
            {submitError !== null ? t('Try again') : t('Done')}
          </button>
        </>
      }
      footerLeft={
        <>
          <button
            type="button"
            onClick={() => void saveThen(() => (archived ? onUnarchive : onArchive)(project.id))}
            className="btn btn--secondary"
          >
            {archived ? t('Unarchive') : t('Archive', undefined, 'put away')}
          </button>
          {canDelete ? (
            <button
              type="button"
              onClick={() =>
                void saveThen(() => {
                  onClose()
                  // The server wants to hear the name that was just saved.
                  onRequestDelete({ ...project, title: finishDraft(draftRef.current).title })
                })
              }
              className="btn btn--danger-plain"
            >
              {t('Delete…')}
            </button>
          ) : null}
        </>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void saveThen(onClose)
        }}
      >
        <ProjectFields
          draft={draft}
          onChange={change}
          existingTags={existingTags}
          titleError={titleError}
        />
        {previews.length ? (
          <Section title={t('Cover')}>
            <div role="group" aria-label={t('Cover')} className="flex gap-2 overflow-x-auto p-1">
              {previews.map(({ assetId, url, srcSet }, index) => (
                <button
                  key={assetId ?? url}
                  type="button"
                  aria-label={t('Preview image {value}', { value: index + 1 })}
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
          </Section>
        ) : null}
        {project.source === 'api' && canDo('server') ? (
          <Section
            title={t('Backup')}
            hint={t(
              'One file with the photos, ratings, edits and versions of this project. To bring it back, choose “Restore a backup…” on the page of projects, here or in another Arciva.'
            )}
          >
            <a href={backupUrl(project.id)} download className="btn btn--secondary">
              {t('Download a backup')}
            </a>
          </Section>
        ) : null}
        {submitError !== null ? (
          <p role="alert" className="message message--danger mt-6">
            {t('The project could not be saved. {submitError}', { submitError })}
          </p>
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
