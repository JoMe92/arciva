import { useCallback, useMemo, type ComponentProps } from 'react'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { listAssetProjects } from '../../../shared/api/assets'
import { useShared, type Shared } from '../../../shared/hooks/useShared'
import { waitFor } from '../passing'
import {
  createDefaultQuickFixState,
  differsInFineDetail,
  geometryEqual,
  type QuickFixState,
} from '../quickFixState'
import { InspectorPanel } from './InspectorPanel'
import { DetailView, GridView } from './Views'

/** The edits of the open photo while a slider moves. Null at rest. */
export type LiveEdits = Shared<{ assetId: string | null; state: QuickFixState } | null>

/** Only what uses this draws with every movement, and not the whole project around it. */
const useMovingEdits = (live: LiveEdits, assetId: string | null) =>
  useShared(live, (moving) => (assetId && moving?.assetId === assetId ? moving.state : null))

const NO_EDITS = createDefaultQuickFixState()

type LiveDetailViewProps = Omit<
  ComponentProps<typeof DetailView>,
  'quickFixState' | 'adjusting' | 'judgesDetail' | 'gridShown'
> & {
  live: LiveEdits
  assetId: string | null
  /** The edits as they are saved. */
  saved: QuickFixState | null
  /** What to show of them while no slider moves. */
  shown: QuickFixState | null
  /** Without the crop, for tools that need the edge of the film. */
  uncropped: boolean
}

/** The open photo, which follows a slider at once. */
export function LiveDetailView({
  live,
  assetId,
  saved,
  shown,
  uncropped,
  ...view
}: LiveDetailViewProps) {
  const moving = useMovingEdits(live, assetId)
  const edits = moving ?? shown
  const state = useMemo(
    () => (uncropped && edits ? { ...edits, crop: NO_EDITS.crop } : edits),
    [edits, uncropped]
  )
  const judgesDetail = useMemo(
    () => moving !== null && differsInFineDetail(saved ?? NO_EDITS, moving),
    [moving, saved]
  )
  return (
    <DetailView
      {...view}
      quickFixState={state}
      adjusting={Boolean(moving)}
      judgesDetail={judgesDetail}
      // A slider changes the perspective right now, so straight lines help.
      gridShown={Boolean(moving && !geometryEqual(moving.geometry, (saved ?? NO_EDITS).geometry))}
    />
  )
}

type LiveGridViewProps = Omit<ComponentProps<typeof GridView>, 'adjustmentsOf'> & {
  live: LiveEdits
  assetId: string | null
  savedOf: (photoId: string) => QuickFixState | null
  /** The edits of another photo that changes with the open one. */
  togetherWith: (photoId: string, moving: QuickFixState) => QuickFixState | null
}

/** A slider that is moved changes all photos it will apply to. */
export function LiveGridView({ live, assetId, savedOf, togetherWith, ...view }: LiveGridViewProps) {
  const moving = useMovingEdits(live, assetId)
  const adjustmentsOf = useCallback(
    (id: string) => {
      if (!moving) return savedOf(id)
      return id === assetId ? moving : togetherWith(id, moving)
    },
    [assetId, moving, savedOf, togetherWith]
  )
  return <GridView {...view} adjustmentsOf={adjustmentsOf} />
}

/** The projects that have a photo. */
export const projectsOfPhoto = (photoId: string | null) =>
  queryOptions({
    queryKey: ['asset-projects', photoId],
    queryFn: async ({ signal }) => {
      await waitFor(photoId as string, signal)
      return listAssetProjects(photoId as string, signal)
    },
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
