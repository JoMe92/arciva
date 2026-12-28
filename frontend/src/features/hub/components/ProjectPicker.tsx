import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Field from '../../../components/Field'
import List, { ListRow } from '../../../components/List'
import { ChevronRightIcon, PlusIcon } from '../../workspace/components/icons'
import { withBase } from '../../../shared/api/base'
import { listProjects, type ProjectApiResponse } from '../../../shared/api/projects'
import { t } from '../../../shared/i18n'
import Loading from '../../../components/Loading'
import LoadFailed from '../../../components/LoadFailed'

/** Fewer projects are found faster by looking. */
const MANY_PROJECTS = 10

type ProjectPickerProps = {
  onPick: (project: ProjectApiResponse) => void
  /** Creates a project that has only a name. */
  onCreate?: (title: string) => void
  /** Leads to the fields of a new project instead. */
  onNew?: () => void
  /** Offers to go on without a project. */
  onNone?: () => void
  noneLabel?: string
  /** Why a project cannot be picked. */
  unavailable?: (project: ProjectApiResponse) => string | undefined
}

/** A new project or one of those that are not archived. */
export default function ProjectPicker({
  onPick,
  onCreate,
  onNew,
  onNone,
  noneLabel,
  unavailable,
}: ProjectPickerProps) {
  const [title, setTitle] = useState('')
  const { data, error, refetch } = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const [wanted, setWanted] = useState('')
  const all = data?.filter((project) => !project.archived) ?? []
  const needle = wanted.trim().toLowerCase()
  const projects = all.filter(({ title }) => title.toLowerCase().includes(needle))

  return (
    <div className="flex flex-col gap-4">
      {onNew ? (
        <button type="button" onClick={onNew} className="btn btn--secondary self-start">
          <PlusIcon className="h-4 w-4" aria-hidden="true" />
          {t('New project…')}
        </button>
      ) : null}
      {onCreate ? (
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const name = title.trim()
            if (name) onCreate(name)
          }}
        >
          <div className="min-w-0 flex-1">
            <Field label={t('Name of a new project')}>
              {(field) => (
                <input
                  {...field}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={200}
                  autoComplete="off"
                  enterKeyHint="go"
                  placeholder={t('For example, Summer 2026')}
                />
              )}
            </Field>
          </div>
          <button type="submit" disabled={!title.trim()} className="btn btn--secondary">
            {t('Create')}
          </button>
        </form>
      ) : null}
      {error && !data ? (
        <LoadFailed onRetry={refetch}>
          {t('Could not load the projects. {message}', { message: error.message })}
        </LoadFailed>
      ) : null}
      {!data && !error ? <Loading>{t('Loading the projects…')}</Loading> : null}
      {all.length > MANY_PROJECTS ? (
        <input
          type="search"
          value={wanted}
          onChange={(event) => setWanted(event.target.value)}
          aria-label={t('Search projects…')}
          placeholder={t('Search projects…')}
          className="field field--search w-full"
        />
      ) : null}
      {needle && !projects.length ? <p className="field-hint">{t('No projects found.')}</p> : null}
      {onNone || projects.length ? (
        <List label={t('Destination')}>
          {onNone ? <ListRow title={noneLabel} onOpen={onNone} /> : null}
          {projects.map((project) => {
            const cover = withBase(project.preview_images?.[0]?.thumb_url)
            const reason = unavailable?.(project)
            return (
              <ListRow
                key={project.id}
                title={project.title}
                detail={reason}
                disabled={!!reason}
                onOpen={() => onPick(project)}
                media={
                  cover ? (
                    <img
                      src={cover}
                      alt=""
                      loading="lazy"
                      className="h-10 w-10 flex-shrink-0 rounded-tile object-cover"
                    />
                  ) : (
                    <span className="h-10 w-10 flex-shrink-0 rounded-tile bg-surface-muted" />
                  )
                }
              />
            )
          })}
        </List>
      ) : null}
    </div>
  )
}
