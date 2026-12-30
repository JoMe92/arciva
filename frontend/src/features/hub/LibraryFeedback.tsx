import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ActiveFilter } from '../../components/ActiveFilters'
import Disclosure from '../../components/Disclosure'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'
import type { ClientFilter } from '../../shared/api/galleries'
import { fetchFeatures } from '../../shared/api/features'
import { listProjects } from '../../shared/api/projects'
import { t } from '../../shared/i18n'
import { canDo } from '../../shared/library'
import {
  ClientFeedbackFilters,
  feedbackActive,
  feedbackChips,
} from '../galleries/ClientFeedbackFilters'
import { FeedbackSync, useFeedbackGalleries } from '../galleries/FeedbackSync'
import type { HubFilterState } from './types'

/** A project matters only for the saved stars, never for the client's criteria alone. */
function comparison(next: ClientFilter, project?: string): HubFilterState['feedback'] {
  return feedbackActive(next) ? { ...next, project: next.mine ? project : undefined } : undefined
}

export function useLibraryFeedback(
  value: HubFilterState['feedback'],
  change: (next: Partial<HubFilterState>) => void,
  filtersOpen: boolean,
  projectId?: string
) {
  // An older server silently ignores new conditions. Wait before asking for a
  // restored list and provide a retry if the capabilities couldn't be checked.
  const server = canDo('galleries')
  const features = useQuery({
    queryKey: ['server-features'],
    queryFn: fetchFeatures,
    staleTime: Infinity,
    retry: 1,
    enabled: server,
  })
  const available = server && features.data?.includes('client-feedback')
  const [expanded, setExpanded] = useState(Boolean(value))
  const editing = Boolean(available && filtersOpen && expanded)
  const [draft, setDraft] = useState<string>()
  const project = value?.project ?? draft ?? projectId
  const projects = useQuery({
    queryKey: ['projects'],
    queryFn: listProjects,
    enabled: editing || Boolean(available && value?.project),
  })
  const title = projects.data?.find((p) => p.id === project)?.title
  const withoutMine = { ...value, mine: undefined }
  const needsList = Boolean(available && feedbackActive(withoutMine))
  const list = useFeedbackGalleries(undefined, editing || needsList)
  const galleries = list.data ?? []
  const update = (next: ClientFilter, inProject = project) =>
    change({
      feedback: comparison(next, inProject),
      ...(next.mine && { rating: 0 }),
    })
  const chips: ActiveFilter[] = []
  if (value?.mine)
    chips.push({
      label: projects.data
        ? t('My rating in {project} · {stars} ★', {
            project: title ?? t('Unavailable project'),
            stars: value.mine,
          })
        : t('My rating · {value}', { value: `${value.mine} ★` }),
      onRemove: () => update(withoutMine),
    })
  if (value)
    chips.push(
      ...feedbackChips(withoutMine, (next) => update({ ...next, mine: value.mine }), galleries)
    )

  const blocked =
    !value || available ? null : server && features.isPending ? (
      <Loading>{t('Loading client feedback…')}</Loading>
    ) : (
      <>
        {server && features.error ? (
          <LoadFailed onRetry={features.refetch}>{features.error.message}</LoadFailed>
        ) : server ? (
          t('The server needs an update for this. Update Arciva there first.')
        ) : (
          t('Client feedback needs your Arciva server.')
        )}
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => change({ feedback: undefined })}
        >
          {t('Remove client feedback filters')}
        </button>
      </>
    )
  const panel = available ? (
    <div className="col-span-full min-w-0 w-full">
      <Disclosure bare title={t('Client feedback')} open={expanded} onToggle={setExpanded}>
        {editing ? (
          <>
            {projects.error ? (
              <LoadFailed onRetry={projects.refetch}>
                {t('Could not load the projects. {message}', { message: projects.error.message })}
              </LoadFailed>
            ) : null}
            {projects.isPending ? (
              <Loading>{t('Loading the projects…')}</Loading>
            ) : projects.data && (projects.data.length || value?.project) ? (
              <label className="flex min-w-0 flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
                <span className="font-medium">{t('Project for my rating')}</span>
                <select
                  className="field field--compact lg:w-auto lg:max-w-sm"
                  value={project ?? ''}
                  onChange={(event) => {
                    const id = event.target.value
                    setDraft(id)
                    if (value?.mine) update(id ? value : withoutMine, id)
                  }}
                >
                  <option value="">{t('Choose a project…')}</option>
                  {project && !title ? (
                    <option value={project} disabled>
                      {t('Unavailable project')}
                    </option>
                  ) : null}
                  {projects.data.map(({ id, title }) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <ClientFeedbackFilters
              hideLegend
              value={value ?? {}}
              onChange={(next) => update(next)}
              galleries={galleries}
              allowMine={Boolean(title || value?.mine)}
            />
            {list.error ? (
              <LoadFailed onRetry={list.refetch}>{list.error.message}</LoadFailed>
            ) : list.isPending ? (
              <Loading>{t('Loading…')}</Loading>
            ) : null}
            <FeedbackSync galleries={galleries} galleryId={value?.gallery} />
          </>
        ) : null}
      </Disclosure>
    </div>
  ) : null
  return {
    panel,
    chips,
    galleries,
    blocked,
    stale:
      needsList && !editing && list.error ? (
        <LoadFailed onRetry={list.refetch}>
          {t('Feedback could not be updated. Showing the last known state.')}
        </LoadFailed>
      ) : null,
    changeMinimum: (rating: number) => change({ rating, feedback: comparison(withoutMine) }),
    edit: () => setExpanded(true),
    resetProject: () => setDraft(undefined),
  }
}
