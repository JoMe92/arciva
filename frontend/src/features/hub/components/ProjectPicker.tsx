import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRightIcon } from '../../workspace/components/icons'
import { withBase } from '../../../shared/api/base'
import { listProjects, type ProjectApiResponse } from '../../../shared/api/projects'
import { t } from '../../../shared/i18n'

const rowClass =
  'flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left text-sm font-semibold hover:bg-[var(--surface-hover,#F4EBDD)] disabled:opacity-60 disabled:hover:bg-transparent'

/** Fewer projects are found faster by looking. */
const MANY_PROJECTS = 10

type ProjectPickerProps = {
  onPick: (project: ProjectApiResponse) => void
  onCreate: (title: string) => void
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
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          const name = title.trim()
          if (name) onCreate(name)
        }}
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label={t('Name of a new project')}
          placeholder={t('New project')}
          className="h-11 min-w-0 flex-1 rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-4 text-base lg:text-sm"
        />
        <button
          type="submit"
          disabled={!title.trim()}
          className="h-11 rounded-full bg-[var(--primary,#A56A4A)] px-5 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)] disabled:opacity-45"
        >
          {t('Create')}
        </button>
      </form>
      {error && !data ? (
        <div role="alert" className="text-body text-danger">
          <p>{t('Could not load the projects. {message}', { message: error.message })}</p>
          <button type="button" onClick={() => void refetch()} className="btn btn--secondary mt-2">
            {t('Try again')}
          </button>
        </div>
      ) : null}
      {all.length > MANY_PROJECTS ? (
        <input
          type="search"
          value={wanted}
          onChange={(event) => setWanted(event.target.value)}
          aria-label={t('Search projects…')}
          placeholder={t('Search projects…')}
          className="field w-full"
        />
      ) : null}
      {needle && !projects.length ? <p className="field-hint">{t('No projects found.')}</p> : null}
      {onNone || projects.length ? (
        <ul
          aria-label={t('Destination')}
          className="divide-y divide-[var(--border,#E1D3B9)] overflow-hidden rounded-xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]"
        >
          {onNone ? (
            <li>
              <button type="button" onClick={onNone} className={rowClass}>
                <span className="flex-1">{noneLabel}</span>
                <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ) : null}
          {projects.map((project) => {
            const cover = withBase(project.preview_images?.[0]?.thumb_url)
            const reason = unavailable?.(project)
            return (
              <li key={project.id}>
                <button
                  type="button"
                  onClick={() => onPick(project)}
                  disabled={!!reason}
                  className={rowClass}
                >
                  {cover ? (
                    <img
                      src={cover}
                      alt=""
                      loading="lazy"
                      className="h-10 w-10 flex-shrink-0 rounded object-cover"
                    />
                  ) : (
                    <span className="h-10 w-10 flex-shrink-0 rounded bg-[var(--sand-100,#F3EBDD)]" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{project.title}</span>
                  {reason ? (
                    <span className="flex-shrink-0 text-xs font-normal">{reason}</span>
                  ) : (
                    <ChevronRightIcon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
