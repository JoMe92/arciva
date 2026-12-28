import { useCallback, useMemo, type ComponentProps } from 'react'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { listAssetProjects } from '../../../shared/api/assets'
import { useShared, type Shared } from '../../../shared/hooks/useShared'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'
import { InspectorPanel } from './InspectorPanel'
import { DetailView, GridView } from './Views'

/** The edits of the open photo while a slider moves. Null at rest. */
export type LiveEdits = Shared<{ assetId: string | null; state: QuickFixState } | null>

/** Only what uses this draws with every movement, and not the whole project around it. */
const useMovingEdits = (live: LiveEdits, photoId: string | null) =>
  useShared(live, (moving) => (moving?.assetId === photoId ? moving.state : null))

/** `DetailView` with the values of a slider that is moving. */
export function LiveDetailView({
  live,
  photoId,
  edits,
  uncropped = false,
  ...view
}: Omit<ComponentProps<typeof DetailView>, 'quickFixState' | 'adjusting'> & {
  live: LiveEdits
  photoId: string | null
  /** What is shown at rest. */
  edits: QuickFixState | null
  uncropped?: boolean
}) {
  const moving = useMovingEdits(live, photoId)
  const state = moving ?? edits
  const shown = useMemo(
    () => (uncropped && state ? { ...state, crop: createDefaultQuickFixState().crop } : state),
    [state, uncropped]
  )
  return <DetailView {...view} quickFixState={shown} adjusting={Boolean(moving)} />
}

/** `GridView` with the values of a slider that is moving. */
export function LiveGridView({
  live,
  photoId,
  adjustmentsOf,
  ...view
}: Omit<ComponentProps<typeof GridView>, 'adjustmentsOf'> & {
  live: LiveEdits
  photoId: string | null
  /** The edits of a photo while those of the open one are `moving`. */
  adjustmentsOf: (id: string, moving: QuickFixState | null) => QuickFixState | null
}) {
  const moving = useMovingEdits(live, photoId)
  const adjustmentsNow = useCallback(
    (id: string) => adjustmentsOf(id, moving),
    [adjustmentsOf, moving]
  )
  return <GridView {...view} adjustmentsOf={adjustmentsNow} />
}

/** The projects that have a photo. */
export const projectsOfPhoto = (photoId: string | null) =>
  queryOptions({
    queryKey: ['asset-projects', photoId],
    queryFn: () => listAssetProjects(photoId as string),
    enabled: Boolean(photoId),
    staleTime: 1000 * 60 * 5,
  })

/** `InspectorPanel` with the other projects of the photo. */
export function PhotoPanel({
  photoId,
  projectId,
  ...panel
}: Omit<ComponentProps<typeof InspectorPanel>, 'otherProjects'> & {
  photoId: string | null
  projectId: string | undefined
}) {
  const { data: projects } = useQuery(projectsOfPhoto(photoId))
  const otherProjects = useMemo(
    () =>
      (projects ?? [])
        .filter((project) => project.project_id !== projectId)
        .map((project) => ({ id: project.project_id, name: project.name })),
    [projects, projectId]
  )
  return <InspectorPanel {...panel} otherProjects={otherProjects} />
}
