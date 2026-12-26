import React, { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../../components/modals/ModalShell'
import ProjectFields from '../../../components/modals/ProjectFields'
import { createDraft, finishDraft } from '../../../components/modals/projectDraft'
import { createProject, listProjects, type ProjectApiResponse } from '../../../shared/api/projects'
import { getImageHubSettings } from '../../../shared/api/settings'
import { countPhotos } from '../../../shared/countPhotos'
import { t } from '../../../shared/i18n'
import ProjectPicker from '../../hub/components/ProjectPicker'

const SETTINGS_QUERY = {
  queryKey: ['image-hub-settings'],
  queryFn: getImageHubSettings,
  staleTime: 5 * 60 * 1000,
}

const CHECK = 'flex min-h-control items-center gap-2.5 text-body'

export type ToProjectOptions = {
  /** The photos start with the ratings and edits they have here. */
  keep: boolean
  /** The photos leave this project. */
  move: boolean
}

type ToProjectDialogProps = {
  /** Photos as the grid counts them. */
  count: number
  /** The project the photos are in. */
  sourceId: string
  sourceName: string
  /** Starts with the fields of a new project instead of the list of projects. */
  create: boolean
  /** Whether the photos can leave this project. Only a server does that. */
  canMove?: boolean
  /** Answers how many files are new in the project, and whether the photos left this one. */
  onSend: (
    project: ProjectApiResponse,
    options: ToProjectOptions
  ) => Promise<{ added: number; moved: boolean }>
  onOpenProject: (project: ProjectApiResponse) => void
  /** The user stays in this project. */
  onClose: () => void
}

/** Puts photos of a project into another or a new one, and asks where to go on. */
export default function ToProjectDialog({
  count,
  sourceId,
  sourceName,
  create,
  canMove = true,
  onSend,
  onOpenProject,
  onClose,
}: ToProjectDialogProps) {
  const [step, setStep] = useState<'pick' | 'new'>(create ? 'new' : 'pick')
  const [draft, setDraft] = useState(createDraft)
  const [titleError, setTitleError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // With a project, it is there but the photos are not in it.
  const [error, setError] = useState<{ text: string; project?: ProjectApiResponse } | null>(null)
  const [created, setCreated] = useState<ProjectApiResponse | null>(null)
  const [done, setDone] = useState<{ project: ProjectApiResponse; text: string } | null>(null)
  const [move, setMove] = useState(false)
  const [chosenKeep, setKeep] = useState<boolean | null>(null)
  const formId = useId()
  const queryClient = useQueryClient()
  const { data: settings, isPending: settingsPending } = useQuery(SETTINGS_QUERY)
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const keep = chosenKeep ?? settings?.metadata_inheritance !== 'never'
  const existingTags = Array.from(new Set((projects ?? []).flatMap(({ tags }) => tags ?? [])))
  const photos = countPhotos(count)

  const send = async (destination: () => Promise<ProjectApiResponse>) => {
    setBusy(true)
    setError(null)
    let project: ProjectApiResponse | undefined
    try {
      let keepNow = keep
      if (chosenKeep === null) {
        // A quick choice must not overrule a setting that is still loading.
        const { metadata_inheritance } = await queryClient.ensureQueryData(SETTINGS_QUERY)
        keepNow = metadata_inheritance !== 'never'
      }
      project = await destination()
      const { added, moved } = await onSend(project, { keep: keepNow, move })
      const name = project.title
      setDone({
        project,
        text: moved
          ? t('{value} moved to “{name}”.', { value: photos, name })
          : added
            ? t('{value} added to “{name}”.', { value: photos, name })
            : t('“{name}” had the selection already.', { name }),
      })
    } catch (reason) {
      setError({ text: reason instanceof Error ? reason.message : '', project })
    }
    setBusy(false)
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    const { title, desc, client, tags } = finishDraft(draft)
    if (!title) {
      setTitleError(t('Project name is required.'))
      return
    }
    void send(async () => {
      // Trying again after an error must not create the project twice.
      if (created?.title === title) return created
      const project = await createProject({
        title,
        note: desc || undefined,
        client: draft.client.trim() ? client : undefined,
        tags,
      })
      setCreated(project)
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      return project
    })
  }

  const title = step === 'new' ? t('New project') : t('Add to project')

  if (done)
    return createPortal(
      <ModalShell
        title={title}
        subtitle={photos}
        onClose={onClose}
        footerRight={
          <>
            <button type="button" onClick={onClose} className="btn btn--secondary">
              {t('Stay here')}
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => onOpenProject(done.project)}
              className="btn btn--primary"
            >
              {t('Open project')}
            </button>
          </>
        }
      >
        <p role="status" className="text-body font-semibold">
          {done.text}
        </p>
        <p className="mt-2 text-body text-text-muted">
          {t('Open “{name}” now, or stay in “{sourceName}”?', {
            name: done.project.title,
            sourceName,
          })}
        </p>
      </ModalShell>,
      document.body
    )

  return createPortal(
    <ModalShell
      title={title}
      subtitle={photos}
      onClose={onClose}
      closeDisabled={busy}
      footerLeft={
        <div className="flex flex-col">
          <label className={CHECK}>
            <input
              type="checkbox"
              checked={keep}
              disabled={settingsPending || busy}
              onChange={(event) => setKeep(event.target.checked)}
              className="accent-primary"
            />
            {t('Keep ratings and edits')}
          </label>
          {canMove ? (
            <label className={CHECK}>
              <input
                type="checkbox"
                checked={move}
                disabled={busy}
                onChange={(event) => setMove(event.target.checked)}
                className="accent-primary"
              />
              {t('Remove from “{sourceName}”', { sourceName })}
            </label>
          ) : null}
        </div>
      }
      footerRight={
        step === 'new' ? (
          <>
            <button
              type="button"
              onClick={create ? onClose : () => setStep('pick')}
              disabled={busy}
              className="btn btn--secondary"
            >
              {create ? t('Cancel') : t('Back')}
            </button>
            <button type="submit" form={formId} disabled={busy} className="btn btn--primary">
              {busy ? t('Creating…') : t('Create project')}
            </button>
          </>
        ) : (
          <button type="button" onClick={onClose} disabled={busy} className="btn btn--secondary">
            {t('Cancel')}
          </button>
        )
      }
    >
      {error !== null ? (
        <p role="alert" className="message message--danger mb-4">
          {step === 'pick'
            ? t('Could not add the photos. {error}', { error: error.text })
            : error.project
              ? t('“{name}” was created, but the photos could not be added. {error}', {
                  name: error.project.title,
                  error: error.text,
                })
              : t('The project could not be created. {error}', { error: error.text })}
        </p>
      ) : null}
      {step === 'new' ? (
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
        </form>
      ) : busy ? (
        <p role="status" className="py-6 text-center text-sm font-semibold">
          {t('Adding {value}…', { value: photos })}
        </p>
      ) : (
        <ProjectPicker
          onPick={(project) => void send(async () => project)}
          onNew={() => {
            setError(null)
            setStep('new')
          }}
          unavailable={(project) => (project.id === sourceId ? t('This project') : undefined)}
        />
      )}
    </ModalShell>,
    document.body
  )
}
