import React, {
  useMemo,
  useRef,
  useEffect,
  useLayoutEffect,
  useState,
  useCallback,
  useSyncExternalStore,
} from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  onlineManager,
  replaceEqualDeep,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { developedPreview, TOKENS } from './utils'
import {
  fetchPhotoOrder,
  fetchProjectChanges,
  FIRST_PHOTOS,
  listProjectAssets,
  assetThumbUrl,
  assetPreviewUrl,
  getAsset,
  linkAssetsToProject,
  type AssetListItem,
  type ProjectChanges,
  type AssetDetail,
  suggestAdjustments,
  analyzeFilm,
  turnPhotos,
  type AssetInteractionUpdateResponse,
} from '../../shared/api/assets'
import {
  getProject,
  updateProject,
  type ProjectApiResponse,
  type ProjectUpdatePayload,
} from '../../shared/api/projects'
import { isRawFile, isVideoFile } from '../../shared/photoFiles'
import { placeholderRatioForAspect, RATIO_DIMENSIONS } from '../../shared/placeholder'
import type { Photo, ImgType, ColorTag, InteractionPatch } from './types'
import { byIdNow, followList, followSet, photoIdNow } from './photoIds'
import { PhoneEditNote, RawNote } from '../phone/PhoneNotes'
import { canDo, onPhotoId, onSync, type ServerAbility } from '../../shared/library'
import { canEditOnPhone } from '../../shared/phone'
import { PhoneFilters, TopBar as DrawnTopBar } from './components/TopBar'
import { CompareDialog, MAX_COMPARED } from './components/CompareDialog'
import { Slideshow } from './components/Slideshow'
import type { QuickFixAction } from './autoActions'
import { Sidebar as DrawnSidebar } from './components/Sidebar'
import { type InspectorTab } from './components/InspectorPanel'
import { CropControls } from './components/CropControls'
import {
  LiveDetailView,
  LiveGridView,
  PhotoPanel,
  projectsOfPhoto,
  type LiveEdits,
} from './components/LiveViews'
import { memoEvents } from '../../shared/components/memoEvents'
import { StripImage } from './components/Views'
import {
  commonCulling,
  CullingBar as DrawnCullingBar,
  HiddenRejects,
  MobileGridToolbar,
  MobileNav,
  SlidersIcon,
} from './components/MobileComponents'
import { NoResults } from './components/Common'
import { LoadingNotice, PhotoGridSkeleton } from './components/LoadingPhotos'
import { ProjectGone } from './components/ProjectGone'
import { EditBatch, ProjectEdits } from './edits/projectEdits'
import { keepProjectList, leftProjectList, releasePartialList } from './leftProjects'
import { computeCols } from './utils'
import { waitFor } from './passing'
import {
  type DateTreeNode,
  type GridSelectOptions,
  type MobileWorkspacePanel,
  type WorkspaceFilterControls,
} from './types'
import { activeFilters } from './activeFilters'
import { fetchProjectFeedback, type ClientFilter } from '../../shared/api/galleries'
import { filterByClient, withFeedback } from './clientFeedback'
import { feedbackActive } from '../galleries/ClientFeedbackFilters'
import { useFeedbackGalleries } from '../galleries/FeedbackSync'
import Loading from '../../components/Loading'
import { useClientRequests } from './components/ClientRequests'
import {
  createCropDraft,
  cropFromDraft,
  withinPicture,
  type CropDraft,
  type MirrorAxis,
} from './cropUtils'
import {
  QuickFixState,
  createDefaultQuickFixState,
  cloneQuickFixState,
  cropEqual,
  geometryEqual,
  quickFixStateFromApi,
  hasLook,
  hasPortableLook,
  copyGroups,
  mirrorEdits,
  groupsToCopy,
  describeChange,
  describeReset,
  withFraming,
  withoutLook,
  areQuickFixStatesEqual,
  copyChangedGroups,
  type QuickFixGroupKey,
} from './quickFixState'
import { applyLook, onlySetsProfile, setsProfile, type Look } from './lookSteps'
import PhotoSteps from '../../components/PhotoSteps'
import PhotoWarnings from '../../components/PhotoWarnings'
import { buildMetadataRows, buildPhotoFacts, formatBytes, isInWork } from './photoFacts'
import { useHistory, type HistoryItem } from '../../shared/hooks/useHistory'
import { createShared } from '../../shared/hooks/useShared'
import { useSteady } from '../../shared/hooks/useSteady'
import { useShortcuts } from '../../shared/hooks/useShortcuts'
import { describeMarks, givesMark, groupMarks, LABEL_KEYS, marksBefore } from './marks'
import { useNextAfterRating } from './useNextAfterRating'
import { lastVisit, rememberVisit } from './lastVisit'
import type { GridHandle } from './components/PhotoGridLayout'

const SAVE_PATIENCE_MS = 15_000

import ImportDialog from './components/ImportDialog'
import ModalShell from '../../components/modals/ModalShell'
import { isExpected, startImport, useImporting, useImportingInto } from '../hub/importPhotos'
import { useChanges } from '../../shared/hooks/useChanges'
import { useListRequests } from './useListRequests'
import { filterPhotos, mergeChanges, stackPairs, waitingLast } from './photoChanges'
import ErrorBoundary from '../../components/ErrorBoundary'
import { menuPlace, type MenuPlace } from '../../components/menuPlace'
import { usePageMenu } from '../../components/pageMenu'
import type { MenuItem } from '../../components/MenuEntries'
import { useBack } from '../../shared/back'
import { coversPhotos, isTyping, movesControl } from '../../shared/keyboard'
import PhotoMenu from './PhotoMenu'
import { photoDate, usePhotoFinder } from './photoFinder'
import { usePhotoDates } from '../../shared/hooks/usePhotoDates'
import RuleDialog from '../phone/RuleDialog'
import { useBackup } from '../phone/useBackup'
import { usePhotoSource } from '../../shared/hooks/usePhotoSource'
import { useServerCan } from '../../shared/hooks/useServerCan'
import { showsSource, type SourceFilter } from '../../shared/sourceFilter'
import { usePhotoKind } from '../../shared/hooks/usePhotoKind'
import { useKeepPhotos } from '../../shared/hooks/useKeepPhotos'
import { DiscardNote, openDiscard } from '../ai/discard'
import PhotoKindDialog from '../../components/modals/PhotoKindDialog'
import { usePhotoPlaces } from '../../shared/hooks/usePhotoPlaces'
import { usePhotoTexts } from '../../shared/hooks/usePhotoTexts'
import { useFilmData } from '../../shared/hooks/useFilmData'
import { useKeptView } from '../../shared/hooks/useKeptView'
import { newPlace, type GridPlace } from '../../shared/gridPlace'
import { PasteEditsDialog } from './components/PasteEditsDialog'
import { fetchImageHubMatches } from '../../shared/api/hub'
import { ChartDialog, type ChartChange, type ChartScope } from '../color/ChartDialog'
import PhotoDateDialog from '../../components/modals/PhotoDateDialog'
import PhotoPlaceDialog from '../../components/modals/PhotoPlaceDialog'
import PhotoTextsDialog from '../../components/modals/PhotoTextsDialog'
import FilmDataDialog from '../../components/modals/FilmDataDialog'
import { FilmToolContext, openFilmTool, type FilmToolProps } from './film/FilmTool'
import { FilmEditsContext } from './film/filmThumb'
import { useFilmDeveloper, type FilmPart } from './film/useFilmDeveloper'
import type { FilmKind } from './film/types'
import { filmRoll } from './film/filmRoll'
import { useAutoAdjust } from './useAutoAdjust'
import { useLayerKeys } from './layers/useLayerKeys'
import { isDrawn } from './layers/layerState'
import { useLocalEdits } from './layers/useLocalEdits'
import { useTurnPhotos } from './useTurnPhotos'
import { useRoomBesideAgent } from '../agent/agentSize'
import { fitGridSize, fitPanels, usePanelWidth, type Side } from './panelFit'
import { useAgentChanges, useTellAgent } from '../agent/agentStore'
import { AgentButton } from '../agent/Agent'
import RatingReasons from '../ai/RatingReasons'
import InThisPhoto from '../things/InThisPhoto'
import { useAi } from '../ai/useAi'
import {
  acceptedMessage,
  openSuggestion,
  shownStars,
  SuggestionsContext,
  type Suggestions,
} from '../ai/suggestions'
import { acceptRatings, getSuggestions, takeBackRatings } from '../../shared/api/ai'
import { selectedInOrder } from '../../shared/selectedInOrder'
import { useOpenPhotoPlace } from './useOpenPhotoPlace'
import { usePhotoAids } from './usePhotoAids'
import { HistogramBar } from './components/PhotoTonesPanel'
import ExportDialog from './ExportDialog'
import { exportOnDevice } from './deviceExport'
import { MergeDialog } from './MergeDialog'
import { PrintDialog } from './PrintDialog'
import { ShareGalleryDialog } from '../galleries/ShareGalleryDialog'
import { arrangeStacks, countWithStacks, withStacked } from './photoStacks'
import { usePhotoStacks } from './usePhotoStacks'
import { useKeptProject } from './useKeptProject'
import MissingPicture, { useBestPicture } from '../phone/MissingPicture'
import SavingRow from '../phone/SavingRow'
import { useAllowedProject } from '../phone/useAllowedProject'
import { usePhotosHere } from '../phone/usePhotosHere'
import { isConnected, subscribeConnection } from '../../shared/offline'
import { useServerGap } from '../../shared/serverGaps'
import { warmUpRenderer } from './worker/client'
import { framingForPhoto, withoutGroup } from './perspective/framing'
import { loadGeometry, useGeometryReady } from './perspective/geometry'
import { useLineTool } from './perspective/useLineTool'
import NoticeBar from '../../components/NoticeBar'
import type { EditNotice } from './analyzePhotos'
import {
  hasWaitingMarks,
  queueEdits,
  noteServerPhotos,
  queueMarks,
  sendNow,
  waitingEdits,
  waitingMarks,
  type OutboxEvent,
} from '../../shared/saving/outbox'
import { useOutboxEvents } from '../../shared/saving/useOutbox'
import { captureTime } from '../../shared/captureTime'
import { countLabel } from '../hub/utils'
import { countPhotos } from '../../shared/countPhotos'
import MeaningSearchState from '../ai/MeaningSearchState'
import {
  moveToTrash,
  removeFromProject,
  restoreFromTrash,
  restoreToProject,
} from '../../shared/api/trash'
import { CompareButton, SplitButton, useEditShortcuts } from './components/CompareButton'
import SettingsDialog from '../../components/modals/SettingsDialog'
import SortSelect, { SortProblem } from './components/SortSelect'
import SelectionBar from './components/SelectionBar'
import { slideshowLabel, type PhotoActions } from './components/photoActions'
import ToProjectDialog, { type ToProjectOptions } from './components/ToProjectDialog'
import type { MergeKind } from '../../shared/api/photoMerges'
import { gridImages } from '../../shared/api/gridImages'
import { withBase } from '../../shared/api/base'
import { useAuth } from '../auth/AuthContext'
import { useAnalogTools } from '../auth/useAnalogTools'
import {
  CheckIcon,
  ExportIcon,
  ImportIcon,
  LayoutListIcon,
  PlayIcon,
  PreviewIcon,
  FolderMinusIcon,
} from './components/icons'
import ActionBar from '../../components/ActionBar'
import ActiveFilters, { clearAndFocus } from '../../components/ActiveFilters'
import EmptyState from '../../components/EmptyState'
import { CloudIcon } from '../../shared/icons/CloudIcon'
import NoConnection from '../../components/NoConnection'
import { useNoConnection } from '../../shared/hooks/useNoConnection'
import WarningIcon from '../../shared/icons/WarningIcon'
import type { RequestError } from '../../shared/api/request'
import ImportProgress from '../hub/components/ImportProgress'
import TurnIcon from '../../components/TurnIcon'
import UprightIcon from '../../components/UprightIcon'
import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { ProcessingNotice } from './components/ProcessingNotice'
import NewCreationDialog, { type ChosenPhoto } from '../creations/NewCreationDialog'
import ProjectDrafts from '../creations/ProjectDrafts'
import { SocialMediaExportModal } from './modals/SocialMediaExportModal'
import { nameDate } from '../../shared/dateScale'
import { createVisibleIndex } from './visibleIndex'
import { indexPhotos, matchingPositions, orderPhotos, replacePhotos } from './projectIndex'
import { describeSelection } from './projectSelection'
import {
  calendarScale,
  inDate,
  makeMonthKey,
  makeDayKey,
  normalizeDayParam,
  normalizeMonthParam,
  normalizeYearParam,
} from './projectDates'
import { useRemembered } from '../../shared/hooks/useRemembered'
import { count, t } from '../../shared/i18n'
import { needsServer } from '../../shared/native'
import LoadFailed from '../../components/LoadFailed'

const LEFT_MIN_WIDTH = 240
const LEFT_MAX_WIDTH = 560
const LEFT_DEFAULT_WIDTH = 260
const LEFT_COLLAPSED_WIDTH = 56
/** The seven parts of the edits need as much. */
const RIGHT_MIN_WIDTH = 320
const RIGHT_MAX_WIDTH = 560
const RIGHT_DEFAULT_WIDTH = 320
const RIGHT_COLLAPSED_WIDTH = 56
const HANDLE_WIDTH = 12
const RESIZE_STEP = 16
const COMPACT_SKELETON_SIZE = 110
const NOT_ALL_LOADED = t(
  'Not all photos are loaded yet. Please try again when the list is complete.'
)
/** Changes come one by one. The whole list only follows if they do not explain it. */
const FULL_REFRESH_MS = 15_000
const DETAIL_MIN_ZOOM = 1
const DETAIL_MAX_ZOOM = 4
// Below these widths a side panel starts collapsed so the photo keeps enough room.
const LEFT_PANEL_MIN_VIEWPORT = 1360
const RIGHT_PANEL_MIN_VIEWPORT = 1180

/** Compact layout position, kept in the history entry so the back gesture works. */
type CompactNavState = { panel: MobileWorkspacePanel; photoOpen: boolean }
const COMPACT_ROOT: CompactNavState = { panel: 'photos', photoOpen: false }

function detectAspect(
  width?: number | null,
  height?: number | null
): 'portrait' | 'landscape' | 'square' {
  if (!width || !height) return 'square'
  if (width > height) return 'landscape'
  if (height > width) return 'portrait'
  return 'square'
}

/** After a long pause, the server no longer expects a photo that this page still sends. */
const warningsOf = (id: string, codes: string[]) =>
  codes.includes('NOT_UPLOADED') && isExpected(id) ? [] : codes

export function mapAssetToPhoto(item: AssetListItem, existing?: Photo): Photo {
  const name = item.original_filename ?? existing?.name ?? t('Untitled asset')
  const type = inferTypeFromName(name)
  const capturedAt = captureTime(item.taken_at)
  const uploadedAt = item.created_at ?? existing?.uploadedAt ?? null
  const date = capturedAt ?? uploadedAt ?? existing?.date ?? null
  const thumbSrc = assetThumbUrl(item) ?? existing?.thumbSrc ?? null
  const gridSrc = withBase(item.grid_url) ?? existing?.gridSrc ?? null
  const previewSrc = assetPreviewUrl(item) ?? existing?.previewSrc ?? thumbSrc
  const aspect = detectAspect(item.width, item.height)
  const placeholderRatio = existing?.placeholderRatio ?? placeholderRatioForAspect(aspect)

  const isPreview =
    typeof item.is_preview === 'boolean' ? item.is_preview : (existing?.isPreview ?? false)
  const ratingValue = typeof item.rating === 'number' ? item.rating : (existing?.rating ?? 0)
  const rating = Math.max(0, Math.min(5, ratingValue)) as Photo['rating']
  const picked = typeof item.picked === 'boolean' ? item.picked : (existing?.picked ?? false)
  const rejected =
    typeof item.rejected === 'boolean' ? item.rejected : (existing?.rejected ?? false)
  const colorFromApi = item.color_label ?? existing?.tag ?? 'None'
  const colorLabel = (['None', 'Red', 'Green', 'Blue', 'Yellow', 'Purple'] as ColorTag[]).includes(
    colorFromApi as ColorTag
  )
    ? (colorFromApi as ColorTag)
    : (existing?.tag ?? 'None')
  const stackPrimaryAssetId =
    item.stack_primary_asset_id ?? existing?.stackPrimaryAssetId ?? item.id
  const pairId = item.pair_id ?? existing?.pairId ?? null
  const pairedAssetId = item.paired_asset_id ?? existing?.pairedAssetId ?? null
  const pairedAssetType = item.paired_asset_type ?? existing?.pairedAssetType ?? null
  const basename = item.basename ?? existing?.basename ?? null

  return {
    id: item.id,
    name,
    type,
    date,
    capturedAt,
    uploadedAt,
    rating,
    picked,
    rejected,
    tag: colorLabel,
    thumbSrc,
    gridImages: gridImages(item) ?? existing?.gridImages ?? null,
    gridSrc,
    previewSrc,
    placeholder: item.placeholder ?? existing?.placeholder ?? null,
    placeholderRatio,
    aspectRatio:
      item.width && item.height ? item.width / item.height : (existing?.aspectRatio ?? null),
    pixelWidth: item.width ?? existing?.pixelWidth ?? null,
    turn: item.turn ?? existing?.turn,
    isPreview,
    previewOrder:
      typeof item.preview_order === 'number'
        ? item.preview_order
        : (existing?.previewOrder ?? null),
    exported: item.exported ?? existing?.exported ?? false,
    // Every answer says it, so what was known before does not count.
    onPhone: item.on_phone ?? false,
    // Null is an answer too: somebody took the mark back.
    source: item.source === undefined ? existing?.source : item.source,
    kind: item.kind === undefined ? existing?.kind : item.kind,
    metadataWarnings: Array.isArray(item.metadata_warnings)
      ? warningsOf(item.id, item.metadata_warnings)
      : (existing?.metadataWarnings ?? []),
    status: item.status,
    basename,
    pairId,
    pairedAssetId,
    pairedAssetType,
    stackPrimaryAssetId,
    hasEdits: Boolean(
      item.metadata_state?.edits &&
      typeof item.metadata_state.edits === 'object' &&
      Object.keys(item.metadata_state.edits).length > 0
    ),
  }
}

function mergePhotosFromItems(
  projectId: string,
  current: Photo[],
  items: AssetListItem[]
): Photo[] {
  if (!items.length) return current
  const changed = new Map(items.map((item) => [item.id, item]))
  return replacePhotos(current, changed, (photo, item) => {
    // A confirmation of the local marks should not rebuild the grid. Compare the
    // whole photo after pending marks, as the server may also send a new preview.
    const next = withWaitingMarks(projectId, mapAssetToPhoto(item, photo))
    return replaceEqualDeep(photo, next)
  })
}

const marksOf = ({ rating, color_label, picked, rejected }: AssetListItem) =>
  Object.fromEntries(
    Object.entries({ rating, color_label, picked, rejected }).filter(([, value]) => value != null)
  )

const withMarksOf = ({ rating, tag, picked, rejected }: Photo, photo: Photo): Photo => ({
  ...photo,
  rating,
  tag,
  picked,
  rejected,
})

/** The photo of an answer, with the marks it does not know yet. */
function withWaitingMarks(projectId: string, photo: Photo): Photo {
  const marks = waitingMarks(projectId, photo.id)
  if (!marks) return photo
  const { colorLabel, ...rest } = marks
  return patchPhotoInteractions(photo, { ...rest, tag: colorLabel } as InteractionPatch)
}

function patchPhotoInteractions(photo: Photo, patch: InteractionPatch): Photo {
  let next = photo
  if (patch.rating !== undefined && patch.rating !== photo.rating) {
    next = next === photo ? { ...next, rating: patch.rating } : { ...next, rating: patch.rating }
  }
  if (patch.tag && patch.tag !== photo.tag) {
    next = next === photo ? { ...next, tag: patch.tag } : { ...next, tag: patch.tag }
  }
  if (patch.picked !== undefined && patch.picked !== photo.picked) {
    next =
      next === photo
        ? { ...next, picked: patch.picked, rejected: patch.picked ? false : next.rejected }
        : { ...next, picked: patch.picked, rejected: patch.picked ? false : next.rejected }
  }
  if (patch.rejected !== undefined && patch.rejected !== photo.rejected) {
    next =
      next === photo
        ? { ...next, rejected: patch.rejected, picked: patch.rejected ? false : next.picked }
        : { ...next, rejected: patch.rejected, picked: patch.rejected ? false : next.picked }
  }
  return next
}

/** What the photos show in all views of the project. */
function WorkspaceContexts({
  suggestions,
  filmEdits,
  filmTool,
  children,
}: {
  suggestions: Suggestions
  filmEdits: (photoId: string) => QuickFixState | undefined
  filmTool: FilmToolProps | null
  children: React.ReactNode
}) {
  return (
    <SuggestionsContext.Provider value={suggestions}>
      <FilmEditsContext.Provider value={filmEdits}>
        <FilmToolContext.Provider value={filmTool}>{children}</FilmToolContext.Provider>
      </FilmEditsContext.Provider>
    </SuggestionsContext.Provider>
  )
}

// Every key and every answer of the server draws the project, and these mostly stay the same.
const TopBar = memoEvents(DrawnTopBar)
const Sidebar = memoEvents(DrawnSidebar)
const CullingBar = memoEvents(DrawnCullingBar)

/** Every project gets its own instance, so waiting changes never reach another project. */
export default function ProjectWorkspacePage() {
  const { id } = useParams()
  return <ProjectWorkspace key={id} id={id} />
}

/** 422 is the answer to an address that cannot be one of a project. */
const isGone = (error: Error | null) =>
  [404, 422].includes((error as RequestError | null)?.status ?? 0)

function ProjectWorkspace({ id }: { id: string | undefined }) {
  const projectId = id ?? undefined
  const navigate = useNavigate()
  const location = useLocation()
  const { logout } = useAuth()
  const { compact: isMobileLayout, short: isShortLayout } = useCompactLayout()
  const queryClient = useQueryClient()
  const cachedProjects = queryClient.getQueryData<ProjectApiResponse[]>(['projects'])
  const cachedProject = cachedProjects?.find((proj) => proj.id === id)
  const {
    data: projectDetail,
    error: projectError,
    refetch: reloadProject,
  } = useQuery<ProjectApiResponse | undefined>({
    queryKey: ['project', id],
    queryFn: () => getProject(id as string),
    enabled: Boolean(id),
    initialData: cachedProject,
    retry: (failures, error) => !isGone(error) && failures < 3,
  })
  // Also after it was deleted on another device.
  const projectGone = isGone(projectError)
  // Its ID says nothing to anybody.
  const projectName = projectDetail?.title?.trim() || t('Project')
  const [stackPairsEnabled, setStackPairsEnabled] = useState(
    projectDetail?.stack_pairs_enabled ?? false
  )
  useEffect(() => {
    if (typeof projectDetail?.stack_pairs_enabled === 'boolean') {
      setStackPairsEnabled(projectDetail.stack_pairs_enabled)
    }
  }, [projectDetail?.stack_pairs_enabled])
  const applyProjectUpdate = useCallback(
    (updated: ProjectApiResponse) => {
      if (!id) return
      setStackPairsEnabled(updated.stack_pairs_enabled ?? false)
      queryClient.setQueryData(['project', id], updated)
      queryClient.setQueryData<ProjectApiResponse[] | undefined>(['projects'], (prev) => {
        if (!prev) return prev
        return prev.map((proj) =>
          proj.id === updated.id
            ? {
                ...proj,
                title: updated.title,
                updated_at: updated.updated_at,
                stack_pairs_enabled: updated.stack_pairs_enabled,
                client: updated.client,
                note: updated.note,
                tags: updated.tags ?? proj.tags,
                asset_count: updated.asset_count ?? proj.asset_count,
              }
            : proj
        )
      })
    },
    [id, queryClient]
  )

  const renameMutation = useMutation({
    mutationFn: ({ title }: { title: string }) => {
      if (!id) throw new Error(t('Project id missing'))
      return updateProject(id, { title })
    },
    onSuccess: (updated) => {
      applyProjectUpdate(updated)
    },
  })
  const stackToggleMutation = useMutation({
    mutationFn: (nextEnabled: boolean) => {
      if (!id) throw new Error(t('Project id missing'))
      return updateProject(id, { stack_pairs_enabled: nextEnabled })
    },
    onSuccess: (updated) => {
      applyProjectUpdate(updated)
      // The setting counts for the library and the other projects as well.
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^(imagehub-assets|pair-settings|projects?)$/.test(String(queryKey[0])),
      })
    },
  })
  const projectInfoMutation = useMutation({
    mutationFn: (patch: ProjectUpdatePayload) => {
      if (!id) throw new Error(t('Project id missing'))
      return updateProject(id, patch)
    },
    onSuccess: (updated) => {
      applyProjectUpdate(updated)
    },
  })
  const renameErrorValue = (renameMutation as { error?: unknown }).error
  const renameErrorMessage = renameMutation.isError
    ? renameErrorValue instanceof Error
      ? renameErrorValue.message
      : typeof renameErrorValue === 'string'
        ? renameErrorValue
        : t('Unable to rename project')
    : null
  const projectInfoErrorValue = (projectInfoMutation as { error?: unknown }).error
  const projectInfoErrorMessage = projectInfoMutation.isError
    ? projectInfoErrorValue instanceof Error
      ? projectInfoErrorValue.message
      : typeof projectInfoErrorValue === 'string'
        ? projectInfoErrorValue
        : t('Unable to update project details')
    : null
  const [searchParams, setSearchParams] = useSearchParams()

  const [photos, setPhotos] = useState<Photo[]>([])
  const anyPhotos = photos.length > 0
  // Also without edits, as the first slider shall not wait for it.
  useEffect(() => (anyPhotos ? warmUpRenderer() : undefined), [anyPhotos])
  useEffect(() => {
    if (anyPhotos) void loadGeometry()
  }, [anyPhotos])
  const prevPhotosRef = useRef<Photo[]>([])
  const currentPhotoIdRef = useRef<string | null>(null)
  const [visit] = useState(() => (id ? lastVisit(id) : undefined))
  // A link may point past the first page. Do not open a different photo while it loads.
  const [entry] = useState(
    () => location.state as { photo?: string; feedback?: ClientFilter } | null
  )
  const [desktopView, setDesktopView] = useState<'grid' | 'detail'>(
    entry?.photo || entry?.feedback ? 'grid' : (visit?.view ?? 'grid')
  )
  const compactNav =
    (location.state as { workspace?: CompactNavState } | null)?.workspace ?? COMPACT_ROOT
  const activeMobilePanel = compactNav.panel
  const view = isMobileLayout ? (compactNav.photoOpen ? 'detail' : 'grid') : desktopView
  // "Edit" on a phone shows the photo with all tools, also if it was not opened in the grid.
  const photoInWork = view === 'detail' || (isMobileLayout && activeMobilePanel === 'edit')
  const pushCompactNav = useCallback(
    (next: CompactNavState, replace = false) => {
      navigate(
        { pathname: location.pathname, search: location.search },
        { state: { workspace: next }, replace }
      )
    },
    [location.pathname, location.search, navigate]
  )
  // Hides everything but the open photo, until it is left.
  const photoShown = view === 'detail' && (!isMobileLayout || activeMobilePanel === 'photos')
  const [photoOnlyWanted, setPhotoOnly] = useState(false)
  if (photoOnlyWanted && !photoShown) setPhotoOnly(false)
  useBack(photoOnlyWanted && photoShown, () => setPhotoOnly(false))
  const setView = useCallback(
    (next: 'grid' | 'detail') => {
      setDesktopView(next)
      if (!isMobileLayout || compactNav.panel !== 'photos') return
      if (next === 'detail' && !compactNav.photoOpen) {
        pushCompactNav({ panel: 'photos', photoOpen: true })
      } else if (next === 'grid' && compactNav.photoOpen) {
        navigate(-1)
      }
    },
    [compactNav.panel, compactNav.photoOpen, isMobileLayout, navigate, pushCompactNav]
  )
  // The grid is always below the photo, and both are below any other panel.
  const selectMobilePanel = useCallback(
    (panel: MobileWorkspacePanel) => {
      if (panel === 'photos') {
        if (compactNav.panel !== 'photos' || compactNav.photoOpen) navigate(-1)
        return
      }
      if (panel === compactNav.panel) return
      pushCompactNav(
        { panel, photoOpen: compactNav.photoOpen },
        // Switching between panels must not make the back gesture walk through them.
        compactNav.panel !== 'photos'
      )
    },
    [compactNav.panel, compactNav.photoOpen, navigate, pushCompactNav]
  )
  // Keep an explicit choice across layout changes. The current photo alone is not a choice.
  const [selectionMode, setSelectionMode] = useState<'off' | 'empty' | 'selected'>('off')
  // A phone can keep the grid in its navigation while a panel covers it.
  const projectPanelShown = isMobileLayout && activeMobilePanel === 'project'
  const gridShown = view === 'grid' && (!isMobileLayout || activeMobilePanel === 'photos')
  const selectionBarShown = isMobileLayout && gridShown && selectionMode !== 'off'
  useEffect(() => {
    // Back on a phone can leave the desktop on the last detail view, hiding a new selection.
    if (selectionBarShown) setDesktopView('grid')
  }, [selectionBarShown])
  const [lastPlace, readPlaceRef] = useKeptView<GridPlace>(`project-${id}`)
  const gridPlaceRef = useRef<GridPlace>(lastPlace ?? newPlace())
  useEffect(() => {
    readPlaceRef.current = () => gridPlaceRef.current
  }, [readPlaceRef])
  const [current, setCurrent] = useState(0)
  const [detailZoom, setDetailZoom] = useState(1)
  const [cropDraft, setCropDraft] = useState<CropDraft | null>(null)
  const [projectEdits, setProjectEdits] = useState(() => new ProjectEdits())
  const latestQuickFixRef = useRef(projectEdits)
  useEffect(() => {
    latestQuickFixRef.current = projectEdits
  }, [projectEdits])
  // The detail query can still have an answer from a previous visit.
  const listAskedAtRef = useRef(0)
  // When the adjustments and ratings of each photo were last confirmed by the server.
  const quickFixSavedAtRef = useRef(new Map<string, number>())
  const quickFixAdjustingRef = useRef(false)
  const [applyToSelection, setApplyToSelection] = useState(true)
  const [activeInspectorTab, setActiveInspectorTab] = useRemembered<InspectorTab>(
    'workspace-panel-tab',
    ['details', 'quick-fix'],
    'details'
  )
  const { analogTools, changeAnalogTools } = useAnalogTools()
  const [filmAsked, setFilmAsked] = useState(0)
  /** Shows the development of film, if it is offered. */
  const showFilmToolRef = useRef(() => {})
  const steps = useHistory<void>()
  const { push: pushStep, undo: undoStep, redo: redoStep } = steps
  const [notice, setNotice] = useState<EditNotice | null>(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  const history = {
    ...steps,
    // Without a message, nobody knows what a key press has just taken back. It goes with the
    // next mark, like all messages about a step.
    undo: useCallback(
      () =>
        undoStep((step) =>
          setNotice({
            message: t('Undone: {description}', { description: step.description }),
            step,
          })
        ),
      [undoStep]
    ),
    redo: useCallback(
      () =>
        redoStep((step) =>
          setNotice({
            message: t('Done again: {description}', { description: step.description }),
            step,
          })
        ),
      [redoStep]
    ),
  }

  // Changes with every movement of a slider, so it must not be a state of the whole project.
  const [liveQuickFix] = useState(() => createShared<ReturnType<LiveEdits['get']>>(null))

  // While true, the open photo is shown without its edits.
  const [comparing, setComparing] = useState(false)
  /** Before and after side by side. Stays on for the next photos. */
  const [split, setSplit] = useState(false)
  const { aids, toggle: toggleAid } = usePhotoAids()
  const [copiedEdits, setCopiedEdits] = useState<{
    state: QuickFixState
    ratio?: number | null
  } | null>(null)

  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(() => new Set<string>())
  const lastSelectedPhotoIdRef = useRef<string | null>(null)
  const selectionAnchorRef = useRef<string | null>(null)
  const suppressSelectionSyncRef = useRef(false)
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [merging, setMerging] = useState<{ kind: MergeKind; photos: Photo[] } | null>(null)
  const [composing, setComposing] = useState<ChosenPhoto[] | null>(null)
  const [socialExportOpen, setSocialExportOpen] = useState(false)
  const [generalSettingsOpen, setGeneralSettingsOpen] = useState(false)
  const openGeneralSettings = useCallback(() => setGeneralSettingsOpen(true), [])
  const closeGeneralSettings = useCallback(() => setGeneralSettingsOpen(false), [])
  const resolveActionTargetIds = useCallback(
    (primaryId: string | null) => {
      if (primaryId && selectedPhotoIds.has(primaryId)) {
        return new Set(selectedPhotoIds)
      }
      return primaryId ? new Set([primaryId]) : new Set<string>()
    },
    [selectedPhotoIds]
  )
  const handleRename = useCallback(
    async (nextTitle: string) => {
      if (!id) return
      const trimmed = nextTitle.trim() || t('Untitled project')
      if (trimmed === projectName.trim()) return
      await renameMutation.mutateAsync({ title: trimmed })
    },
    [id, projectName, renameMutation]
  )
  const handleStackToggle = useCallback(
    (next: boolean) => {
      const previous = stackPairsEnabled
      setStackPairsEnabled(next)
      stackToggleMutation.mutate(next, {
        onError: () => {
          setStackPairsEnabled(previous)
        },
      })
    },
    [stackPairsEnabled, stackToggleMutation]
  )
  // What was typed belongs to the user: it stays in the fields until the server has it.
  const [unsavedInfo, setUnsavedInfo] = useState<ProjectUpdatePayload | null>(null)
  const handleProjectInfoChange = useCallback(
    async (patch: ProjectUpdatePayload) => {
      if (!id) return
      const all = { ...unsavedInfo, ...patch }
      try {
        await projectInfoMutation.mutateAsync(all)
        setUnsavedInfo(null)
      } catch {
        setUnsavedInfo(all)
      }
    },
    [id, projectInfoMutation, unsavedInfo]
  )
  useEffect(() => {
    if (!unsavedInfo) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsavedInfo])

  const photoById = useMemo(() => indexPhotos(photos), [photos])
  const { photosWait, uploaded, readyCount, phoneCount } = photoById
  const finder = usePhotoFinder(id, readyCount)
  const photoOrder = finder.order
  const photoOrderRef = useRef(photoOrder)
  useLayoutEffect(() => {
    photoOrderRef.current = photoOrder
  }, [photoOrder])
  const shownOrderRef = useRef(photoOrder)
  const [completeListOf, setCompleteListOf] = useState<string | null>(null)
  const photosComplete = completeListOf === id
  const photosCompleteRef = useRef(photosComplete)
  useLayoutEffect(() => {
    photosCompleteRef.current = photosComplete
  }, [photosComplete])
  const [photosMissing, setPhotosMissing] = useState(false)
  const noConnection = useNoConnection()
  // The app has asked for it, and this phone has not kept the project.
  const notKept = !useSyncExternalStore(subscribeConnection, isConnected)

  /** Takes over the adjustments of a list, so that photos do not flicker when opened. */
  const showEdits = useCallback(
    (items: AssetListItem[], requestedAt: number, complete = false) => {
      const current = (item: AssetListItem) =>
        (quickFixSavedAtRef.current.get(item.id) ?? 0) <= requestedAt
      noteServerPhotos(id ?? '', items, current, complete)
      const recipes = new Map<string, unknown>()
      const newer: string[] = []
      for (const item of items) {
        // After a reload, the outbox may be the only one with the user's latest edit.
        const waiting = waitingEdits(id ?? '', item.id)
        if (waiting || current(item))
          recipes.set(item.id, waiting ?? item.metadata_state?.edits?.quick_fix ?? null)
        else newer.push(item.id)
      }
      setProjectEdits((prev) =>
        complete ? prev.withList(recipes, newer) : prev.withChanges(recipes)
      )
    },
    [id]
  )

  const loadAssets = useCallback(
    async (focusNewest: boolean, signal: AbortSignal) => {
      if (!id) return
      let order = photoOrderRef.current
      const showAll = (items: AssetListItem[]) => {
        show(items, true)
        setCompleteListOf(id)
        setPhotosMissing(false)
      }
      let requestedAt = performance.now()
      const show = (items: AssetListItem[], complete = false) => {
        shownOrderRef.current = order
        const prevPhotos = prevPhotosRef.current
        const prevMap = indexPhotos(prevPhotos)
        const mapped = items.map((item) => {
          const shown = prevMap.get(item.id)
          const photo = mapAssetToPhoto(item, shown)
          // A long list may be older than a rating that was saved meanwhile.
          const outdated = shown && (quickFixSavedAtRef.current.get(item.id) ?? 0) > requestedAt
          return withWaitingMarks(id, outdated ? withMarksOf(shown, photo) : photo)
        })
        const newest = focusNewest && mapped.find((p) => !prevMap.positions.has(p.id))

        prevPhotosRef.current = mapped
        setPhotos(mapped)

        // The open photo keeps its place, see useOpenPhotoPlace.
        if (newest) currentPhotoIdRef.current = newest.id

        listAskedAtRef.current = requestedAt
        showEdits(items, requestedAt, complete)
      }
      try {
        if (!prevPhotosRef.current.length) {
          const newest = await listProjectAssets(id, order, { limit: FIRST_PHOTOS, signal })
          if (signal.aborted) return
          if (newest.length < FIRST_PHOTOS) {
            showAll(newest)
            return
          }
          show(newest)
        }
        let items: AssetListItem[]
        do {
          order = photoOrderRef.current
          requestedAt = performance.now()
          items = await listProjectAssets(id, order, { signal })
          if (signal.aborted) return
          // Another order may have been chosen meanwhile.
        } while (order !== photoOrderRef.current)
        showAll(items)
      } catch (err) {
        if (signal.aborted) return
        console.error(err)
        // Later requests only bring news about photos that are already shown.
        if (photosCompleteRef.current) return
        setPhotosMissing(true)
        const { status } = err as { status?: number }
        const answered = status !== undefined && status < 500
        const left =
          answered || prevPhotosRef.current.length ? null : leftProjectList(queryClient, id)
        if (!left) return
        listAskedAtRef.current = requestedAt
        shownOrderRef.current = left.order
        setPhotos(left.photos.map((photo) => withWaitingMarks(id, photo)))
        const waiting = new Map<string, unknown>()
        for (const photo of left.photos) {
          const edits = waitingEdits(id, photo.id)
          if (edits) waiting.set(photo.id, edits)
        }
        setProjectEdits(left.edits.withChanges(waiting))
        // All photos were there when the project was left.
        setCompleteListOf(id)
      }
    },
    [id, showEdits, queryClient]
  )
  useEffect(() => {
    if (!id || !photosComplete) return
    keepProjectList(queryClient, id, {
      photos: prevPhotosRef,
      edits: latestQuickFixRef,
      order: shownOrderRef,
    })
  }, [id, photosComplete, queryClient])
  useEffect(() => {
    if (id) return () => releasePartialList(queryClient, id)
  }, [id, queryClient])
  const { refresh: refreshAssets, stop: stopLoading } = useListRequests(loadAssets)

  const notifyMessage = useCallback((message: string) => setNotice({ message }), [])
  const { data: backup } = useBackup()
  const [phoneRuleOpen, setPhoneRuleOpen] = useState(
    () => (location.state as { phonePhotos?: boolean } | null)?.phonePhotos === true
  )
  const keepOnPhone = useKeptProject(id, photoOrder, photosComplete, notifyMessage)
  // Without a connection, the photos came from this phone. The edits are sent first: a list from
  // before them would bring back what they have changed.
  useEffect(
    () => subscribeConnection(() => isConnected() && void sendNow().then(() => refreshAssets())),
    [refreshAssets]
  )

  // The photos are known, so only their order is requested.
  const { rejectOrder } = finder
  useEffect(() => {
    if (!id || !photosComplete || shownOrderRef.current === photoOrder) return
    const stop = new AbortController()
    fetchPhotoOrder(id, photoOrder, stop.signal)
      .then((ids) => {
        if (stop.signal.aborted) return
        shownOrderRef.current = photoOrder
        setPhotos((current) => orderPhotos(current, ids))
      })
      .catch((err) => {
        if (stop.signal.aborted) return
        console.error(err)
        rejectOrder(shownOrderRef.current)
      })
    return () => stop.abort()
  }, [id, photoOrder, photosComplete, rejectOrder])

  const autoAdjustRef = useRef<(action: QuickFixAction) => void>(() => {})

  const ratedAtRef = useRef(0)
  const [showJPEG, setShowJPEG] = useState(true)
  const [showRAW, setShowRAW] = useState(true)
  const [showVideos, setShowVideos] = useState(true)
  const [showExports, setShowExports] = useState(true)
  const [source, setSource] = useState<SourceFilter>()
  const [minStars, setMinStars] = useState<0 | 1 | 2 | 3 | 4 | 5>(0)
  const [onlyPicked, setOnlyPicked] = useState(false)
  const [hideRejected, setHideRejected] = useState(true)
  const [filterColor, setFilterColor] = useState<'Any' | ColorTag>('Any')

  const photosRef = useRef(photos)
  useLayoutEffect(() => {
    photosRef.current = photos
  }, [photos])
  const writeMarks = useCallback(
    (given: ReadonlyMap<string, InteractionPatch>) => {
      const marks = new Map([...given].map(([assetId, patch]) => [photoIdNow(assetId), patch]))
      const write = (list: Photo[]) => replacePhotos(list, marks, patchPhotoInteractions)
      const before = photosRef.current
      const after = write(before)
      photosRef.current = after
      setPhotos((list) => (list === before ? after : write(list)))
      ratedAtRef.current = performance.now()
      if (!id) return
      for (const { ids, patch } of groupMarks(marks)) {
        const { tag, ...others } = patch
        queueMarks(id, ids, tag ? { ...others, colorLabel: tag } : others)
      }
    },
    [id]
  )
  const applyInteraction = useCallback(
    (targetIds: ReadonlySet<string>, patch: InteractionPatch) => {
      if (!targetIds.size) return
      const list = photosRef.current
      const { positions, pairs } = indexPhotos(list)
      const expanded = new Set<string>()
      targetIds.forEach((assetId) => {
        expanded.add(assetId)
        const partner = pairs.get(assetId)
        if (partner) {
          expanded.add(partner)
        }
      })
      const before = marksBefore(selectedInOrder(list, positions, expanded), expanded, patch)
      if (!before.size) return
      const changed = selectedInOrder(list, positions, targetIds)
      const after = new Map(Array.from(before.keys(), (assetId) => [assetId, patch]))
      const description = describeMarks(patch, changed)
      const step = {
        description,
        undo: () => {
          // The photos may have been hidden, and the user wants to see them again.
          currentPhotoIdRef.current = changed[0]
            ? photoIdNow(changed[0].id)
            : currentPhotoIdRef.current
          setSelectedPhotoIds(new Set([...targetIds].map(photoIdNow)))
          writeMarks(before)
        },
        redo: () => writeMarks(after),
      }
      writeMarks(after)
      pushStep(step)
      // Rejected photos disappear, so the way back has to be in sight.
      if (patch.rejected) setNotice({ message: `${description}.`, step })
      else setNotice((shown) => (shown?.step ? null : shown))
    },
    [pushStep, writeMarks]
  )

  const leftCollapsedKey = 'workspace:left-panel-collapsed'
  const rightCollapsedKey = 'workspace:right-panel-collapsed'
  const [leftWidth, setLeftPanelWidth] = usePanelWidth(
    'workspace:left-width',
    LEFT_DEFAULT_WIDTH,
    LEFT_MIN_WIDTH,
    LEFT_MAX_WIDTH
  )
  const [rightWidth, setRightPanelWidth] = usePanelWidth(
    'workspace:right-width',
    RIGHT_DEFAULT_WIDTH,
    RIGHT_MIN_WIDTH,
    RIGHT_MAX_WIDTH
  )
  const [leftCollapsed, storeLeftCollapsed] = useState(
    () => window.innerWidth < LEFT_PANEL_MIN_VIEWPORT
  )
  const leftCollapsedInitialRef = useRef<boolean | null>(leftCollapsed)
  const [rightCollapsed, storeRightCollapsed] = useState(
    () => window.innerWidth < RIGHT_PANEL_MIN_VIEWPORT
  )
  const rightCollapsedInitialRef = useRef<boolean | null>(rightCollapsed)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const storedCollapsed = window.localStorage.getItem(leftCollapsedKey)
    if (storedCollapsed !== null) {
      storeLeftCollapsed(storedCollapsed === '1')
    }
  }, [leftCollapsedKey])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const storedCollapsed = window.localStorage.getItem(rightCollapsedKey)
    if (storedCollapsed !== null) {
      storeRightCollapsed(storedCollapsed === '1')
    }
  }, [rightCollapsedKey])

  useEffect(() => {
    if (typeof window === 'undefined') return
    // Store only a deliberate choice, not the width-based default.
    if (leftCollapsed === leftCollapsedInitialRef.current) return
    leftCollapsedInitialRef.current = null
    window.localStorage.setItem(leftCollapsedKey, leftCollapsed ? '1' : '0')
  }, [leftCollapsedKey, leftCollapsed])

  useEffect(() => {
    if (typeof window === 'undefined') return
    // Store only a deliberate choice, not the width-based default.
    if (rightCollapsed === rightCollapsedInitialRef.current) return
    rightCollapsedInitialRef.current = null
    window.localStorage.setItem(rightCollapsedKey, rightCollapsed ? '1' : '0')
  }, [rightCollapsedKey, rightCollapsed])

  // The assistant may take half of the screen. Then the photo comes before the panels.
  const [askedPanel, setAskedPanel] = useState<Side | null>(null)
  const roomBesideAgent = useRoomBesideAgent()
  const shownPanels = fitPanels(
    roomBesideAgent === null ? null : roomBesideAgent - 2 * HANDLE_WIDTH,
    { open: !leftCollapsed, width: leftWidth, min: LEFT_MIN_WIDTH },
    { open: !rightCollapsed, width: rightWidth, min: RIGHT_MIN_WIDTH },
    LEFT_COLLAPSED_WIDTH,
    askedPanel
  )
  const leftPanelCollapsed = shownPanels.left === null
  const rightPanelCollapsed = shownPanels.right === null
  const leftPanelWidth = shownPanels.left ?? leftWidth
  const rightPanelWidth = shownPanels.right ?? rightWidth
  const setLeftPanelCollapsed = useCallback((next: boolean) => {
    storeLeftCollapsed(next)
    setAskedPanel(next ? null : 'left')
  }, [])
  const setRightPanelCollapsed = useCallback((next: boolean) => {
    storeRightCollapsed(next)
    setAskedPanel(next ? null : 'right')
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // AltGr can produce the brackets themselves, including as Ctrl + Alt.
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.getModifierState('AltGraph') || isTyping(event.target) || coversPhotos()) return
      if (event.key === '[') {
        event.preventDefault()
        setLeftPanelCollapsed(true)
      } else if (event.key === ']') {
        event.preventDefault()
        setLeftPanelCollapsed(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [setLeftPanelCollapsed])

  useEffect(() => {
    prevPhotosRef.current = photos
  }, [photos])

  const contentRef = useRef<HTMLDivElement | null>(null)
  const [contentNode, setContentNode] = useState<HTMLDivElement | null>(null)
  const [contentW, setContentW] = useState(0)
  const paginatorRef = useRef<HTMLDivElement | null>(null)
  const setContentRef = useCallback((node: HTMLDivElement | null) => {
    contentRef.current = node
    setContentNode(node)
  }, [])
  useEffect(() => {
    if (!contentNode) return
    const ro = new ResizeObserver((entries) => {
      if (!entries.length) return
      setContentW(entries[0].contentRect.width)
    })
    ro.observe(contentNode)
    return () => ro.disconnect()
  }, [contentNode])

  const GAP = 12
  const [chosenGridSize, setGridSize] = useState<number | null>(null)
  const { min: minThumbForSix, size: gridSize } = fitGridSize(
    contentW,
    GAP,
    chosenGridSize,
    roomBesideAgent !== null
  )

  const handleLeftHandlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      event.preventDefault()
      const pointerId = event.pointerId
      const target = event.currentTarget
      const startX = event.clientX
      const startWidth = leftPanelWidth
      if (leftPanelCollapsed) {
        setLeftPanelCollapsed(false)
      }
      const handlePointerMove = (moveEvent: PointerEvent) => {
        const delta = moveEvent.clientX - startX
        setLeftPanelWidth(clampNumber(startWidth + delta, LEFT_MIN_WIDTH, LEFT_MAX_WIDTH))
      }
      const handlePointerUp = () => {
        window.removeEventListener('pointermove', handlePointerMove)
        window.removeEventListener('pointerup', handlePointerUp)
        target.releasePointerCapture?.(pointerId)
      }
      target.setPointerCapture?.(pointerId)
      window.addEventListener('pointermove', handlePointerMove)
      window.addEventListener('pointerup', handlePointerUp)
    },
    [leftPanelCollapsed, leftPanelWidth, setLeftPanelCollapsed]
  )

  const handleRightHandlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      event.preventDefault()
      if (rightPanelCollapsed) return
      const pointerId = event.pointerId
      const target = event.currentTarget
      const startX = event.clientX
      const startWidth = rightPanelWidth
      const handlePointerMove = (moveEvent: PointerEvent) => {
        const delta = moveEvent.clientX - startX
        setRightPanelWidth(clampNumber(startWidth - delta, RIGHT_MIN_WIDTH, RIGHT_MAX_WIDTH))
      }
      const handlePointerUp = () => {
        window.removeEventListener('pointermove', handlePointerMove)
        window.removeEventListener('pointerup', handlePointerUp)
        target.releasePointerCapture?.(pointerId)
      }
      target.setPointerCapture?.(pointerId)
      window.addEventListener('pointermove', handlePointerMove)
      window.addEventListener('pointerup', handlePointerUp)
    },
    [rightPanelCollapsed, rightPanelWidth]
  )

  const handlePanelKeyDown = (side: Side, event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const left = side === 'left'
    const collapsed = left ? leftPanelCollapsed : rightPanelCollapsed
    const setCollapsed = left ? setLeftPanelCollapsed : setRightPanelCollapsed
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setCollapsed(!collapsed)
      return
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    // Like a drag, moving the divider to the left widens the panel on the right.
    const wider = left ? event.key === 'ArrowRight' : event.key === 'ArrowLeft'
    if (collapsed) {
      if (wider) setCollapsed(false)
      return
    }
    const step = wider ? RESIZE_STEP : -RESIZE_STEP
    if (left) {
      setLeftPanelWidth((width) => clampNumber(width + step, LEFT_MIN_WIDTH, LEFT_MAX_WIDTH))
    } else {
      setRightPanelWidth((width) => clampNumber(width + step, RIGHT_MIN_WIDTH, RIGHT_MAX_WIDTH))
    }
  }

  const effectiveLeftWidth = leftPanelCollapsed ? LEFT_COLLAPSED_WIDTH : leftPanelWidth
  const effectiveRightWidth = rightPanelCollapsed ? RIGHT_COLLAPSED_WIDTH : rightPanelWidth

  const { data: suggestions = NO_SUGGESTIONS } = useQuery({
    queryKey: ['ai-suggestions', id],
    queryFn: () => getSuggestions(id as string),
    enabled: Boolean(id) && canDo('ai'),
    staleTime: 60_000,
  })
  // The same history entry restores its comparison when returning from a shared gallery.
  const [entryKey] = useState(location.key)
  const [keptFeedback, readFeedbackRef] = useKeptView<ClientFilter>(
    `project-feedback-${id}-${entryKey}`
  )
  const [clientFilter, setClientFilter] = useState<ClientFilter>(
    keptFeedback ?? entry?.feedback ?? {}
  )
  useEffect(() => {
    readFeedbackRef.current = () => clientFilter
  }, [clientFilter, readFeedbackRef])
  const comparingClients = feedbackActive(clientFilter)
  const needsFeedback = feedbackActive({ ...clientFilter, mine: undefined })
  const canCompare = useServerCan('client-feedback')
  const galleries = useFeedbackGalleries(id, canCompare === true)
  const feedbackPhotoId = entry?.feedback ? entry.photo : undefined
  const [awaitingPhoto, setAwaitingPhoto] = useState(feedbackPhotoId)
  const askedPhotoId = entry?.feedback
    ? awaitingPhoto
    : (location.state as { photo?: string } | null)?.photo
  const feedback = useQuery({
    queryKey: ['project-feedback', id],
    queryFn: ({ signal }) => fetchProjectFeedback(id!, signal),
    enabled: Boolean(id && anyPhotos) && canDo('galleries'),
    retry: false,
    refetchInterval: 60_000,
  })
  const legacy = isGone(galleries.error) || (canCompare === false && !galleries.data)
  const feedbackError =
    (feedback.error && (needsFeedback || !isGone(feedback.error)) ? feedback.error : null) ??
    (!legacy ? galleries.error : null)
  const pendingFeedback = needsFeedback && !feedback.data && anyPhotos
  const retryFeedback = () => {
    void feedback.refetch()
    if (!legacy) void galleries.refetch()
  }
  const hasDiscards = useMemo(
    () => Object.values(suggestions).some((item) => item?.discard),
    [suggestions]
  )
  const displayPhotos: Photo[] = useMemo(() => {
    const marked = hasDiscards
      ? photos.map((photo) =>
          suggestions[photo.id]?.discard ? { ...photo, aiDiscard: true } : photo
        )
      : photos
    const grouped = stackPairsEnabled ? stackPairs(marked, photoById) : marked
    return withFeedback(photoById.hasWaiting ? waitingLast(grouped) : grouped, feedback.data)
  }, [photos, photoById, stackPairsEnabled, suggestions, hasDiscards, feedback.data])

  // Of what the grid shows, where a RAW file and its JPEG can be one photo.
  const {
    years: dateTree,
    dateLabels,
    photoKeyMap,
  } = photoById.dates(displayPhotos, stackPairsEnabled)

  const rawYear = searchParams.get('year')
  const rawMonth = searchParams.get('month')
  const rawDay = searchParams.get('day')

  const normalizedYear = useMemo(() => normalizeYearParam(rawYear), [rawYear])
  const normalizedMonth = useMemo(() => normalizeMonthParam(rawMonth), [rawMonth])
  const normalizedDay = useMemo(() => normalizeDayParam(rawDay), [rawDay])

  // A year, a month of it, or a day of that month.
  const maybeSelectedKey = useMemo(() => {
    if (!normalizedYear) return null
    if (!normalizedMonth) return normalizedDay ? null : normalizedYear
    if (!normalizedDay) return makeMonthKey(normalizedYear, normalizedMonth)
    return makeDayKey(normalizedYear, normalizedMonth, normalizedDay)
  }, [normalizedYear, normalizedMonth, normalizedDay])

  useEffect(() => {
    if (!maybeSelectedKey || !photosComplete) return
    if (dateLabels.has(maybeSelectedKey)) return
    const next = new URLSearchParams(searchParams)
    next.delete('year')
    next.delete('month')
    next.delete('day')
    setSearchParams(next, { replace: true })
  }, [maybeSelectedKey, dateLabels, photosComplete, searchParams, setSearchParams])

  // Until all photos are there, its photos may still come.
  const selectedDateKey =
    maybeSelectedKey && (dateLabels.has(maybeSelectedKey) || !photosComplete)
      ? maybeSelectedKey
      : null

  const handleDateSelect = useCallback(
    (date: DateTreeNode) => {
      const next = new URLSearchParams(searchParams)
      next.delete('year')
      next.delete('month')
      next.delete('day')
      if (selectedDateKey !== date.id) {
        next.set('year', date.year)
        if (date.month) next.set('month', date.month)
        if (date.month && date.day) next.set('day', date.day)
      }
      setSearchParams(next, { replace: true })
    },
    [searchParams, selectedDateKey, setSearchParams]
  )

  const clearDateFilter = useCallback(() => {
    if (!searchParams.get('year') && !searchParams.get('month') && !searchParams.get('day')) return
    const next = new URLSearchParams(searchParams)
    next.delete('year')
    next.delete('month')
    next.delete('day')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const { reset: resetFinder } = finder
  // Of the app for phones, not of the server.
  const [onlyHere, setOnlyHere] = useState(false)
  const photosHere = usePhotosHere(onlyHere)
  useAllowedProject(id)
  const filterButton = useRef<HTMLButtonElement>(null)
  const resetFilters = useCallback(() => {
    resetFinder()
    setMinStars(0)
    setFilterColor('Any')
    setShowJPEG(true)
    setShowRAW(true)
    setShowVideos(true)
    setShowExports(true)
    setOnlyPicked(false)
    setClientFilter({})
    setHideRejected(true)
    setOnlyHere(false)
    clearDateFilter()
  }, [clearDateFilter, resetFinder])

  const stacks = usePhotoStacks(id, {
    photoCount: photos.length,
    onError: (error) =>
      setNotice({
        message: t('The stack could not be changed. {message}', { message: error.message }).trim(),
        failed: true,
      }),
    pushStep,
  })
  const { matches, ranks } = finder
  const compared = useMemo(
    () => filterByClient(displayPhotos, photos, feedback.data, clientFilter, feedbackPhotoId),
    [displayPhotos, photos, feedback.data, clientFilter, feedbackPhotoId]
  )
  const { positions: filePositions, hasWaiting, pairs } = photoById
  // Pairing hides files and pending imports move to the end. During the debounce
  // after clearing a search the reject count must cover the whole project again.
  const indexedMatches =
    finder.activeCount &&
    !hasWaiting &&
    !(stackPairsEnabled && pairs.size) &&
    filePositions.size === compared.length
      ? matches
      : null
  const hits = useMemo(
    () => matchingPositions(filePositions, indexedMatches, ranks),
    [filePositions, indexedMatches, ranks]
  )
  const { filtered, rejected } = useMemo(() => {
    const candidates = hits ? hits.map((i) => compared[i]) : compared
    const result = filterPhotos(candidates, hideRejected, (p) => {
      if (
        matches &&
        !hits &&
        !matches.has(p.id) &&
        !(p.isStacked && p.pairedAssetId && matches.has(p.pairedAssetId))
      )
        return false
      const dateMatch =
        !selectedDateKey ||
        inDate(
          photoKeyMap.get(p.id) ?? (p.pairedAssetId ? photoKeyMap.get(p.pairedAssetId) : undefined),
          selectedDateKey
        )
      const typeOk =
        stackPairsEnabled && p.pairId && p.pairedAssetId
          ? showJPEG || showRAW
          : p.type === 'VIDEO'
            ? showVideos
            : p.type === 'RAW'
              ? showRAW
              : showJPEG
      if (p.exported && !showExports) return false
      if (!showsSource(source, p)) return false
      const ratingOk = minStars === 0 || shownStars(p, suggestions) >= minStars
      const pickOk = !onlyPicked || p.picked
      const colorOk = filterColor === 'Any' || p.tag === filterColor
      const hereOk = !onlyHere || !photosHere || p.onPhone || photosHere.ids.has(p.id)
      return dateMatch && typeOk && ratingOk && pickOk && colorOk && hereOk
    })
    if (!ranks || hits) return result
    const rank = (p: Photo) =>
      Math.min(
        ranks.get(p.id) ?? Infinity,
        (p.isStacked && p.pairedAssetId && ranks.get(p.pairedAssetId)) || Infinity
      )
    // A search may match every photo. Never reorder the shared project list.
    const shown = result.filtered === compared ? compared.slice() : result.filtered
    return { filtered: shown.sort((a, b) => rank(a) - rank(b)), rejected: result.rejected }
  }, [
    compared,
    hits,
    matches,
    ranks,
    selectedDateKey,
    photoKeyMap,
    showJPEG,
    showRAW,
    showVideos,
    showExports,
    source,
    minStars,
    suggestions,
    onlyPicked,
    hideRejected,
    filterColor,
    stackPairsEnabled,
    onlyHere,
    photosHere,
  ])
  const results = useMemo(
    () => arrangeStacks(filtered, stacks.byPhoto, stacks.open),
    [filtered, stacks.byPhoto, stacks.open]
  )

  // Closing the final request must not replace the photo underneath the editor or its reply.
  // Keep the file in the navigation order only. Counts and the grid always use the new results.
  const inspecting = photoInWork || (isMobileLayout && activeMobilePanel === 'details')
  const [inspected, setInspected] = useState<{ id: string; index: number } | null>(null)
  const held = useMemo(() => {
    if (
      !inspecting ||
      !comparingClients ||
      !inspected ||
      results.some((p) => p.id === inspected.id)
    )
      return null
    const file = photoById.get(inspected.id)
    if (!file) return null
    return withFeedback(
      [{ ...file, isStacked: Boolean(stackPairsEnabled && file.pairedAssetId) }],
      feedback.data
    )[0]
  }, [
    inspecting,
    comparingClients,
    inspected,
    results,
    photoById,
    stackPairsEnabled,
    feedback.data,
  ])
  const visible = useMemo(() => {
    if (!held || !inspected) return results
    const list = [...results]
    list.splice(inspected.index, 0, held)
    return list
  }, [held, inspected, results])
  // The handle would end at the last photo that is loaded.
  const sortedByDate =
    photosComplete && !finder.ranks && (photoOrder === 'newest' || photoOrder === 'oldest')
  // It names what the photos do not share: the time, if all are of one day.
  // A chosen year or month still has several days.
  const dayChosen = Boolean(selectedDateKey && normalizedDay)
  // The calendar covers the whole display list. A filter or collapsed stack
  // can narrow the range, so only reuse its scale for that exact list.
  const listScale = visible === displayPhotos ? calendarScale(dateTree) : 'auto'
  const indexVisible = useMemo(() => createVisibleIndex(), [])
  const { positions, smallPictures, missingCount, picked, hasServerPhotos, dateScale } = useMemo(
    () => indexVisible(visible, !sortedByDate ? null : dayChosen ? 'time' : listScale),
    [indexVisible, visible, sortedByDate, dayChosen, listScale]
  )

  const selectedPhotos = useMemo(
    () => selectedInOrder(visible, positions, selectedPhotoIds),
    [visible, positions, selectedPhotoIds]
  )
  const hasPhotoTarget =
    !projectPanelShown && (!isMobileLayout || !gridShown || selectionMode === 'selected')
  const actionCount = hasPhotoTarget ? selectedPhotos.length : 0
  const selection = useMemo(() => describeSelection(selectedPhotos), [selectedPhotos])

  useEffect(() => {
    // Rejected photos may be hidden at once. Another photo must not take their place.
    if (!visible.length) setSelectionMode('off')
    else if (!selectedPhotos.length && selectionMode === 'selected') setSelectionMode('empty')
  }, [visible.length, selectedPhotos.length, selectionMode])

  // Keys can come faster than the screen is drawn. They belong to the photo that was asked
  // for last, so the handlers read these instead of what was drawn.
  const visibleRef = useRef({ list: visible, positions })
  const selectedRef = useRef(selectedPhotoIds)
  const requestedRef = useRef(current)
  useLayoutEffect(() => {
    visibleRef.current = { list: visible, positions }
    selectedRef.current = selectedPhotoIds
    requestedRef.current = current
  }, [visible, positions, selectedPhotoIds, current])

  const gridRef = useRef<GridHandle | null>(null)
  /** Opens or selects the photo at a place of the list. */
  const goTo = useCallback((index: number, focus = true) => {
    const { list } = visibleRef.current
    const next = Math.max(0, Math.min(index, list.length - 1))
    const photo = list[next]
    if (!photo) return
    requestedRef.current = next
    currentPhotoIdRef.current = photo.id
    setCurrent(next)
    // An open photo leaves a selection of several alone, which the edits apply to.
    if (selectedRef.current.size <= 1 || gridRef.current) {
      selectedRef.current = new Set([photo.id])
      setSelectedPhotoIds(selectedRef.current)
      lastSelectedPhotoIdRef.current = photo.id
      selectionAnchorRef.current = photo.id
    }
    if (focus) gridRef.current?.show(next)
  }, [])

  /** The photos a key applies to. */
  const keyTargets = useCallback(() => {
    if (!hasPhotoTarget) return []
    const { list, positions } = visibleRef.current
    // What was just rejected may be hidden and still selected.
    const targets = selectedInOrder(list, positions, selectedRef.current)
    if (gridShown || targets.length) return targets
    const open = list[requestedRef.current]
    return open ? [open] : []
  }, [gridShown, hasPhotoTarget])

  const [nextAfterRating, setNextAfterRating] = useNextAfterRating()
  /** Marks photos, and goes on to the next one if the user wants that. */
  const mark = useCallback(
    (targets: ReadonlySet<string>, patch: InteractionPatch, goOn = nextAfterRating) => {
      const { list, positions } = visibleRef.current
      applyInteraction(targets, patch)
      if (!goOn || targets.size !== 1 || !givesMark(patch)) return
      // Phones rate in the grid only while photos are being selected.
      if (isMobileLayout && view === 'grid') return
      // If the filters hide the photo now, the next one keeps its place in the shorter list.
      const [first] = targets
      const index = positions.get(first)
      if (index !== undefined && index + 1 < list.length) goTo(index + 1)
    },
    [applyInteraction, goTo, isMobileLayout, nextAfterRating, view]
  )
  /** The same key again takes the mark away. All get the same, also if some had it before. */
  const markWithKey = useCallback(
    (patch: InteractionPatch, without?: InteractionPatch, goOn?: boolean) => {
      const targets = keyTargets()
      if (!targets.length) return
      // Two key presses can arrive before the first change has been drawn.
      const marked = photosRef.current === photos ? photoById : indexPhotos(photosRef.current)
      const all = targets.every(({ id }) =>
        (Object.keys(patch) as (keyof InteractionPatch)[]).every(
          (key) => marked.get(id)?.[key] === patch[key]
        )
      )
      const ids = new Set(targets.map((photo) => photo.id))
      // Whoever asks for the next photo gets it, also if this one has the mark already.
      if (!all || goOn) mark(ids, patch, goOn)
      else if (without) mark(ids, without)
    },
    [keyTargets, mark, photos, photoById]
  )

  useEffect(() => {
    if (exportDialogOpen && visible.length === 0) {
      setExportDialogOpen(false)
    }
  }, [exportDialogOpen, visible.length])

  useOpenPhotoPlace(visible, positions, current, setCurrent, currentPhotoIdRef)
  useLayoutEffect(() => {
    const photoId = inspecting && comparingClients ? currentPhotoIdRef.current : null
    if (photoId && visible[current]?.id !== photoId) return
    if (photoId !== (inspected?.id ?? null) || (inspected && inspected.index !== current))
      setInspected(photoId ? { id: photoId, index: current } : null)
  }, [inspecting, comparingClients, inspected, current, visible])
  // A filtered library can link to the JPEG alone while the project stacks the pair.
  const linkedId = askedPhotoId && photoIdNow(askedPhotoId)
  const wantedPhotoId =
    linkedId && !entry?.feedback && stackPairsEnabled && !positions.has(linkedId)
      ? (photoById.get(linkedId)?.stackPrimaryAssetId ?? linkedId)
      : linkedId
  const shownWantedRef = useRef<string | null>(null)
  // It may lie below others.
  const wantedStack = wantedPhotoId && stacks.byPhoto.get(wantedPhotoId)?.cover_id
  const { setStackOpen } = stacks
  useEffect(() => {
    if (wantedStack) setStackOpen(wantedStack, true)
  }, [location.key, setStackOpen, wantedStack])
  useEffect(() => {
    if (!wantedPhotoId || shownWantedRef.current === location.key) return
    const index = positions.get(wantedPhotoId)
    if (index === undefined) {
      if (photoById.get(wantedPhotoId)?.rejected) setHideRejected(false)
      return
    }
    shownWantedRef.current = location.key
    currentPhotoIdRef.current = wantedPhotoId
    setCurrent(index)
    setDesktopView('detail')
    setSelectedPhotoIds(new Set([wantedPhotoId]))
    if (entry?.feedback) {
      setAwaitingPhoto(undefined)
      if (isMobileLayout) pushCompactNav({ panel: 'details', photoOpen: true })
      else setRightPanelCollapsed(false)
    } else if (isMobileLayout && !compactNav.photoOpen) {
      // Back from a library link skips the grid.
      pushCompactNav({ panel: 'photos', photoOpen: true }, true)
    }
  }, [
    compactNav.photoOpen,
    entry,
    isMobileLayout,
    location.key,
    photoById,
    positions,
    pushCompactNav,
    setRightPanelCollapsed,
    wantedPhotoId,
  ])

  const allSelectedVisible =
    selectedPhotos.length > 0 && selectedPhotos.length === selectedPhotoIds.size
  useEffect(() => {
    const keepAnchors = (ids: Set<string>) => {
      const anchor = selectionAnchorRef.current
      const last = lastSelectedPhotoIdRef.current
      if (!anchor || !ids.has(anchor))
        selectionAnchorRef.current = ids.values().next().value ?? null
      if (!last || !ids.has(last))
        lastSelectedPhotoIdRef.current = ids.values().next().value ?? null
    }
    // selectedInOrder already checked membership. Stepping through the same list
    // need not copy the whole selection just to discard the copy.
    if (allSelectedVisible) {
      keepAnchors(selectedRef.current)
      return
    }
    setSelectedPhotoIds((prev) => {
      if (!visible.length) {
        if (!prev.size) return prev
        lastSelectedPhotoIdRef.current = null
        selectionAnchorRef.current = null
        return new Set<string>()
      }
      let changed = false
      const next = new Set<string>()
      prev.forEach((id) => {
        if (positions.has(id)) {
          next.add(id)
        } else {
          changed = true
        }
      })
      if (!next.size) {
        const fallback = visible[Math.min(current, visible.length - 1)]
        if (fallback) {
          next.add(fallback.id)
          lastSelectedPhotoIdRef.current = fallback.id
          selectionAnchorRef.current = fallback.id
          changed = true
        }
      } else {
        keepAnchors(next)
      }
      return changed ? next : prev
    })
  }, [visible, positions, current, allSelectedVisible])

  const selectionSizeRef = useRef(0)
  useEffect(() => {
    const previousSize = selectionSizeRef.current
    selectionSizeRef.current = selectedPhotoIds.size
    if (!visible.length) {
      suppressSelectionSyncRef.current = false
      return
    }
    if (suppressSelectionSyncRef.current) {
      suppressSelectionSyncRef.current = false
      return
    }
    if (selectedPhotoIds.size > 1) {
      return
    }
    const photo = visible[current]
    if (!photo) return
    if (selectedPhotoIds.size === 1 && selectedPhotoIds.has(photo.id)) {
      return
    }
    // The others were rejected and are hidden now. The last one stays selected.
    const [remaining] = selectedPhotoIds
    const left = positions.get(remaining)
    if (previousSize > 1 && left !== undefined) {
      setCurrent(left)
      return
    }
    setSelectedPhotoIds((prev) => {
      if (prev.size === 1 && prev.has(photo.id)) return prev
      return new Set([photo.id])
    })
    lastSelectedPhotoIdRef.current = photo.id
    selectionAnchorRef.current = photo.id
  }, [current, visible, positions, view, selectedPhotoIds])

  /** Follows every number of photos until all of them are known. */
  const serverMissing = useServerGap(`project ${id}`)
  const soFar = serverMissing ? ` ${t('on this phone')}` : photosComplete ? '' : ` ${t('so far')}`
  const hasPhonePhotos = phoneCount > 0
  const filterControls: WorkspaceFilterControls = {
    clientError: feedbackError?.message,
    clients:
      canDo('galleries') && (!legacy || feedback.data?.length || comparingClients || feedbackError)
        ? {
            filter: clientFilter,
            galleries: galleries.data ?? [],
            legacy,
            retry: retryFeedback,
            openGallery: (gallery) => navigate(`/galleries/${gallery}`, { state: { project: id } }),
            change: (next) => {
              const photoId = currentPhotoIdRef.current
              if (inspecting && !comparingClients && photoId)
                setInspected({ id: photoId, index: current })
              if (next.mine) setMinStars(0)
              setClientFilter(next)
            },
          }
        : undefined,
    minStars,
    setMinStars: (stars) => {
      if (stars && clientFilter.mine) setClientFilter({ ...clientFilter, mine: undefined })
      setMinStars(stars)
    },
    filterColor,
    setFilterColor,
    showJPEG,
    setShowJPEG,
    showRAW,
    setShowRAW,
    showVideos,
    setShowVideos,
    showExports,
    setShowExports,
    source,
    setSource,
    hasPhonePhotos,
    onlyPicked,
    setOnlyPicked,
    hideRejected,
    setHideRejected,
    selectedDateLabel: selectedDateKey && (dateLabels.get(selectedDateKey) ?? selectedDateKey),
    dateFilterActive: Boolean(selectedDateKey),
    clearDateFilter,
    finder,
    resultCount: finder.meaning.unanswered || pendingFeedback ? null : results.length,
    resultsSoFar: soFar,
  }
  const currentFilters = [
    ...activeFilters(filterControls),
    ...(onlyHere
      ? [{ label: t('With a picture on this phone'), onRemove: () => setOnlyHere(false) }]
      : []),
  ]
  const filtersActive = currentFilters.length > 0
  const missingLabel = missingCount ? t(', {count} not uploaded', { count: missingCount }) : ''
  // Closed stacks count as one photo, as in the grid.
  const unfilteredCount = useMemo(
    () => (filtersActive ? countWithStacks(displayPhotos, stacks.byPhoto, stacks.open) : 0),
    [filtersActive, displayPhotos, stacks.byPhoto, stacks.open]
  )

  const filterSummary = pendingFeedback
    ? feedbackError
      ? t('Client feedback unavailable')
      : undefined
    : !finder.meaning.unanswered
      ? t('{value} of {value2}', {
          value: results.length,
          value2: countLabel(unfilteredCount),
        }) + soFar
      : finder.meaning.pending
        ? t('Searching…')
        : t('No answer')

  // Back to the photo that was open the last time.
  const lastPhotoRef = useRef(wantedPhotoId || entry?.feedback ? null : (visit?.photoId ?? null))
  useEffect(() => {
    if (!id || !visible.length) return
    const wanted = lastPhotoRef.current && photoIdNow(lastPhotoRef.current)
    if (wanted) {
      const index = positions.get(wanted) ?? -1
      // It may only come with the rest of a long list. Whoever moves on does not wait.
      if (index < 0 && !photosComplete && current === 0) return
      lastPhotoRef.current = null
      if (index > 0 && current === 0) {
        gridPlaceRef.current.opened = index
        goTo(index, false)
        return
      }
    }
    rememberVisit(id, { view: desktopView, photoId: visible[current]?.id ?? null })
  }, [current, desktopView, goTo, id, photosComplete, positions, visible])

  // Not a filter for the user, but still the reason why the numbers differ.
  const hiddenRejects = filtersActive ? 0 : rejected
  const showRejects = () => setHideRejected(false)

  const applyChanges = useCallback(async () => {
    // Without a connection, the header says so and offers to try again.
    if (await sendNow()) setNotice({ message: t('Everything is saved.') })
  }, [])

  /** Selects everything from the photo where the selection began. */
  const extendSelection = useCallback((index: number) => {
    const { list, positions } = visibleRef.current
    const to = Math.max(0, Math.min(index, list.length - 1))
    if (!list[to]) return
    const anchor = selectionAnchorRef.current
    const from = (anchor ? positions.get(anchor) : undefined) ?? requestedRef.current
    selectionAnchorRef.current = list[from].id
    lastSelectedPhotoIdRef.current = list[to].id
    requestedRef.current = to
    selectedRef.current = new Set(
      list.slice(Math.min(from, to), Math.max(from, to) + 1).map((photo) => photo.id)
    )
    setCurrent(to)
    setSelectedPhotoIds(selectedRef.current)
    gridRef.current?.show(to)
  }, [])

  const toolOnPhoto = useRef(false)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const normalizedKey = event.key.length === 1 ? event.key.toLowerCase() : event.key
      if ((event.metaKey || event.ctrlKey) && normalizedKey === 's') {
        event.preventDefault()
        void applyChanges()
        return
      }
      if ((event.metaKey || event.ctrlKey) && normalizedKey === 'z') {
        // The field takes back what was written in it.
        if (isTyping(event.target)) return
        event.preventDefault()
        // A dialog hides what would be taken back.
        if (coversPhotos()) return
        if (event.shiftKey) {
          history.redo()
        } else {
          history.undo()
        }
        return
      }
      if (isTyping(event.target)) return
      // A focused control keeps its own navigation keys.
      if (movesControl(event)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // Goes to the projects, on every page.
      if (event.shiftKey && normalizedKey === 'p') return
      // It has keys of its own, and hides the photos these would change.
      if (coversPhotos() || projectPanelShown) return
      if (event.key === 'Escape') {
        const selected = selectedRef.current
        if (!isMobileLayout && gridRef.current && selected.size > 1) {
          if (event.defaultPrevented || event.repeat) return
          event.preventDefault()
          // A Ctrl-click can leave the focus on a photo that was just deselected.
          const { list } = visibleRef.current
          const at = requestedRef.current
          const keep =
            list[at] && selected.has(list[at].id)
              ? at
              : list.findIndex(({ id }) => selected.has(id))
          if (keep >= 0) goTo(keep)
        } else setPhotoOnly(false)
        return
      }
      if (normalizedKey === 'q') {
        if (view === 'detail') {
          setActiveInspectorTab('quick-fix')
        } else if (gridShown && event.shiftKey && hasPhotoTarget) {
          autoAdjustRef.current('all')
        }
        return
      }
      if (normalizedKey === 'n') {
        showFilmToolRef.current()
        return
      }
      if (normalizedKey === 'g') {
        setView('grid')
        return
      }
      if (normalizedKey === 'd') {
        // Like Enter on a compact tile, open just this photo.
        if (selectionBarShown) goTo(requestedRef.current, false)
        setView('detail')
        return
      }
      if (normalizedKey === 'f') {
        if (photoShown) setPhotoOnly((only) => !only)
        return
      }
      // Ratings can also open the next photo. A handle or slider keeps its own keys.
      if (toolOnPhoto.current) return
      if (normalizedKey === 'p') {
        paginatorRef.current?.focus({ preventScroll: true })
        markWithKey({ picked: true }, { picked: false })
        return
      }
      if (normalizedKey === 'x') {
        markWithKey({ rejected: true }, { rejected: false })
        return
      }
      if (normalizedKey === 'u') {
        markWithKey({ picked: false, rejected: false })
        return
      }
      // With Shift, the key has another sign, except where numbers always need Shift.
      const once = event.shiftKey && !/^\d$/.test(event.key)
      const number = once ? /^Digit([1-5])$/.exec(event.code)?.[1] : event.key
      if (number && /^[0-5]$/.test(number)) {
        const rating = Number(number) as Photo['rating']
        markWithKey({ rating }, once ? undefined : { rating: 0 }, once || undefined)
        return
      }
      const label = LABEL_KEYS[event.key]
      if (label) {
        markWithKey({ tag: label }, { tag: 'None' })
        return
      }
      const grid = gridRef.current
      const at = requestedRef.current
      const last = visibleRef.current.list.length - 1
      const rowOf = (index: number) => Math.floor(index / (grid?.columns ?? 1))
      const places: Record<string, number | undefined> = {
        ArrowRight: at + 1,
        ArrowLeft: at - 1,
        ArrowDown: grid && rowOf(at) < rowOf(last) ? Math.min(at + grid.columns, last) : undefined,
        ArrowUp: grid && at >= grid.columns ? at - grid.columns : undefined,
        Home: 0,
        End: last,
      }
      const place = places[event.key]
      if (place === undefined) return
      if (grid) setSelectionMode('selected')
      // The page would scroll as well.
      if (grid || event.key === 'Home' || event.key === 'End') event.preventDefault()
      if (event.shiftKey && grid) extendSelection(place)
      else goTo(place)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    applyChanges,
    setView,
    markWithKey,
    extendSelection,
    goTo,
    photoShown,
    isMobileLayout,
    projectPanelShown,
    selectionBarShown,
    gridShown,
    hasPhotoTarget,
    view,
  ])

  // Custom events vom Grid
  useEffect(() => {
    if (!id) return
    void refreshAssets()
    // Nobody waits for the list any more after leaving the project.
    return stopLoading
  }, [id, refreshAssets, stopLoading])

  useEffect(() => {
    if (!photosMissing) return
    const timer = window.setInterval(() => refreshAssets(), 10000)
    const stop = onlineManager.subscribe((online) => {
      if (online) void refreshAssets()
    })
    return () => {
      window.clearInterval(timer)
      stop()
    }
  }, [photosMissing, refreshAssets])

  // Import Sheet
  const [importOpen, setImportOpen] = useState(false)

  // Back to projects
  const compactAtRoot = compactNav.panel === 'photos' && !compactNav.photoOpen
  function goBack() {
    if ((isMobileLayout && !compactAtRoot) || entry?.feedback) navigate(-1)
    else navigate('/')
  }

  const baseCurrentPhoto = visible[current] ?? null
  const currentAssetId = baseCurrentPhoto?.id ?? null
  // Those of the photo that is drawn. The next one may be chosen already.
  const handleLiveQuickFixChange = useSteady((state: QuickFixState | null) =>
    liveQuickFix.set(state && { assetId: currentAssetId, state })
  )
  const currentQuickFixState = projectEdits.open(currentAssetId)
  // With mobile data, the open photo starts with the largest picture that is on this phone.
  const wantedPicture = baseCurrentPhoto
    ? developedPreview(baseCurrentPhoto, currentQuickFixState)
    : null
  const pictureSizes = {
    thumb: baseCurrentPhoto?.thumbSrc,
    grid: baseCurrentPhoto?.gridSrc,
    preview: wantedPicture,
    placeholder: baseCurrentPhoto?.placeholder,
  }
  const bestPicture = useBestPicture(pictureSizes)
  // A smaller preview belongs to just the open photo. The list and the
  // neighbours keep their usual sources, even when the connection changes.
  const currentPhoto = useMemo(
    () =>
      baseCurrentPhoto && bestPicture !== wantedPicture
        ? { ...baseCurrentPhoto, previewSrc: bestPicture, reduced: true }
        : baseCurrentPhoto,
    [baseCurrentPhoto, bestPicture, wantedPicture]
  )

  /** The saved edits as the photo shows them. A slider that moves replaces them. */
  const shownQuickFixState = useMemo(
    () =>
      comparing && currentQuickFixState ? withoutLook(currentQuickFixState) : currentQuickFixState,
    [comparing, currentQuickFixState]
  )

  const lastOpenRef = useRef(currentAssetId)
  useEffect(() => {
    const before = lastOpenRef.current
    lastOpenRef.current = currentAssetId
    // The same photo, and somebody may be cropping it.
    if (before && photoIdNow(before) === currentAssetId) return
    setDetailZoom(1)
    quickFixAdjustingRef.current = false
    // A crop that was not confirmed belongs to the photo that was left.
    setCropDraft(null)
    setComparing(false)
  }, [currentAssetId])

  const handlePhotoSelect = useCallback(
    (idx: number, options?: GridSelectOptions) => {
      const photo = visible[idx]
      if (!photo) return
      if (!isMobileLayout && gridShown) setSelectionMode('selected')
      const shouldSuppress = idx !== current
      suppressSelectionSyncRef.current = shouldSuppress
      setCurrent(idx)
      setSelectedPhotoIds((prev) => {
        if (options?.shiftKey) {
          const anchorId =
            selectionAnchorRef.current ??
            lastSelectedPhotoIdRef.current ??
            (prev.size ? (prev.values().next().value ?? null) : null)
          if (anchorId) {
            const anchorIndex = positions.get(anchorId)
            if (anchorIndex !== undefined) {
              const start = Math.min(anchorIndex, idx)
              const end = Math.max(anchorIndex, idx)
              const next = new Set<string>()
              for (let i = start; i <= end; i += 1) {
                next.add(visible[i].id)
              }
              lastSelectedPhotoIdRef.current = photo.id
              if (!selectionAnchorRef.current) {
                selectionAnchorRef.current = anchorId
              }
              return next
            }
          }
        }
        if (options?.metaKey || options?.ctrlKey) {
          const next = new Set(prev)
          if (next.has(photo.id)) {
            next.delete(photo.id)
            if (!next.size) {
              next.add(photo.id)
            }
          } else {
            next.add(photo.id)
          }
          lastSelectedPhotoIdRef.current = photo.id
          selectionAnchorRef.current = photo.id
          return next
        }
        lastSelectedPhotoIdRef.current = photo.id
        selectionAnchorRef.current = photo.id
        if (prev.size === 1 && prev.has(photo.id)) return prev
        return new Set([photo.id])
      })
      if (!shouldSuppress) {
        suppressSelectionSyncRef.current = false
      }
    },
    [visible, positions, current, isMobileLayout, gridShown]
  )
  /** For everything that means all photos. Otherwise it would leave most of them out. */
  const allLoaded = useCallback(() => {
    if (needsFeedback && (pendingFeedback || feedbackError)) {
      setNotice({ message: t('Refresh client feedback before applying this to all matches.') })
      return false
    }
    if (!photosComplete) setNotice({ message: NOT_ALL_LOADED })
    return photosComplete
  }, [photosComplete, needsFeedback, pendingFeedback, feedbackError])
  const selectAll = useCallback(() => {
    if (!visible.length || !allLoaded()) return
    setSelectedPhotoIds(new Set(positions.keys()))
    setSelectionMode('selected')
  }, [allLoaded, positions, visible])
  const toggleSelecting = () => {
    if (selectionBarShown) handlePhotoSelect(current)
    setSelectionMode(selectionBarShown ? 'off' : 'empty')
  }
  useBack(selectionBarShown, toggleSelecting)
  useShortcuts({ escape: selectionBarShown ? toggleSelecting : undefined })
  const handleCompactSelect = (idx: number) => {
    const photo = visible[idx]
    if (!photo) return
    if (selectionMode !== 'selected') {
      handlePhotoSelect(idx)
      setSelectionMode('selected')
    } else if (selectedPhotoIds.size === 1 && selectedPhotoIds.has(photo.id)) {
      setSelectionMode('empty')
    } else {
      handlePhotoSelect(idx, { ctrlKey: true })
    }
  }
  // Back in the grid, the photo that was open is on the screen.
  useEffect(() => {
    if (view === 'detail') gridPlaceRef.current.opened = current
  }, [current, view])
  const tellMerged = useCallback(
    (photos: number) =>
      setNotice({
        message: count(
          photos,
          'A photo was also edited on another device. The later edits are shown, and the others are among its versions.',
          '{n} photos were also edited on another device. The later edits are shown, and the others are among their versions.'
        ),
      }),
    []
  )
  useOutboxEvents(
    useCallback(
      (event: OutboxEvent) => {
        if (!id || event.projectId !== id) return
        if (event.type === 'refused') {
          const which =
            event.assetIds.length === 1 ? t('A photo') : countLabel(event.assetIds.length)
          setNotice({
            message: t('{which} could not be saved. {reason}', { which, reason: event.reason }),
            failed: true,
          })
          void refreshAssets()
          return
        }
        if (event.type === 'merged') {
          tellMerged(event.assetIds.length)
          // The acknowledgement names the conflict, but only the server knows which edits won.
          for (const assetId of event.assetIds) {
            void queryClient.invalidateQueries({ queryKey: ['asset-detail', assetId, id] })
            void queryClient.invalidateQueries({ queryKey: ['edit-versions', id, assetId] })
          }
          return
        }
        if (event.type === 'server-old') {
          setNotice({
            message: t(
              'The server needs an update to save this edit. Until then, it stays on this device.'
            ),
            failed: true,
          })
          return
        }
        const askedAt = performance.now()
        if (event.items.length) showEdits(event.items, askedAt)
        event.assetIds?.forEach((assetId) => quickFixSavedAtRef.current.set(assetId, askedAt))
        for (const item of event.items) {
          quickFixSavedAtRef.current.set(item.id, askedAt)
          const key = ['asset-detail', item.id, id]
          const { edits = null, ...marks } = { ...item.metadata_state, ...marksOf(item) }
          const old = queryClient.getQueryData<AssetDetail>(key)
          if (old?.metadata_state) {
            queryClient.setQueryData<AssetDetail>(key, {
              ...old,
              askedAt,
              metadata_state: { ...old.metadata_state, ...marks, edits },
            })
          } else if (old) {
            void queryClient.invalidateQueries({ queryKey: key })
          }
        }
        setPhotos((prev) => mergePhotosFromItems(id, prev, event.items))
        prevPhotosRef.current = mergePhotosFromItems(id, prevPhotosRef.current, event.items)
      },
      [id, queryClient, refreshAssets, showEdits, tellMerged]
    )
  )
  // The server gives a photo of the phone the ID that counts. Whatever is open stays open.
  const followPhotoId = useCallback(
    ({ from, to }: { from: string; to: string }) => {
      const follow = (list: Photo[]) => followList(list, from, to)
      prevPhotosRef.current = follow(prevPhotosRef.current)
      photosRef.current = follow(photosRef.current)
      setPhotos(follow)
      const followRef = (ref: { current: string | null }) => {
        if (ref.current === from) ref.current = to
      }
      followRef(currentPhotoIdRef)
      followRef(lastSelectedPhotoIdRef)
      followRef(selectionAnchorRef)
      setSelectedPhotoIds((ids) => followSet(ids, from, to))
      const savedAt = quickFixSavedAtRef.current.get(from)
      if (savedAt !== undefined) quickFixSavedAtRef.current.set(to, savedAt)
      const waiting = waitingEdits(id ?? '', to)
      const move = (edits: ProjectEdits) => edits.follow(from, to, waiting)
      latestQuickFixRef.current = move(latestQuickFixRef.current)
      setProjectEdits(move)
      const live = liveQuickFix.get()
      if (live?.assetId === from) liveQuickFix.set({ ...live, assetId: to })
      setCropDraft((draft) => (draft?.assetId === from ? { ...draft, assetId: to } : draft))
      const detail = queryClient.getQueryData<AssetDetail>(['asset-detail', from, id])
      if (detail) {
        // Shown until the server has answered.
        queryClient.setQueryData<AssetDetail>(
          ['asset-detail', to, id],
          (known) => known ?? { ...detail, id: to },
          { updatedAt: 0 }
        )
      }
    },
    [id, liveQuickFix, queryClient]
  )
  useEffect(() => onPhotoId(followPhotoId), [followPhotoId])
  // The changes of the phone have arrived, and the server knows more about the photos.
  useEffect(
    () =>
      onSync((event) => {
        if (event.projectId !== id) return
        if (event.type === 'merged') tellMerged(event.assetIds.length)
        for (const assetId of event.assetIds) {
          quickFixSavedAtRef.current.set(assetId, performance.now())
          void queryClient.invalidateQueries({ queryKey: ['asset-detail', assetId, id] })
        }
        void refreshAssets()
      }),
    [id, queryClient, refreshAssets, tellMerged]
  )
  // Leaving the project saves what is still waiting.
  useEffect(() => () => void sendNow(), [])
  const {
    data: currentAssetDetail,
    isFetching: assetDetailFetching,
    error: assetDetailError,
  } = useQuery<AssetDetail>({
    queryKey: ['asset-detail', currentAssetId, projectId],
    queryFn: async ({ signal }) => {
      await waitFor(currentAssetId as string, signal)
      // An edit that was saved while waiting is in the answer already.
      const askedAt = performance.now()
      return { ...(await getAsset(currentAssetId as string, { projectId, signal })), askedAt }
    },
    enabled: Boolean(currentAssetId && projectId),
    staleTime: 1000 * 60 * 5,
    // Size, dimensions and camera are only known afterwards.
    refetchInterval: ({ state }) => (isInWork(state.data?.status) ? 4000 : false),
  })
  // Asked at once, but only the panel is drawn again with the answer.
  useQuery({ ...projectsOfPhoto(currentAssetId), notifyOnChangeProps: [] })
  const photoFacts = useMemo(
    () =>
      currentPhoto
        ? buildPhotoFacts(
            currentAssetDetail,
            {
              name: currentPhoto.name,
              type: currentPhoto.displayType ?? currentPhoto.type,
              capturedAt: currentPhoto.capturedAt,
              importedAt: currentPhoto.uploadedAt ?? currentPhoto.date,
            },
            assetDetailFetching
          )
        : [],
    [currentAssetDetail, currentPhoto, assetDetailFetching]
  )
  const metadataRows = useMemo(
    () => buildMetadataRows(currentAssetDetail?.metadata),
    [currentAssetDetail?.metadata]
  )
  const photoWarnings = currentPhoto ? (
    <PhotoWarnings
      assetId={currentPhoto.id}
      status={currentAssetDetail?.status ?? currentPhoto.status}
      codes={
        currentAssetDetail?.metadata_warnings
          ? warningsOf(currentPhoto.id, currentAssetDetail.metadata_warnings)
          : (currentPhoto.metadataWarnings ?? [])
      }
    />
  ) : null
  const metadataSummary = useMemo(() => {
    if (!currentPhoto) return null
    const edits = currentAssetDetail?.metadata_state?.edits
    const hasEdits = Boolean(edits && typeof edits === 'object' && Object.keys(edits).length)
    return {
      rating: currentPhoto.rating,
      colorLabel: currentPhoto.tag,
      pickRejectLabel: currentPhoto.picked
        ? t('Picked')
        : currentPhoto.rejected
          ? t('Rejected')
          : null,
      picked: currentPhoto.picked,
      rejected: currentPhoto.rejected,
      hasEdits,
    }
  }, [currentPhoto, currentAssetDetail?.metadata_state?.edits])
  const currentAssetDimensions = useMemo(() => {
    if (currentAssetDetail?.width && currentAssetDetail?.height) {
      return { width: currentAssetDetail.width, height: currentAssetDetail.height }
    }
    // The list knows the real shape before the details of the photo are loaded.
    if (currentPhoto?.aspectRatio) return { width: currentPhoto.aspectRatio, height: 1 }
    if (currentPhoto) {
      const ratioSpec = RATIO_DIMENSIONS[currentPhoto.placeholderRatio]
      if (ratioSpec) {
        return { width: ratioSpec.width, height: ratioSpec.height }
      }
    }
    return null
  }, [
    currentAssetDetail?.width,
    currentAssetDetail?.height,
    currentPhoto?.aspectRatio,
    currentPhoto?.placeholderRatio,
  ])
  const currentDetailAspectRatio = useMemo(() => {
    const width = currentAssetDimensions?.width
    const height = currentAssetDimensions?.height
    if (Number.isFinite(width) && Number.isFinite(height) && width && height) {
      const ratio = width / height
      if (ratio > 0) return ratio
    }
    return 1
  }, [currentAssetDimensions?.width, currentAssetDimensions?.height])
  /** The same, if it is known. */
  const photoRatio =
    currentAssetDimensions?.width && currentAssetDimensions.height
      ? currentDetailAspectRatio
      : undefined
  useEffect(() => {
    // Saving the local adjustments updates the details, which leads back here.
    if (!currentAssetId || waitingEdits(id ?? '', currentAssetId)) return
    // Until the details arrive, the adjustments from the list of photos count.
    if (currentAssetDetail?.id !== currentAssetId || currentAssetDetail.kept) return
    // The next edit starts from what is shown here. So older edits would not only be seen, but
    // also saved over the newer ones.
    if ((quickFixSavedAtRef.current.get(currentAssetId) ?? 0) > (currentAssetDetail.askedAt ?? 0)) {
      void queryClient.invalidateQueries({ queryKey: ['asset-detail', currentAssetId, id] })
      return
    }
    if ((currentAssetDetail.askedAt ?? 0) < listAskedAtRef.current) return
    const serverPayload = currentAssetDetail.metadata_state?.edits?.quick_fix ?? null
    setProjectEdits((prev) => prev.withDetail(currentAssetId, serverPayload))
  }, [
    id,
    currentAssetDetail?.id,
    currentAssetDetail?.askedAt,
    currentAssetDetail?.kept,
    currentAssetDetail?.metadata_state?.edits?.quick_fix,
    currentAssetId,
    queryClient,
  ])
  const saveEdits = useCallback(
    async (ids: string[]) => {
      await sendNow()
      return !ids.some((assetId) => projectId && waitingEdits(projectId, assetId))
    },
    [projectId]
  )
  /** As `saveEdits`, but a slow connection does not hold up the message about the result. */
  const saveInTime = useCallback(
    (ids: string[]) =>
      Promise.race([
        saveEdits(ids),
        new Promise<boolean>((done) => setTimeout(() => done(false), SAVE_PATIENCE_MS)),
      ]),
    [saveEdits]
  )
  const showTurned = useCallback(
    (items: AssetListItem[]) => {
      const askedAt = performance.now()
      setPhotos((prev) => mergePhotosFromItems(id ?? '', prev, items))
      showEdits(items, askedAt)
      for (const item of items) quickFixSavedAtRef.current.set(item.id, askedAt)
    },
    [id, showEdits]
  )
  const turnBatch = useCallback(
    async (ids: string[], quarters: 1 | 2 | 3) => {
      const items = await turnPhotos(id!, ids, quarters)
      for (const item of items) {
        // The details would show the old picture until they are loaded again.
        queryClient.setQueryData<AssetDetail>(
          ['asset-detail', item.id, id],
          (old) =>
            old && {
              ...old,
              askedAt: performance.now(),
              width: item.width,
              height: item.height,
              thumb_url: item.thumb_url,
              preview_url: item.preview_url,
              metadata_state: old.metadata_state && {
                ...old.metadata_state,
                edits: item.metadata_state?.edits ?? null,
              },
            }
        )
      }
      showTurned(items)
      return items.map((item) => item.id)
    },
    [id, queryClient, showTurned]
  )
  useAgentChanges(() => void refreshAssets())
  const refreshAfterTurn = useCallback(() => {
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) =>
        /^(asset-detail|edit-versions|imagehub-|projects$)/.test(String(queryKey[0])),
    })
  }, [queryClient])
  const { turn, turnUpright, turningRef, inOrder } = useTurnPhotos({
    turnBatch,
    onFinished: refreshAfterTurn,
    saveEdits,
    notify: setNotice,
    pushStep,
  })
  const refreshedAtRef = useRef(0)
  const importing = useImporting()
  const importingHere = useImportingInto(id)
  const analyzing = Boolean(useAi().data?.waiting)
  const askForChanges = useCallback(
    (since: string | undefined, signal: AbortSignal) =>
      fetchProjectChanges(id as string, photoOrderRef.current, since, signal),
    [id]
  )
  useChanges<ProjectChanges>(
    id && !projectGone ? askForChanges : null,
    async ({ complete, items, total }, { askedAt, finished }) => {
      // Before, only the time of the first question counts.
      if (!photosCompleteRef.current) return complete && !items.length
      // The answer may be older than a rating given here, or than another order.
      if (hasWaitingMarks(id as string) || ratedAtRef.current > askedAt) return false
      if (turningRef.current.size || shownOrderRef.current !== photoOrderRef.current) return false
      const merged = mergeChanges(
        prevPhotosRef.current,
        items,
        shownOrderRef.current,
        mapAssetToPhoto
      )
      // Photos were removed or merged, or came from another device.
      const differs = !complete || merged.length !== total
      const due = finished || performance.now() - refreshedAtRef.current > FULL_REFRESH_MS
      if (differs && due) {
        refreshedAtRef.current = performance.now()
        await refreshAssets()
        return true
      }
      if (items.length) {
        prevPhotosRef.current = merged
        setPhotos((prev) => mergeChanges(prev, items, shownOrderRef.current, mapAssetToPhoto))
        showEdits(items, askedAt)
      }
      // Asked again until the whole list is due. Otherwise a photo that was merged into another
      // one would stay here, and could not be opened.
      return !differs
    },
    importing || analyzing
  )
  const handleQuickFixAdjustingChange = useCallback((isAdjusting: boolean) => {
    quickFixAdjustingRef.current = isAdjusting
  }, [])
  const setQuickFixStates = useCallback(
    ({ recipes, first }: EditBatch) => {
      const edits = byIdNow(recipes)
      const changes = new Map(Object.entries(edits))
      if (first) {
        const id = photoIdNow(first.id)
        if (edits[id] === recipes[first.id])
          latestQuickFixRef.current.remember(id, edits[id], first.state)
      }
      setProjectEdits((prev) => prev.withChanges(changes))
      if (projectId) queueEdits(projectId, edits)
    },
    [projectId]
  )
  /** For undo and redo, which must not overtake a turn. */
  const restoreQuickFixStates = useCallback(
    (states: EditBatch) => inOrder(() => setQuickFixStates(states)),
    [inOrder, setQuickFixStates]
  )
  // Browsing in detail view can leave the open photo outside the selection.
  const editedPhotos = useMemo(() => {
    if (!baseCurrentPhoto) return []
    if (!applyToSelection || selectedPhotos.length < 2) return [baseCurrentPhoto]
    return selectedPhotoIds.has(baseCurrentPhoto.id)
      ? selectedPhotos
      : [...selectedPhotos, baseCurrentPhoto]
  }, [applyToSelection, baseCurrentPhoto, selectedPhotoIds, selectedPhotos])
  // Moving within a selection does not change the set of edit targets.
  const editedIds = useMemo(
    () =>
      editedPhotos === selectedPhotos
        ? selectedPhotoIds
        : new Set(editedPhotos.map((photo) => photo.id)),
    [editedPhotos, selectedPhotoIds, selectedPhotos]
  )
  /** The edits of photo `id` after the open one has changed from `before` to `after`. */
  const withChangeOfOpen = useCallback(
    (id: string, before: QuickFixState, after: QuickFixState) => {
      const own = projectEdits.get(id)
      const next = copyChangedGroups(before, after, own)
      const ratioOf = (of: string) => photoById.get(of)?.aspectRatio
      const geometry = !geometryEqual(before.geometry, after.geometry)
      const crop = !cropEqual(before.crop, after.crop)
      if (!geometry && !crop) return next
      return {
        ...next,
        // Another perspective changes the crop as well, but each photo keeps its own.
        ...framingForPhoto(
          own,
          after,
          { geometry, crop: crop && !geometry },
          currentAssetId ? ratioOf(currentAssetId) : undefined,
          ratioOf(id)
        ),
      }
    },
    [currentAssetId, photoById, projectEdits]
  )
  const savedEditsOf = projectEdits.get
  /** The edits of a photo while a slider moves on the open one. */
  const editsTogetherWith = useCallback(
    (id: string, live: QuickFixState) => {
      if (!currentAssetId || id === currentAssetId || !editedIds.has(id))
        return projectEdits.get(id)
      const before = projectEdits.get(currentAssetId)
      return withChangeOfOpen(id, before, live)
    },
    [currentAssetId, editedIds, projectEdits, withChangeOfOpen]
  )
  const applyQuickFixChange = useCallback(
    (
      updater: (prev: QuickFixState) => QuickFixState,
      description?: string | ((before: QuickFixState) => string),
      scope: 'changed' | 'each' = 'changed'
    ) => {
      if (!currentAssetId || turningRef.current.has(currentAssetId)) return
      const before = projectEdits.get(currentAssetId)
      const after = updater(before)

      const undoStates = new EditBatch().add(currentAssetId, before)
      const redoStates = new EditBatch().add(currentAssetId, after)
      let changed = !areQuickFixStatesEqual(before, after)
      for (const id of editedIds) {
        if (id === currentAssetId || turningRef.current.has(id)) continue
        const own = projectEdits.get(id)
        // A reset must keep each photo's own film development or masks.
        const next = scope === 'each' ? updater(own) : withChangeOfOpen(id, before, after)
        const result = possibleEdits(photoById.get(id), own, next)
        changed ||= !areQuickFixStatesEqual(own, result)
        undoStates.add(id, own)
        redoStates.add(id, result)
      }
      if (!changed) return

      const step = {
        description:
          typeof description === 'function'
            ? description(before)
            : (description ?? describeChange(before, after)),
        undo: () => restoreQuickFixStates(undoStates),
        redo: () => restoreQuickFixStates(redoStates),
      }
      pushStep(step)
      setQuickFixStates(redoStates)
      return step
    },
    [
      currentAssetId,
      editedIds,
      photoById,
      pushStep,
      projectEdits,
      restoreQuickFixStates,
      setQuickFixStates,
      turningRef,
      withChangeOfOpen,
    ]
  )
  const handleQuickFixGroupReset = useCallback(
    (group: QuickFixGroupKey) =>
      applyQuickFixChange(
        (prev) => withoutGroup(prev, group, photoRatio),
        (before) => describeReset(group, before)
      ),
    [applyQuickFixChange, photoRatio]
  )
  /** How many photos the tools change. */
  const editedCount = editedPhotos.length
  const editedPhotosHaveEdits = useMemo(() => {
    for (const photoId of editedIds) if (projectEdits.hasEdits(photoId)) return true
    return false
  }, [editedIds, projectEdits])
  const handleQuickFixGlobalReset = useCallback(() => {
    const step = applyQuickFixChange(
      // Otherwise a negative would be all that is left.
      (prev) => ({ ...createDefaultQuickFixState(), film: prev.film }),
      t('Reset all edits'),
      'each'
    )
    if (step)
      setNotice({
        message: count(editedCount, 'Edits of {n} photo removed.', 'Edits of {n} photos removed.'),
        step,
      })
  }, [applyQuickFixChange, editedCount])
  /** Changes the edits of photos as one step of the history. */
  const transferEdits = useCallback(
    (
      ids: Iterable<string>,
      description: string,
      change: (own: QuickFixState, id: string) => QuickFixState
    ) => {
      const undoStates = new EditBatch()
      const redoStates = new EditBatch()
      let without = false
      for (const given of ids) {
        const id = photoIdNow(given)
        if (turningRef.current.has(id)) continue
        const own = projectEdits.get(id)
        const wanted = change(own, id)
        const next = possibleEdits(photoById.get(id), own, wanted)
        if (!areQuickFixStatesEqual(next, wanted)) without = true
        if (areQuickFixStatesEqual(own, next)) continue
        undoStates.add(id, own)
        redoStates.add(id, next)
      }
      const changed = Object.keys(redoStates.recipes).length
      let step: HistoryItem<void> | undefined
      if (changed) {
        step = {
          description,
          undo: () => restoreQuickFixStates(undoStates),
          redo: () => restoreQuickFixStates(redoStates),
        }
        pushStep(step)
        setQuickFixStates(redoStates)
      }
      if (without)
        setNotice({
          message: t('Masks and retouching were left out for photos that only this phone has.'),
          step,
        })
      return { changed, without, step }
    },
    [photoById, pushStep, projectEdits, restoreQuickFixStates, setQuickFixStates, turningRef]
  )
  /** Each photo keeps its own crop and geometry. */
  const mirrorOpenPhoto = useCallback(
    (axis: MirrorAxis) => {
      transferEdits(editedIds, axis === 'horizontal' ? t('Mirror') : t('Flip'), (own) =>
        mirrorEdits(own, axis)
      )
    },
    [editedIds, transferEdits]
  )
  /** Gives photos the edits of another one. Crop and geometry stay their own. */
  const transferLook = useCallback(
    (look: QuickFixState, ids: Iterable<string>, description: string) =>
      transferEdits(ids, description, (own) => withFraming(look, own)),
    [transferEdits]
  )
  const suggest = useCallback(
    async (ids: string[]) => {
      // The server looks at the developed photo, so it has to know how.
      await saveEdits(ids)
      return suggestAdjustments(projectId as string, ids)
    },
    [projectId, saveEdits]
  )
  const autoAdjust = useAutoAdjust({
    suggest,
    statesRef: latestQuickFixRef,
    apply: setQuickFixStates,
    save: saveInTime,
    inOrder,
    notify: setNotice,
    pushStep,
  })
  const possibleForSelection = (ability: ServerAbility) =>
    canDo(ability, { on_phone: selection.hasLocal })
  const autoAdjustSelection = possibleForSelection('auto')
    ? (action: QuickFixAction) => autoAdjust(Array.from(selectedPhotoIds), action)
    : undefined
  const autoAdjustOpenPhoto = useCallback(
    (action: QuickFixAction) => {
      autoAdjust(
        editedPhotos.filter(({ onPhone }) => !onPhone).map((photo) => photo.id),
        action,
        true
      )
    },
    [autoAdjust, editedPhotos]
  )
  const analyze = useCallback(
    (ids: string[], kind: FilmKind | null) => analyzeFilm(projectId as string, ids, kind),
    [projectId]
  )
  const { develop, progress: developing } = useFilmDeveloper({
    analyze,
    statesRef: latestQuickFixRef,
    apply: setQuickFixStates,
    inOrder,
    notify: setNotice,
    pushStep,
  })
  const developOpenPhoto = (kind: FilmKind | null, part?: FilmPart) => {
    const chosen = editedPhotos.filter(({ type, onPhone }) => type !== 'VIDEO' && !onPhone)
    develop(
      chosen.map((photo) => photo.id),
      kind,
      part
    )
  }
  const currentFilm = currentQuickFixState?.film
  // A development can be changed and removed, even if the tools for film are hidden.
  const filmOffered = analogTools || Boolean(currentFilm)
  const undevelopedIds = useCallback(
    (list: Photo[]) => {
      const ids: string[] = []
      for (const photo of list) {
        if (photo.type !== 'VIDEO' && !photo.onPhone && !projectEdits.filmKind(photo.id))
          ids.push(photo.id)
      }
      return ids
    },
    [projectEdits]
  )
  // A closed tool needs no list. The count and the button use the same snapshot.
  const undeveloped = useMemo(() => {
    let ids: string[] | undefined
    return () => (ids ??= undevelopedIds(results))
  }, [undevelopedIds, results])
  const developAll = () => {
    if (allLoaded()) develop(undeveloped())
  }
  const developSelection = () => {
    const chosen = undevelopedIds(selectedPhotos)
    if (chosen.length) develop(chosen)
    else setNotice({ message: t('The selected photos are developed already.') })
  }
  const filmEdits = projectEdits.get
  /** Takes over adjustments and crop of the same photo in another project. */
  const applyAdjustmentsOf = async (source: { id: string; name: string }) => {
    if (!currentAssetId) return
    const assetId = currentAssetId
    try {
      const detail = await getAsset(assetId, { projectId: source.id })
      const theirs =
        quickFixStateFromApi(detail.metadata_state?.edits?.quick_fix ?? null) ??
        createDefaultQuickFixState()
      // The photo may have been changed while the other adjustments were loading.
      const before = latestQuickFixRef.current.get(photoIdNow(assetId))
      const next = possibleEdits(photoById.get(photoIdNow(assetId)), before, theirs)
      if (areQuickFixStatesEqual(before, next)) {
        setNotice({
          message: t('The adjustments in “{name}” are the same.', { name: source.name }),
        })
        return
      }
      const step = {
        description: t('Use adjustments'),
        undo: () => restoreQuickFixStates(new EditBatch().add(assetId, before)),
        redo: () => restoreQuickFixStates(new EditBatch().add(assetId, next)),
      }
      pushStep(step)
      step.redo()
      setNotice({ message: t('Adjustments of “{name}” applied.', { name: source.name }), step })
    } catch {
      setNotice({
        message: t('The adjustments of “{name}” could not be loaded.', { name: source.name }),
        failed: true,
      })
    }
  }
  const handleApplyLook = useCallback(
    (look: Look | null) => {
      const isRaw = (id: string) => photoById.get(id)?.type === 'RAW'
      const hasRaw = editedPhotos.some((photo) => photo.type === 'RAW')
      if (look && onlySetsProfile(look) && !hasRaw) {
        setNotice({
          message: t('“{name}” only has a camera profile, which changes nothing but RAW photos.', {
            name: look.name,
          }),
        })
        return
      }
      const { changed, step } = transferEdits(
        editedIds,
        look ? t('Look “{name}”', { name: look.name }) : t('Remove look'),
        (own, id) => applyLook(own, look, isRaw(id))
      )
      if (changed && look && setsProfile(look) && hasRaw)
        setNotice({
          message: t('“{name}” also set the camera profile in “Develop”.', { name: look.name }),
          step,
        })
    },
    [editedIds, editedPhotos, photoById, transferEdits]
  )
  /** Brings back all edits of the open photo, with its crop. */
  const applyVersion = useCallback(
    (next: QuickFixState) => {
      if (!currentAssetId || turningRef.current.has(currentAssetId)) return
      const own = projectEdits.get(currentAssetId)
      if (areQuickFixStatesEqual(own, next)) return
      pushStep({
        description: t('Apply version'),
        undo: () => restoreQuickFixStates(new EditBatch().add(currentAssetId, own)),
        redo: () => restoreQuickFixStates(new EditBatch().add(currentAssetId, next)),
      })
      setQuickFixStates(new EditBatch().add(currentAssetId, next))
    },
    [currentAssetId, pushStep, projectEdits, restoreQuickFixStates, setQuickFixStates, turningRef]
  )
  const versions = useMemo(
    () =>
      projectId && currentAssetId
        ? { projectId, photoId: currentAssetId, onApply: applyVersion }
        : undefined,
    [applyVersion, currentAssetId, projectId]
  )
  /** A stacked photo stands for its RAW and its JPEG file. */
  const fileIdsOf = useCallback(
    (list: Photo[]) =>
      Array.from(
        new Set(
          list.flatMap((photo) =>
            stackPairsEnabled && photo.pairedAssetId ? [photo.id, photo.pairedAssetId] : [photo.id]
          )
        )
      ),
    [stackPairsEnabled]
  )
  const turnSelection = (quarters: 1 | 3) =>
    turn(fileIdsOf(selectedPhotos), quarters, selectedPhotos.length)
  const uprightSelection = () => turnUpright(selectedPhotos.map((photo) => fileIdsOf([photo])))
  const turnOpenPhoto = useCallback(
    (quarters: 1 | 3) => {
      const list = editedPhotos.filter(({ onPhone }) => !onPhone)
      turn(fileIdsOf(list), quarters, list.length)
    },
    [editedPhotos, fileIdsOf, turn]
  )
  /**
   * Takes photos out of the project, or out of all of them, which one step takes back.
   * Answers what to tell the user, and whether it worked.
   */
  const removePhotos = (
    from: string,
    ids: string[],
    target: 'project' | 'trash',
    message: string
  ) => {
    const fail = async (error: unknown) => {
      const reason = error instanceof Error ? error.message : ''
      setNotice({
        message: t('The photos could not be changed. {reason}', { reason }).trim(),
        failed: true,
      })
      await refreshAssets()
    }
    const refreshOthers = () => {
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) => /^(imagehub-|projects$|trash$)/.test(String(queryKey[0])),
      })
    }
    const apply = async (removing: boolean): Promise<boolean> => {
      if (removing) {
        const gone = new Set(ids)
        setPhotos((prev) => prev.filter((photo) => !gone.has(photo.id)))
        setSelectionMode((mode) => (mode === 'selected' ? 'empty' : mode))
      }
      try {
        // Edits that are not saved yet belong to the photos in case they come back.
        if (removing) await sendNow()
        const action =
          target === 'trash'
            ? removing
              ? moveToTrash(ids)
              : restoreFromTrash(ids)
            : removing
              ? removeFromProject(from, ids)
              : restoreToProject(from, ids)
        const { changed } = await action
        await refreshAssets()
        refreshOthers()
        if (changed === ids.length) return true
        steps.discard(step)
        setNotice({
          message:
            target === 'trash'
              ? t('The list changed. Check the library and trash.')
              : t('The list changed. Check the project and library.'),
          failed: true,
        })
      } catch (error) {
        steps.discard(step)
        await fail(error)
      }
      return false
    }
    // A quick Undo waits for the exact selection to be confirmed. If any
    // request was partial, no later step may act on the original list.
    const queue = (removing: boolean) => {
      pending = pending.then((complete) => complete && apply(removing))
    }
    const step = {
      description: t('Remove photos'),
      undo: () => queue(false),
      redo: () => queue(true),
    }
    pushStep(step)
    let pending = apply(true)
    return { notice: { message, step }, removed: pending }
  }
  /** Takes the selected photos out of the project, or out of all of them. */
  const handleRemovePhotos = (target: 'project' | 'trash') => {
    if (!id) return
    const ids = fileIdsOf(selectedPhotos)
    if (!ids.length) return
    const message =
      target === 'trash'
        ? t('{value} moved to the trash.', { value: countLabel(ids.length) })
        : t('{value} removed from “{projectName}”. Still in the library.', {
            value: countLabel(ids.length),
            projectName,
          })
    setNotice(removePhotos(id, ids, target, message).notice)
  }
  // The photos that go to another project: as the grid counts them, and their files.
  const [toProject, setToProject] = useState<{
    count: number
    ids: string[]
    create: boolean
  } | null>(null)
  // Said once the dialog is gone, which would lie under it.
  const movedNotice = useRef<ReturnType<typeof removePhotos>['notice'] | null>(null)
  const askForProject = (create: boolean) => {
    const ids = fileIdsOf(selectedPhotos)
    if (!ids.length) return
    setNotice(null)
    movedNotice.current = null
    setToProject({ count: selectedPhotos.length, ids, create })
  }
  const sendToProject = async (target: ProjectApiResponse, { keep, move }: ToProjectOptions) => {
    if (!id || !toProject) return { added: 0, moved: false }
    const { ids, count } = toProject
    // Edits that are not saved yet go with the photos.
    await sendNow()
    const { linked } = await linkAssetsToProject(target.id, {
      assetIds: ids,
      inheritance: keep ? Object.fromEntries(ids.map((photoId) => [photoId, id])) : undefined,
    })
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) => /^(imagehub-|projects$)/.test(String(queryKey[0])),
    })
    if (!move) return { added: linked, moved: false }
    const { notice: said, removed } = removePhotos(
      id,
      ids,
      'project',
      t('{value} moved to “{name}”.', { value: countPhotos(count), name: target.title })
    )
    const moved = await removed
    movedNotice.current = moved ? said : null
    return { added: linked, moved }
  }
  const withSuggestion = (list: Photo[]) =>
    list.filter((photo) => openSuggestion(photo, suggestions))
  const acceptAiRatings = (list: Photo[]) => {
    if (!id) return
    const ids = withSuggestion(list).map((photo) => photo.id)
    let links: string[] = []
    const refresh = async () => {
      await refreshAssets()
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) => /^(asset-detail|imagehub-)/.test(String(queryKey[0])),
      })
    }
    const fail = (error: unknown) =>
      setNotice({
        message: t('The ratings could not be changed. {word}', {
          word: error instanceof Error ? error.message : '',
        }).trim(),
        failed: true,
      })
    const accept = async () => {
      const accepted = await acceptRatings(ids, id)
      links = accepted.links
      await refresh()
      return accepted
    }
    const step = {
      description: t('Use AI ratings'),
      undo: () => void takeBackRatings(links).then(refresh).catch(fail),
      redo: () => void accept().catch(fail),
    }
    accept().then((accepted) => {
      pushStep(step)
      setNotice({ message: acceptedMessage(accepted), step })
    }, fail)
  }
  const refreshAfterDates = useCallback(async () => {
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) =>
        /^(asset-detail|imagehub-|project-matches|projects$)/.test(String(queryKey[0])),
    })
    await refreshAssets()
  }, [queryClient, refreshAssets])
  const refreshAfterKeeping = useCallback(async () => {
    void queryClient.invalidateQueries({ queryKey: ['ai-suggestions'] })
    await refreshAfterDates()
  }, [queryClient, refreshAfterDates])
  const changeDates = usePhotoDates({
    refresh: refreshAfterDates,
    notify: setNotice,
    pushStep,
  })
  const [dating, setDating] = useState<Photo[] | null>(null)
  const askForDate = (list: Photo[]) => {
    // A message would cover the dialog.
    setNotice(null)
    setDating(list)
  }
  const changePlaces = usePhotoPlaces({
    refresh: refreshAfterDates,
    notify: setNotice,
    pushStep,
  })
  const canSource = useServerCan('photo-source')
  const changeSource = usePhotoSource({
    refresh: refreshAfterDates,
    notify: setNotice,
    pushStep,
  })
  const { allFromPhone, onlyVideos } = selection
  const canChangeSource = canSource && possibleForSelection('details')
  const sayFromPhone = (source: 'phone' | 'not-phone') =>
    void changeSource(
      selectedPhotos.flatMap(({ id, pairedAssetId, isStacked }) =>
        isStacked && pairedAssetId ? [id, pairedAssetId] : [id]
      ),
      source,
      selectedPhotos.length
    )
  const toggleSource = canChangeSource
    ? () => sayFromPhone(allFromPhone ? 'not-phone' : 'phone')
    : undefined
  // Nobody has said it yet, so both answers are possible.
  const denySource =
    canChangeSource && selection.hasUnknownSource ? () => sayFromPhone('not-phone') : undefined
  const canKinds = useServerCan('photo-kinds')
  const changeKind = usePhotoKind({ refresh: refreshAfterDates, notify: setNotice, pushStep })
  const canDiscard = useServerCan('phone-ai')
  const endSuggestions = useCallback(
    (ids: string[]) => {
      const kept = new Set(ids)
      const key = ['ai-suggestions', id]
      const before = queryClient.getQueryData<Suggestions>(key)
      const shown =
        before &&
        queryClient.setQueryData<Suggestions>(
          key,
          Object.fromEntries(
            Object.entries(before).map(([photo, suggestion]) => [
              photo,
              kept.has(photo) ? { ...suggestion, discard: false } : suggestion,
            ])
          )
        )
      return () => {
        if (queryClient.getQueryData(key) === shown) queryClient.setQueryData(key, before)
      }
    },
    [id, queryClient]
  )
  const keepPhotos = useKeepPhotos({
    show: endSuggestions,
    refresh: refreshAfterKeeping,
    notify: setNotice,
    pushStep,
  })
  const [sorting, setSorting] = useState<Photo[] | null>(null)
  const askForKind =
    canKinds && allFromPhone && possibleForSelection('details')
      ? () => {
          setNotice(null)
          setSorting(selectedPhotos)
        }
      : undefined
  const [placing, setPlacing] = useState<Photo[] | null>(null)
  const askForPlace = (list: Photo[]) => {
    setNotice(null)
    setPlacing(list)
  }
  const changeTexts = usePhotoTexts({
    refresh: refreshAfterDates,
    notify: setNotice,
    pushStep,
  })
  const [writing, setWriting] = useState<string[] | null>(null)
  const askForTexts = (list: Photo[]) => {
    setNotice(null)
    setWriting(list.map((photo) => photo.id))
  }
  const changeFilm = useFilmData({
    refresh: refreshAfterDates,
    notify: setNotice,
    pushStep,
  })
  const [filmDataOf, setFilmDataOf] = useState<string[] | null>(null)
  const askForFilmData = (list: Photo[]) => {
    setNotice(null)
    setFilmDataOf(list.map((photo) => photo.id))
  }
  const openDetails =
    currentPhoto && canDo('details', { on_phone: Boolean(currentPhoto.onPhone) })
      ? currentPhoto
      : null
  const changeOpenDate = openDetails ? () => askForDate([openDetails]) : undefined
  const changeOpenPlace = openDetails ? () => askForPlace([openDetails]) : undefined
  const cropping = Boolean(
    cropDraft &&
    cropDraft.assetId === currentAssetId &&
    photoInWork &&
    (!isMobileLayout || activeMobilePanel === 'edit')
  )
  useEffect(() => {
    autoAdjustRef.current = (!cropping && autoAdjustSelection) || (() => {})
  })
  const localUrl = currentPhoto
    ? developedPreview(currentPhoto, currentQuickFixState) || currentPhoto.thumbSrc
    : null
  // The tools for film alone say nothing about this photo.
  const scanned = Boolean(currentFilm) || Object.keys(currentAssetDetail?.film ?? {}).length > 0
  const turnOnAnalogTools = useCallback(() => {
    // The tool that appears now is the one that was asked for.
    openFilmTool(null)
    changeAnalogTools?.(true).catch(({ message }: Error) =>
      setNotice({ message: t('Could not be changed. {message}', { message }), failed: true })
    )
  }, [changeAnalogTools, setNotice])
  useEffect(() => {
    showFilmToolRef.current = () => {
      if (!filmOffered || cropping) return
      if (currentPhoto?.onPhone) {
        const message = needsServer()
          ? t('Developing film needs a server.')
          : t('Your server develops film. It can do so as soon as it has this photo.')
        setNotice({ message })
        return
      }
      openFilmTool(currentQuickFixState)
      setActiveInspectorTab('quick-fix')
      setFilmAsked((times) => times + 1)
    }
  })
  const localSource = useMemo(
    () =>
      currentAssetId && localUrl
        ? {
            url: localUrl,
            assetId: currentAssetId,
            film: currentFilm,
            onPhone: currentPhoto?.onPhone,
          }
        : null,
    [currentAssetId, currentFilm, localUrl, currentPhoto?.onPhone]
  )
  const noticeOfStep = useCallback(
    (message: string, step?: unknown) =>
      setNotice({ message, step: step as HistoryItem<void> | undefined }),
    []
  )
  const noticeOfMask = useCallback((message: string) => setNotice({ message }), [])
  const local = useLocalEdits({
    source: localSource,
    state: currentQuickFixState,
    onChange: applyQuickFixChange,
    onLive: handleLiveQuickFixChange,
    onNotice: noticeOfStep,
  })
  const editing =
    !photoOnlyWanted &&
    (isMobileLayout
      ? activeMobilePanel === 'edit'
      : !rightPanelCollapsed && activeInspectorTab === 'quick-fix')
  /** B, E and M belong to the mask of the chosen layer. */
  const layerKeys = photoInWork && editing && Boolean(local.layer)
  useLayerKeys({
    local,
    active: photoInWork && editing,
    onNotice: noticeOfMask,
  })
  const localTool = local.tool
  const selectLocalTool = local.selectTool
  const leaveLocalTool = local.leave
  const endLocalTool = local.endTool
  const toolPossible = photoInWork && editing
  const cancelCrop = useCallback(() => setCropDraft(null), [])
  const confirmCrop = useCallback(() => {
    if (cropDraft)
      applyQuickFixChange((prev) => ({ ...prev, crop: cropFromDraft(cropDraft) }), t('Crop'))
    setCropDraft(null)
  }, [applyQuickFixChange, cropDraft])
  const lineTool = useLineTool({
    source: localSource,
    state: currentQuickFixState,
    ratio: currentDetailAspectRatio,
    possible: photoInWork && editing && !cropping && !localTool && Boolean(photoRatio),
    onChange: applyQuickFixChange,
    onOpen: () => {
      selectLocalTool(null)
      setView('detail')
    },
  })
  const closeLines = lineTool?.active ? lineTool.close : null
  useLayoutEffect(() => {
    toolOnPhoto.current = cropping || (toolPossible && Boolean(localTool || closeLines))
  }, [cropping, toolPossible, localTool, closeLines])
  // Handles and brushes need the photo itself. Without the edits, nobody could end the tool, and
  // it would open the photo again and again.
  useEffect(() => {
    if (localTool && editing) setView('detail')
  }, [editing, localTool, setView])
  useEffect(() => (toolPossible ? endLocalTool : undefined), [endLocalTool, toolPossible])
  const leaveTool = cropping
    ? cancelCrop
    : (closeLines ?? (toolPossible && localTool ? leaveLocalTool : null))
  useEffect(() => {
    if (!leaveTool) return
    // Let fields, menus and the crop frame handle their own keys before the tool,
    // then keep the same press from reaching the photo shortcuts on window.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!cropping && event.key !== 'Escape') return
      if (event.defaultPrevented || isTyping(event.target) || coversPhotos()) return
      if (event.key === 'Escape') leaveTool()
      else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) confirmCrop()
      event.stopPropagation()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [leaveTool, confirmCrop, cropping])
  useBack(Boolean(localTool) && toolPossible, leaveLocalTool)
  useBack(cropping, cancelCrop)
  const startCropWith = useCallback(
    (draft: CropDraft) => {
      setView('detail')
      setDetailZoom(1)
      setCropDraft(draft)
    },
    [setView]
  )
  // "Back" of a phone leaves the edits without another word, and with them what was not confirmed.
  // `selectPanel` has confirmed the crop before.
  const [panelBefore, setPanelBefore] = useState(activeMobilePanel)
  if (panelBefore !== activeMobilePanel) {
    setPanelBefore(activeMobilePanel)
    if (isMobileLayout && panelBefore === 'edit') setCropDraft(null)
  }
  // Whoever goes to another part of the app on a phone is done, as with another part of the edits.
  const selectPanel = (panel: MobileWorkspacePanel) => {
    if (cropping && panel !== 'edit') confirmCrop()
    selectMobilePanel(panel)
  }
  const savedCrop = currentQuickFixState?.crop
  const savedGeometry = currentQuickFixState?.geometry
  const geometryLoaded = useGeometryReady()
  const savedFilm = Boolean(currentQuickFixState?.film)
  /** The controls stay in the panel, also before the frame is on the photo. */
  const cropInPanel = useMemo(() => {
    if (!currentAssetId || !savedCrop) return undefined
    return {
      draft:
        cropping && cropDraft
          ? cropDraft
          : (savedFilm ? withinPicture : (draft: CropDraft) => draft)(
              createCropDraft(
                currentAssetId,
                savedCrop,
                currentDetailAspectRatio,
                geometryLoaded ? savedGeometry : undefined
              ),
              savedCrop
            ),
      onChange: cropping ? setCropDraft : startCropWith,
      onCancel: cancelCrop,
      onDone: confirmCrop,
    }
  }, [
    cancelCrop,
    confirmCrop,
    cropDraft,
    cropping,
    currentAssetId,
    currentDetailAspectRatio,
    geometryLoaded,
    savedCrop,
    savedGeometry,
    savedFilm,
    startCropWith,
  ])

  const [readingChart, setReadingChart] = useState<Photo | null>(null)
  const readChart = useCallback(
    () =>
      setReadingChart(currentPhoto?.type === 'RAW' && !currentPhoto.onPhone ? currentPhoto : null),
    [currentPhoto]
  )
  const selectedRawIds = useMemo(
    () =>
      readingChart
        ? selectedPhotos
            .filter((photo) => photo.type === 'RAW' && !photo.onPhone)
            .map((photo) => photo.id)
        : [],
    [readingChart, selectedPhotos]
  )
  const applyChart = async (change: ChartChange, scope: ChartScope, camera: string | null) => {
    if (!readingChart || !projectId) return
    let ids = [readingChart.id]
    if (scope === 'selection') ids = selectedRawIds
    if (scope === 'camera' && camera) {
      // The dialog shows it.
      if (!photosComplete) throw new Error(NOT_ALL_LOADED)
      const matches = await fetchImageHubMatches(projectId, { cameras: [camera] })
      ids = matches.filter((photoId) => photoById.get(photoId)?.type === 'RAW')
    }
    transferEdits(ids, t('Calibrate'), (own) => ({
      ...own,
      calibration: {
        camera: change.calibration ?? own.calibration.camera,
        neutral: change.neutral ?? own.calibration.neutral,
      },
    }))
    setNotice({ message: t('{value} calibrated.', { value: countLabel(ids.length) }) })
  }
  const openOnPhone = Boolean(currentPhoto?.onPhone)
  const canTurnEdited = canDo('turn', {
    on_phone: openOnPhone || (editedCount > 1 && selection.hasLocal),
  })
  const blockedEdits =
    openOnPhone && !canEditOnPhone()
      ? needsServer()
        ? t('Editing photos needs Android 10 or later.')
        : t(
            'Editing photos that only this phone has needs Android 10 or later. You can edit it as soon as your server has it.'
          )
      : undefined
  const quickFixControls = useMemo(
    () => ({
      photo: currentPhoto,
      blocked: blockedEdits,
      note: currentPhoto?.onPhone ? <PhoneEditNote photo={currentPhoto} /> : null,
      film: filmOffered,
      scan: scanned,
      onUseAnalogTools: changeAnalogTools && !filmOffered ? turnOnAnalogTools : undefined,
      filmAsked,
      crop: cropInPanel,
      lines: lineTool ?? undefined,
      photoRatio,
      onTurn: canTurnEdited ? turnOpenPhoto : undefined,
      onMirror: mirrorOpenPhoto,
      onAuto: openOnPhone ? undefined : autoAdjustOpenPhoto,
      cropping,
      local: blockedEdits ? undefined : local,
      quickFixState: currentQuickFixState,
      onQuickFixChange: applyQuickFixChange,
      onQuickFixGroupReset: handleQuickFixGroupReset,
      onQuickFixGlobalReset: handleQuickFixGlobalReset,
      editedCount,
      canReset: editedPhotosHaveEdits,
      onApplyLook: handleApplyLook,
      onNotify: notifyMessage,
      onUseChart: readChart,
      versions,
      previewBusy: false,
      onAdjustingChange: handleQuickFixAdjustingChange,
      applyToSelection,
      onApplyToSelectionChange: setApplyToSelection,
      canUndo: history.canUndo,
      canRedo: history.canRedo,
      onUndo: history.undo,
      onRedo: history.redo,
    }),
    [
      applyQuickFixChange,
      canTurnEdited,
      autoAdjustOpenPhoto,
      blockedEdits,
      cropping,
      currentPhoto,
      openOnPhone,
      currentQuickFixState,
      editedCount,
      editedPhotosHaveEdits,
      filmAsked,
      filmOffered,
      scanned,
      changeAnalogTools,
      turnOnAnalogTools,
      handleApplyLook,
      notifyMessage,
      handleQuickFixGlobalReset,
      handleQuickFixGroupReset,
      handleQuickFixAdjustingChange,
      cropInPanel,
      lineTool,
      photoRatio,
      local,
      versions,
      readChart,
      turnOpenPhoto,
      applyToSelection,
      history.canUndo,
      history.canRedo,
      history.undo,
      history.redo,
    ]
  )
  const projectOverview = useMemo(() => {
    if (!projectDetail) return null
    const info = { ...projectDetail, ...unsavedInfo }
    return {
      title: projectName,
      description: info.note ?? '',
      client: info.client ?? '',
      tags: Array.isArray(info.tags) ? info.tags : [],
      // The project was loaded before photos were imported or removed.
      assetCount: photosComplete ? uploaded : (projectDetail.asset_count ?? uploaded),
      serverMissing,
      createdAt: projectDetail.created_at ?? null,
    }
  }, [projectDetail, unsavedInfo, projectName, uploaded, photosComplete, serverMissing])
  const metadataLoading = Boolean(currentAssetId) && assetDetailFetching && !currentAssetDetail
  const metadataErrorMessage = useMemo(() => {
    if (!assetDetailError) return null
    if (assetDetailError instanceof Error) return assetDetailError.message
    if (typeof assetDetailError === 'string') return assetDetailError
    return t('Unable to load metadata')
  }, [assetDetailError])

  const hasAny = photos.length > 0
  // A video has no edited picture that could be drawn, but can be in a film.
  const composedPhotos = actionCount > 1 ? selectedPhotos : visible.slice(current, current + 1)
  const hasSocialPhoto =
    actionCount > 1 ? !onlyVideos : !!baseCurrentPhoto && baseCurrentPhoto.type !== 'VIDEO'
  const socialPhotos = socialExportOpen ? composedPhotos.filter(({ type }) => type !== 'VIDEO') : []
  // On a phone the grid can have focus without a selection. One open
  // photo is supplied separately and must not also count as a selection.
  const spokenOf =
    actionCount > 1 || (actionCount > 0 && view === 'grid') ? selection.serverIds : undefined
  const spokenPhoto = photoInWork && !openOnPhone ? currentPhoto : null
  useTellAgent({
    project_id: id,
    photo_id: spokenPhoto?.id,
    selected: spokenOf,
    label:
      spokenOf && spokenOf.length > 1
        ? t('{length} selected photos', { length: spokenOf.length })
        : ((spokenOf?.length ? selection.firstServerName : null) ??
          spokenPhoto?.name ??
          projectName),
  })
  const comparable =
    photoInWork && !cropping && (hasLook(currentQuickFixState) || Boolean(currentFilm))
  const aidsOffered = photoInWork && !cropping && Boolean(currentPhoto)
  /** Above the tools there is room for the histogram, so it does not cover the photo. */
  const histogramInPanel =
    !isMobileLayout &&
    activeInspectorTab === 'quick-fix' &&
    !rightPanelCollapsed &&
    !photoOnlyWanted
  const histogramAid = histogramInPanel ? 'panel' : 'histogram'
  // The panel is not drawn again as long as nothing in it is new.
  const histogramControls = useMemo(
    () => ({
      histogram:
        (aidsOffered || cropping) && aids.panel ? (
          <HistogramBar
            facts={photoFacts.find(({ label }) => label === t('Exposure'))?.value}
            marked={aids.clipping}
            onMark={() => toggleAid('clipping')}
          />
        ) : null,
      histogramSwitch:
        aidsOffered || cropping
          ? { on: aids.histogram, disabled: cropping, onToggle: () => toggleAid('histogram') }
          : undefined,
    }),
    [aids, aidsOffered, cropping, photoFacts, toggleAid]
  )
  // In the grid of a phone the photo to copy from is the selected one.
  const copySourceId =
    view === 'grid' && selectedPhotoIds.size === 1
      ? Array.from(selectedPhotoIds)[0]
      : currentAssetId
  const copySource = copySourceId ? projectEdits.get(copySourceId) : null
  const canCopyEdits = actionCount > 0 && groupsToCopy(copySource).length > 0
  const copyEdits = useSteady(() => {
    if (!copySource) return
    if (!canCopyEdits) {
      if (actionCount > 0 && copySource.layers.some(isDrawn))
        setNotice({ message: t('Painted layers cannot be copied.') })
      return
    }
    const ratio = copySourceId ? photoById.get(copySourceId)?.aspectRatio : undefined
    setCopiedEdits({ state: cloneQuickFixState(copySource), ratio })
    const left = copySource.layers.filter(isDrawn).length
    // They belong to places of this photo.
    const without = count(
      left,
      '{n} painted layer was not copied.',
      '{n} painted layers were not copied.'
    )
    setNotice({ message: left ? `${t('Edits copied.')} ${without}` : t('Edits copied.') })
  })
  // Part of the history, so that the back gesture leaves the comparison.
  const comparedIds = (location.state as { compare?: string[] } | null)?.compare
  const comparedPhotos = (comparedIds ?? []).flatMap(
    (photoId) => photoById.get(photoIdNow(photoId)) ?? []
  )
  const showComparison = (ids: string[], replace = false) =>
    navigate(
      { pathname: location.pathname, search: location.search },
      { state: { workspace: compactNav, compare: ids }, replace }
    )
  const compareChosen =
    actionCount >= 2 && actionCount <= MAX_COMPARED
      ? () => showComparison(selectedPhotos.map((photo) => photo.id))
      : undefined
  const compareSelected = cropping ? undefined : compareChosen
  // Several selected photos, or all of them from the current one on. In the history as well.
  const slideshow = (location.state as { slideshow?: { ids: string[] | null } } | null)?.slideshow
  const slides = slideshow?.ids
    ? slideshow.ids.flatMap((photoId) => photoById.get(photoIdNow(photoId)) ?? [])
    : results
  const startSlideshow =
    results.length && !cropping
      ? () =>
          navigate(
            { pathname: location.pathname, search: location.search },
            {
              state: {
                workspace: compactNav,
                slideshow: {
                  ids: actionCount > 1 ? selectedPhotos.map((photo) => photo.id) : null,
                },
              },
            }
          )
      : undefined
  // A crop alone would take away all other edits of the photos.
  const stackable =
    actionCount > 0 && !cropping && possibleForSelection('stacks') ? selectedPhotos : []
  const onlyStacked = stackable.length === 1 ? stackable[0].stack : undefined
  /** The photo on top stays when the others disappear below it. */
  const stayWith = (photoId: string) => {
    currentPhotoIdRef.current = photoId
    setSelectedPhotoIds(new Set([photoId]))
  }
  const toggleStack = (photo: Photo) => {
    if (!photo.stack) return
    const { coverId, open } = photo.stack
    if (open && currentPhoto?.stack?.coverId === coverId) {
      // The visible members are adjacent, even when the actual cover is filtered out.
      let first = current
      while (visible[first - 1]?.stack?.coverId === coverId) first--
      stayWith(visible[first].id)
    }
    stacks.setStackOpen(coverId, !open)
  }
  const stackActions = {
    onStack:
      stackable.length > 1
        ? () => {
            const top = stackable.find((photo) => photo.id === currentAssetId) ?? stackable[0]
            stacks.stack(withStacked(stackable, stacks.byPhoto), top.id)
            stayWith(top.id)
          }
        : undefined,
    onUnstack:
      stackable.length && selection.hasStack
        ? () => stacks.unstack(stackable.filter((photo) => photo.stack).map((photo) => photo.id))
        : undefined,
    onToggle: onlyStacked ? () => toggleStack(stackable[0]) : undefined,
    onPutOnTop:
      onlyStacked && !onlyStacked.top
        ? () =>
            stacks.stack(
              stacks.byPhoto.get(stackable[0].id)!.asset_ids,
              stackable[0].id,
              onlyStacked.open
            )
        : undefined,
    open: onlyStacked?.open ?? false,
  }
  // An old phone only has a small picture of its photos.
  const editable = canEditOnPhone() || !selection.hasLocal
  const canPasteEdits = actionCount > 0 && editable && hasPortableLook(copiedEdits?.state)
  /** Nothing in the grid shows how many photos a key has changed. */
  const sayPasted = ({ changed, without, step }: ReturnType<typeof transferEdits>) => {
    // It has said what it left out.
    if (without) return
    setNotice(
      changed
        ? {
            message: count(changed, 'Edits pasted to {n} photo.', 'Edits pasted to {n} photos.'),
            step,
          }
        : { message: t('The photos have these edits already.') }
    )
  }
  const pasteEdits = useSteady(() => {
    if (canPasteEdits && copiedEdits)
      sayPasted(transferLook(copiedEdits.state, selectedPhotoIds, t('Paste edits')))
  })
  const [pasting, setPasting] = useState<string[] | null>(null)
  const choosePaste =
    actionCount > 0 && copiedEdits && editable && !cropping
      ? () => {
          setNotice(null)
          setPasting(Array.from(selectedPhotoIds))
        }
      : undefined
  // Only a crop or a perspective was copied. Every photo has its own, so this asks first.
  const paste = canPasteEdits ? pasteEdits : choosePaste
  const pasteChosen = (groups: ReadonlySet<QuickFixGroupKey>) => {
    if (!copiedEdits || !pasting) return
    const { state, ratio } = copiedEdits
    sayPasted(
      transferEdits(pasting, t('Paste edits'), (own, id) => {
        const next = copyGroups(state, own, groups)
        const take = { crop: groups.has('crop'), geometry: groups.has('geometry') }
        if (!take.crop && !take.geometry) return next
        const ownRatio = photoById.get(id)?.aspectRatio
        return { ...next, ...framingForPhoto(own, state, take, ratio, ownRatio) }
      })
    )
  }
  const showPanel = (tab: InspectorTab) => {
    if (isMobileLayout) {
      selectMobilePanel(tab === 'details' ? 'details' : 'edit')
      return
    }
    setRightPanelCollapsed(false)
    setActiveInspectorTab(tab)
  }
  const showInfo = () => {
    setPhotoOnly(false)
    showPanel('details')
  }
  const editPhoto = () => {
    setPhotoOnly(false)
    if (!isMobileLayout) setView('detail')
    showPanel('quick-fix')
  }
  // What only a server does is left out as soon as one of the photos is only on this phone.
  const acting = actionCount > 0 && !cropping
  const canChangeDetails = acting && possibleForSelection('details')
  const turnChosen = acting && possibleForSelection('turn') ? turnSelection : undefined
  const photoOnly = photoOnlyWanted && Boolean(currentPhoto) && !cropping
  const editorShown = !photoOnly && editing
  // R is printed on the buttons in Edit. The selection menus keep their own targets.
  const turnInEditor =
    editorShown && (isMobileLayout || !rightPanelCollapsed) && currentPhoto?.type !== 'VIDEO'
  const removeChosen =
    acting && possibleForSelection('remove-from-project') ? handleRemovePhotos : undefined
  const serverSelection = selection.serverIds.length > 0
  const serverResults = held ? results.some((photo) => !photo.onPhone) : hasServerPhotos
  const onServer = (list: Photo[]) => list.filter(({ onPhone }) => !onPhone)
  const leftOutOf = (list: Photo[]) => list.length - onServer(list).length
  const actedOn = actionCount > 0 ? selectedPhotos : results
  // On a computer, one photo is always selected. A gallery is meant for several.
  const sharedPhotos = actionCount > 1 ? selectedPhotos : results
  useEditShortcuts({
    onSelectAll: gridShown ? selectAll : undefined,
    onCopy: copyEdits,
    onPaste: paste,
    onPasteChosen: choosePaste,
    onRemove: removeChosen && !leaveTool ? () => removeChosen('project') : undefined,
    onCompare: comparable ? setComparing : undefined,
    onSplit: comparable ? () => setSplit((prev) => !prev) : undefined,
    onHistogram: aidsOffered ? () => toggleAid(histogramAid) : undefined,
    onClipping: aidsOffered && aids[histogramAid] ? () => toggleAid('clipping') : undefined,
    onTurn: cropping ? undefined : turnInEditor ? quickFixControls.onTurn : turnChosen,
    onCompareSelected: compareSelected,
    onSlideshow: startSlideshow,
    onStack: stackActions.onStack,
    onUnstack: stackActions.onUnstack,
    onToggleStack: stackActions.onToggle,
    onExport: visible.length && !cropping ? () => setExportDialogOpen(true) : undefined,
    onInfo: currentPhoto && !cropping ? showInfo : undefined,
    onEdit: currentPhoto && view === 'grid' ? editPhoto : undefined,
  })

  // A right-click on a photo. The menu is for the whole selection if the photo is part of it.
  const [menuAt, setMenuAt] = useState<MenuPlace | null>(null)
  const closeMenu = useCallback(() => setMenuAt(null), [])
  const openPhotoMenu = (idx: number, event: React.MouseEvent) => {
    const photo = visible[idx]
    const place = menuPlace(event)
    if (!photo || !place || cropping || localTool || lineTool?.active) return
    const chosen = selectedPhotoIds.has(photo.id)
    if (isMobileLayout && view === 'grid') {
      // Without this mode, nothing would show which photo is chosen.
      setSelectionMode('selected')
      if (selectionMode === 'selected') {
        if (!chosen) handlePhotoSelect(idx, { ctrlKey: true })
      } else handlePhotoSelect(idx)
    } else if (!chosen) handlePhotoSelect(idx)
    // Holding a finger selects in the grid, even on a wide touch screen.
    if (view === 'grid' && place.touch) return
    setMenuAt(place)
  }
  const pageItems: MenuItem[] = [
    ...(hasAny
      ? [
          view === 'grid'
            ? {
                key: 'detail',
                label: t('Detail view'),
                icon: <PreviewIcon className="h-5 w-5" />,
                shortcut: 'D',
                onSelect: () => setView('detail'),
              }
            : {
                key: 'grid',
                label: t('All photos'),
                icon: <LayoutListIcon className="h-5 w-5" />,
                shortcut: 'G',
                onSelect: () => setView('grid'),
              },
        ]
      : []),
    ...(view === 'grid' && !isMobileLayout && visible.length
      ? [{ key: 'all', label: t('Select all'), shortcut: t('Ctrl + A'), onSelect: selectAll }]
      : []),
    ...(startSlideshow
      ? [
          {
            key: 'slideshow',
            label: slideshowLabel({
              selectedCount: actionCount,
              shownCount: photosComplete && !pendingFeedback ? results.length : undefined,
            }),
            icon: <PlayIcon className="h-5 w-5" />,
            shortcut: 'S',
            onSelect: startSlideshow,
          },
        ]
      : []),
    ...(history.canUndo
      ? [{ key: 'undo', label: t('Undo'), shortcut: t('Ctrl + Z'), onSelect: history.undo }]
      : []),
    {
      key: 'import',
      label: t('Import photos into this project'),
      icon: <ImportIcon className="h-5 w-5" />,
      onSelect: () => setImportOpen(true),
    },
  ]
  usePageMenu(pageItems, {
    filmOffered: filmOffered && Boolean(currentPhoto) && !openOnPhone && !cropping,
  })

  const requests = useClientRequests(
    awaitingPhoto ? null : currentPhoto,
    shownQuickFixState,
    currentDetailAspectRatio,
    () => {
      if (!isMobileLayout) {
        setRightPanelCollapsed(false)
        setView('detail')
      } else if (activeMobilePanel === 'photos') selectMobilePanel('details')
    },
    clientFilter,
    Boolean(feedbackPhotoId)
  )
  const cropsInPanel = isMobileLayout || !(rightPanelCollapsed || activeInspectorTab === 'details')
  const localShown = editing && !cropping && !comparing
  const renderDetailView = (showFilmstrip: boolean) => (
    <div className="relative h-full">
      {photoOnly || cropping || !currentPhoto ? null : (
        <MissingPicture
          key={currentPhoto.id}
          {...pictureSizes}
          // Next to the button for the histogram, and above the histogram itself.
          className={`absolute right-2 top-2 z-20 ${histogramInPanel ? 'left-2' : 'left-16'}`}
        />
      )}
      <LiveDetailView
        clientMarks={!comparing && localTool?.type !== 'film' ? requests?.overlay : null}
        live={liveQuickFix}
        items={visible}
        currentPhoto={currentPhoto}
        index={current}
        setIndex={goTo}
        className="h-full"
        selectedIds={selectedPhotoIds}
        onSelect={handlePhotoSelect}
        onMenu={openPhotoMenu}
        zoom={detailZoom}
        minZoom={DETAIL_MIN_ZOOM}
        maxZoom={DETAIL_MAX_ZOOM}
        local={localShown ? local : null}
        lines={localShown ? lineTool : null}
        photoRatio={currentDetailAspectRatio}
        assetId={currentAssetId}
        saved={currentQuickFixState}
        shown={shownQuickFixState}
        // The edge of the film is outside of the crop, but black is taken from it.
        uncropped={localShown && localTool?.type === 'film'}
        savedStateOf={savedEditsOf}
        editing={editing}
        onZoomChange={setDetailZoom}
        enableSwipeNavigation={isMobileLayout}
        compact={isMobileLayout}
        showFilmstrip={
          showFilmstrip && !photoOnly && (!cropping || (cropsInPanel && !isMobileLayout))
        }
        photoOnly={photoOnly}
        onPhotoOnlyChange={photoShown && !cropping ? setPhotoOnly : undefined}
        assetDimensions={currentAssetDimensions}
        cropDraft={cropping ? cropDraft : null}
        onCropDraftChange={setCropDraft}
        split={split && comparable && !comparing && !photoOnly}
        aids={{
          histogram: aids.histogram && !histogramInPanel,
          panel: aids.panel,
          clipping: aids.clipping && aids[histogramAid],
        }}
        onToggleAid={histogramInPanel ? undefined : toggleAid}
      />
      {photoOnly ? (
        <div className="safe-top absolute right-2 top-2 z-20">
          <AgentButton onPhoto compact />
        </div>
      ) : null}
      {comparable && !photoOnly && !comparing ? (
        <SplitButton active={split} onChange={setSplit} />
      ) : null}
      {comparable && !photoOnly ? (
        <CompareButton active={comparing} onChange={setComparing} hasKey={!layerKeys} />
      ) : null}
    </div>
  )
  const aboutPhoto = currentPhoto ? (
    <div key={currentPhoto.id} className="space-y-3">
      {currentPhoto.onPhone ? (
        currentPhoto.type === 'RAW' || !needsServer() ? (
          <p className="message">
            {currentPhoto.type === 'RAW' ? (
              <RawNote src={currentPhoto.previewSrc} />
            ) : (
              t('Only this phone has it so far.')
            )}
          </p>
        ) : null
      ) : (
        <InThisPhoto assetId={currentPhoto.id} />
      )}
      {canDiscard &&
      openDiscard(currentPhoto) &&
      canDo('ai', { on_phone: Boolean(currentPhoto.onPhone) }) ? (
        <DiscardNote
          assetId={currentPhoto.id}
          onKeep={() => {
            const { id: photoId, isStacked, pairedAssetId } = currentPhoto
            const ids = isStacked && pairedAssetId ? [photoId, pairedAssetId] : [photoId]
            void keepPhotos(ids, 1)
          }}
        />
      ) : null}
      {suggestions[currentPhoto.id] ? (
        <RatingReasons
          assetId={currentPhoto.id}
          basis={currentPhoto.rating ? currentAssetDetail?.metadata_state?.rating_basis : null}
        />
      ) : null}
    </div>
  ) : null
  const cropControls =
    cropping && cropDraft ? (
      <CropControls
        draft={cropDraft}
        onChange={setCropDraft}
        onCancel={cancelCrop}
        onDone={confirmCrop}
      />
    ) : null

  // Both show the photo, in the same place.
  const photoPanel: InspectorTab | null =
    !isMobileLayout || !currentPhoto
      ? null
      : activeMobilePanel === 'edit'
        ? 'quick-fix'
        : activeMobilePanel === 'details'
          ? 'details'
          : null
  const rollOfSelection = editedCount > 1
  const roll = rollOfSelection ? editedPhotos : results
  const filmTargets = useMemo(() => filmRoll(roll, projectEdits), [roll, projectEdits])
  const filmTool: FilmToolProps | null =
    filmOffered && !openOnPhone
      ? {
          state: currentPhoto ? currentQuickFixState : null,
          source: localUrl ?? null,
          selectionCount: editedCount,
          forSelection: applyToSelection,
          busy: Boolean(developing),
          onDevelop: developOpenPhoto,
          countUndeveloped: () => undeveloped().length,
          onDevelopAll: developAll,
          onChange: applyQuickFixChange,
          onLive: handleLiveQuickFixChange,
          local,
          cropping,
          countOthers: () => {
            if (!currentFilm || !currentAssetId) return 0
            const included = rollOfSelection || !held
            return filmTargets.count(currentFilm.kind) - (included ? 1 : 0)
          },
          onUseForOthers: () => {
            if (!currentFilm || !currentAssetId || (!rollOfSelection && !allLoaded())) return
            const { changed, without, step } = transferEdits(
              filmTargets.others(currentFilm.kind, currentAssetId),
              t('Use development'),
              (own) => ({ ...own, film: currentFilm })
            )
            if (without) return
            setNotice({
              message: changed
                ? count(changed, '{n} photo changed.', '{n} photos changed.')
                : t('The others have this development already.'),
              step,
            })
          },
          asked: filmAsked,
        }
      : null
  const toggleAnalogTools = () => {
    const on = !analogTools
    changeAnalogTools?.(on).then(
      () =>
        setNotice(
          on
            ? { message: t('“Film development” is now under “Edit”, in the part “Develop”.') }
            : null
        ),
      ({ message }: Error) =>
        setNotice({ message: t('Could not be changed. {message}', { message }), failed: true })
    )
  }
  const changeOpenFilmData =
    currentPhoto && (analogTools || Object.keys(currentAssetDetail?.film ?? {}).length)
      ? () => askForFilmData(selectedPhotos.length ? selectedPhotos : [currentPhoto])
      : undefined
  const renderMobileInspector = (tab: InspectorTab) => (
    <PhotoPanel
      requests={requests}
      collapsed={false}
      onCollapse={() => {}}
      onExpand={() => {}}
      hasSelection={Boolean(currentPhoto)}
      selectionCount={selectedPhotoIds.size}
      photoId={currentAssetId}
      projectId={projectId}
      onUseAdjustments={applyAdjustmentsOf}
      onChangeDate={changeOpenDate}
      onChangePlace={changeOpenPlace}
      facts={photoFacts}
      description={currentAssetDetail?.description}
      suggestion={currentPhoto ? suggestions[currentPhoto.id] : null}
      about={aboutPhoto}
      metadataSummary={metadataSummary}
      metadataRows={metadataRows}
      warnings={photoWarnings}
      metadataLoading={metadataLoading}
      metadataError={metadataErrorMessage}
      mode="mobile"
      quickFixControls={{
        ...quickFixControls,
        ...histogramControls,
        onCopyEdits: canCopyEdits ? copyEdits : undefined,
        onPasteEdits: paste,
      }}
      onChangeFilmData={changeOpenFilmData}
      activeTab={tab}
      onActiveTabChange={setActiveInspectorTab}
      onLiveQuickFixChange={handleLiveQuickFixChange}
    />
  )
  const photoOpen = Boolean(currentPhoto && (photoShown || photoPanel))
  const usingPhotoTool = Boolean(cropping || localTool || lineTool?.active)
  const photoSteps = useMemo(
    () =>
      photoOpen ? (
        <PhotoSteps
          ref={paginatorRef}
          index={current}
          count={visible.length}
          onChange={goTo}
          resting={usingPhotoTool}
        />
      ) : null,
    [photoOpen, current, visible.length, goTo, usingPhotoTool]
  )
  const photoPosition =
    finder.meaning.unanswered || pendingFeedback || !visible.length
      ? ''
      : held
        ? count(results.length, '{n} match left', '{n} matches left')
        : [
            isMobileLayout && view === 'grid' && actionCount !== 1
              ? t('{actionCount} of {length}{soFar} selected', {
                  actionCount,
                  length: visible.length,
                  soFar,
                })
              : t('{value} of {value2}', { value: current + 1, value2: visible.length }) + soFar,
            picked ? t('{picked} picked', { picked }) + soFar : null,
          ]
            .filter(Boolean)
            .join(' · ')
  const forDraft = (photos: Photo[]): ChosenPhoto[] =>
    photos.map(({ id, aspectRatio, type }) => ({
      id,
      video: type === 'VIDEO',
      ratio: aspectRatio ?? undefined,
    }))
  // The sidebar only shows the count. Keep the current photos for the click
  // without redrawing the previews of every draft on each photo step.
  const draftProject = canDo('creations') ? projectId : undefined
  const draftCount = actionCount > 1 ? actionCount : 0
  const startDraft = useSteady(() => setComposing(draftCount ? forDraft(selectedPhotos) : []))
  const drafts = useMemo(
    () =>
      draftProject ? (
        <ProjectDrafts projectId={draftProject} selectedCount={draftCount} onNew={startDraft} />
      ) : null,
    [draftProject, draftCount, startDraft]
  )
  const photoActions: PhotoActions = {
    selectedCount: actionCount,
    shownCount: photosComplete && !pendingFeedback ? results.length : undefined,
    onOpenSocialExport: hasSocialPhoto ? () => setSocialExportOpen(true) : undefined,
    onCompose:
      (actionCount > 1 ? serverSelection : currentPhoto && !openOnPhone) && !cropping
        ? () => setComposing(forDraft(composedPhotos))
        : undefined,
    onCopyEdits: canCopyEdits ? copyEdits : undefined,
    onPasteEdits: paste,
    onPasteChosen: choosePaste,
    onToProject: acting ? askForProject : undefined,
    onRemove: removeChosen,
    onTurn: turnChosen,
    turnInEditor,
    onUpright: turnChosen && uprightSelection,
    onChangeDate: canChangeDetails ? () => askForDate(selectedPhotos) : undefined,
    onChangePlace: canChangeDetails ? () => askForPlace(selectedPhotos) : undefined,
    onToggleSource: acting ? toggleSource : undefined,
    onNotFromPhone: acting ? denySource : undefined,
    onChangeKind: acting ? askForKind : undefined,
    fromPhone: allFromPhone,
    onChangeTexts: canChangeDetails ? () => askForTexts(selectedPhotos) : undefined,
    onChangeFilmData:
      analogTools && canChangeDetails ? () => askForFilmData(selectedPhotos) : undefined,
    onPrint:
      (actionCount > 0 ? serverSelection : serverResults) && !cropping
        ? () => (actionCount > 0 || allLoaded()) && setPrinting(true)
        : undefined,
    onShareGallery:
      (actionCount > 1 ? serverSelection : serverResults) && !cropping
        ? () => (actionCount > 1 || allLoaded()) && setSharing(true)
        : undefined,
    // Above the grid, it is a button.
    onCompare: isMobileLayout || view === 'grid' ? undefined : compareSelected,
    onMerge: stackable.length > 1 ? (kind) => setMerging({ kind, photos: stackable }) : undefined,
    stack: stackActions,
  }
  const cullSelection = actionCount && !(view === 'detail' && currentPhoto) ? selectedPhotos : null
  const marks = useMemo(() => commonCulling(cullSelection ?? []), [cullSelection])
  const suggested = useMemo(() => {
    let count = 0
    for (const photo of cullSelection ?? []) if (openSuggestion(photo, suggestions)) count++
    return count
  }, [cullSelection, suggestions])
  const cullingBar =
    view === 'detail' && currentPhoto ? (
      <CullingBar
        value={currentPhoto}
        suggestion={openSuggestion(currentPhoto, suggestions)}
        suggested={withSuggestion([currentPhoto]).length}
        suggestsDelete={Boolean(canDiscard) && openDiscard(currentPhoto)}
        onUseSuggestion={() => acceptAiRatings([currentPhoto])}
        position={isMobileLayout ? undefined : photoPosition}
        photoSteps={isMobileLayout ? undefined : photoSteps}
        photoActions={isMobileLayout ? undefined : photoActions}
        onChange={(patch) => mark(resolveActionTargetIds(currentPhoto.id), patch)}
      />
    ) : (
      <CullingBar
        value={marks}
        showSelection
        disabled={!actionCount}
        suggested={suggested}
        onUseSuggestion={() => acceptAiRatings(selectedPhotos)}
        position={photoPosition}
        photoActions={isMobileLayout ? undefined : photoActions}
        onChange={(patch) => mark(selectedPhotoIds, patch)}
      />
    )
  const mobileNav = photoOnly ? null : selectionBarShown ? (
    <SelectionBar
      rail={isShortLayout}
      photoActions={photoActions}
      onEdit={() => selectMobilePanel('edit')}
      onExport={() => setExportDialogOpen(true)}
    />
  ) : (
    <MobileNav
      activePanel={activeMobilePanel}
      onSelectPanel={selectPanel}
      onOpenExport={() => setExportDialogOpen(true)}
      canExport={visible.length > 0}
      hasPhoto={Boolean(currentPhoto)}
      rail={isShortLayout}
    />
  )

  const savingRow = (
    <SavingRow
      paths={smallPictures}
      project={id}
      onlyHere={onlyHere}
      onOnlyHere={setOnlyHere}
      className="mx-2 my-2"
    />
  )
  const photosWorkspaceContent =
    !hasAny && !photosComplete ? (
      noConnection ? (
        <div className="flex h-full overflow-auto">
          <NoConnection />
        </div>
      ) : photosMissing && notKept ? (
        <div className="flex h-full overflow-auto p-6">
          <div role="status" className="m-auto">
            <EmptyState icon={<CloudIcon />} title={t('Not on this phone')}>
              {t('The photos load by themselves as soon as the server can be reached.')}
            </EmptyState>
          </div>
        </div>
      ) : photosMissing ? (
        <div className="flex h-full items-center justify-center overflow-auto p-6">
          <LoadFailed onRetry={refreshAssets} className="max-w-xl">
            {t('The photos could not be loaded.')}{' '}
            {t('The server did not answer as expected. Nothing was changed or deleted.')}
          </LoadFailed>
        </div>
      ) : (
        <PhotoGridSkeleton
          size={isMobileLayout ? COMPACT_SKELETON_SIZE : gridSize}
          gap={isMobileLayout ? 4 : GAP}
        />
      )
    ) : !hasAny ? (
      <div className="flex h-full items-center justify-center overflow-auto p-6">
        {importingHere ? (
          <ImportProgress />
        ) : (
          <EmptyState
            icon={<ImportIcon />}
            title={t('No photos in this project yet')}
            secondAction={{
              label: t('Import photos into this project'),
              onSelect: () => setImportOpen(true),
            }}
          >
            {t('Import photos from this device, or add some from your library.')}
          </EmptyState>
        )}
      </div>
    ) : pendingFeedback && !held ? (
      feedbackError ? null : (
        <Loading>{t('Loading client feedback…')}</Loading>
      )
    ) : finder.meaning.unanswered ? (
      <MeaningSearchState meaning={finder.meaning} />
    ) : visible.length === 0 ? (
      <div className="flex h-full flex-col">
        {savingRow}
        <div className="flex min-h-0 flex-1 flex-col overflow-auto">
          <NoResults
            incomplete={!photosComplete}
            onReset={() => clearAndFocus(filterButton, resetFilters)}
            onSearchMeaning={
              finder.meaning.available && !finder.meaning.active ? finder.meaning.ask : undefined
            }
          />
        </div>
      </div>
    ) : view === 'grid' ? (
      <div className="flex h-full flex-col">
        {savingRow}
        <div
          key={finder.listKey}
          className={`min-h-0 flex-1 overflow-auto [overflow-anchor:none] ${isMobileLayout ? 'touch-pan-y' : ''}`}
        >
          <LiveGridView
            live={liveQuickFix}
            items={visible}
            place={gridPlaceRef}
            handle={gridRef}
            listKey={finder.listKey}
            size={gridSize}
            gap={GAP}
            compact={isMobileLayout}
            selecting={selectionBarShown}
            onOpen={(idx) => {
              if (isMobileLayout) handlePhotoSelect(idx)
              else setCurrent(idx)
              setView('detail')
            }}
            onSelect={isMobileLayout ? handleCompactSelect : handlePhotoSelect}
            onMenu={openPhotoMenu}
            selectedIds={actionCount ? selectedPhotoIds : undefined}
            onToggleStack={toggleStack}
            assetId={currentAssetId}
            savedOf={savedEditsOf}
            developmentOfPhoto={projectEdits.development}
            togetherWith={editsTogetherWith}
            dateLabel={dateScale ? (photo) => nameDate(photoDate(photo), dateScale) : undefined}
          />
        </div>
      </div>
    ) : (
      renderDetailView(!isShortLayout)
    )
  if (projectGone) return <ProjectGone />

  return (
    <WorkspaceContexts suggestions={suggestions} filmEdits={filmEdits} filmTool={filmTool}>
      <div
        className={`app-screen flex flex-col overflow-hidden text-text ${photoOnly ? 'app-screen--photo bg-photo-fullscreen' : 'bg-(--surface-placeholder)'}`}
      >
        {photoOnly ? null : (
          <TopBar
            photoPosition={isMobileLayout && photoOpen ? photoPosition : undefined}
            photoSteps={isMobileLayout ? photoSteps : undefined}
            projectName={projectName}
            onBack={goBack}
            onRename={handleRename}
            renamePending={renameMutation.isPending}
            renameError={renameErrorMessage}
            view={view}
            onChangeView={setView}
            gridSize={gridSize}
            minGridSize={minThumbForSix}
            onGridSizeChange={setGridSize}
            filters={filterControls}
            filterCount={currentFilters.length}
            filterButtonRef={filterButton}
            onResetFilters={resetFilters}
            resetInHeader={isShortLayout}
            stackPairsEnabled={stackPairsEnabled}
            onToggleStackPairs={handleStackToggle}
            stackTogglePending={stackToggleMutation.isPending}
            nextAfterRating={nextAfterRating}
            onNextAfterRatingChange={setNextAfterRating}
            onOpenImport={() => setImportOpen(true)}
            onOpenExport={() => setExportDialogOpen(true)}
            keepOnPhone={keepOnPhone}
            onPhonePhotos={backup?.rules && id ? () => setPhoneRuleOpen(true) : undefined}
            onOpenSettings={openGeneralSettings}
            waiting={cropping}
            onQuickFix={autoAdjustSelection}
            onUndo={history.canUndo ? history.undo : undefined}
            onSlideshow={startSlideshow}
            analogTools={analogTools}
            onToggleAnalogTools={changeAnalogTools && toggleAnalogTools}
            onDevelopFilm={analogTools ? developSelection : undefined}
            {...photoActions}
            actionsInBar={selectionBarShown}
            layout={isMobileLayout ? 'mobile' : 'desktop'}
            backDestination={entry?.feedback ? t('Gallery') : undefined}
            backLabel={
              !isMobileLayout || compactAtRoot
                ? entry?.feedback
                  ? t('Back to the gallery')
                  : t('Back to projects')
                : compactNav.panel === 'photos'
                  ? t('Back to all photos')
                  : t('Back to photos')
            }
            onLogout={
              canDo('server')
                ? () => {
                    logout().catch(({ message }: Error) =>
                      setNotice({
                        message: t('Could not log out. {message}', { message }),
                        failed: true,
                      })
                    )
                  }
                : undefined
            }
          />
        )}
        {developing && developing.all > 1 ? (
          <div className="safe-x shrink-0 border-b border-border bg-surface">
            <div className="space-y-1 px-4 py-2">
              <progress
                aria-label={t('Film development')}
                value={developing.done}
                max={developing.all}
              />
              <p role="status" className="text-footnote tabular-nums text-text-muted">
                {t('Developing {done} of {all}…', { done: developing.done, all: developing.all })}
              </p>
            </div>
          </div>
        ) : null}
        {notice ? (
          <NoticeBar
            notice={notice}
            onClose={closeNotice}
            // Only while nothing else was done, which undo would take back instead.
            onUndo={notice.step && notice.step === history.last ? history.undo : undefined}
            second={notice.retry ? { label: t('Try again'), onSelect: notice.retry } : undefined}
          />
        ) : null}
        {needsFeedback && feedbackError ? (
          <LoadFailed
            className="m-2 shrink-0"
            onRetry={retryFeedback}
            busy={feedback.isFetching || galleries.isFetching}
          >
            {feedback.data
              ? t('Client feedback may be out of date. The last results are still shown.')
              : t('Client feedback unavailable')}
          </LoadFailed>
        ) : null}
        {awaitingPhoto &&
        photosComplete &&
        !pendingFeedback &&
        !feedbackError &&
        !positions.has(awaitingPhoto) ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1 text-footnote">
            <p role="status">
              {photoById.positions.has(awaitingPhoto)
                ? t('The requested photo is hidden by the filters.')
                : t('The requested photo is no longer in this project.')}
            </p>
            {photoById.positions.has(awaitingPhoto) ? (
              <button
                type="button"
                className="btn btn--plain btn--compact"
                onClick={() => {
                  resetFilters()
                  setHideRejected(false)
                }}
              >
                {t('Clear filters and open photo')}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn--plain btn--compact"
              onClick={() => setAwaitingPhoto(undefined)}
            >
              {t('Close')}
            </button>
          </div>
        ) : null}
        {held && !pendingFeedback ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1 text-footnote">
            <p role="status">{t('This photo no longer matches the filter.')}</p>
            {!results.length && clientFilter.comment === 'open' && !legacy ? (
              <button
                type="button"
                className="btn btn--plain btn--compact"
                onClick={() => setClientFilter({ ...clientFilter, comment: 'done' })}
              >
                {t('Show completed requests')}
              </button>
            ) : null}
            {results.length ? (
              <button
                type="button"
                className="btn btn--plain btn--compact"
                onClick={() => goTo(current + 1 < visible.length ? current + 1 : 0)}
              >
                {t('Next match')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--plain btn--compact"
                onClick={() => (isMobileLayout ? selectMobilePanel('photos') : setView('grid'))}
              >
                {t('Back to photos')}
              </button>
            )}
          </div>
        ) : null}
        {photosWait ? <ProcessingNotice /> : null}
        {photosComplete || photosMissing ? null : (
          <LoadingNotice loaded={photos.length} total={projectDetail?.asset_count} />
        )}
        {photosMissing && photos.length ? (
          <LoadFailed onRetry={refreshAssets} className="m-2 shrink-0">
            {photosComplete
              ? t('You see the project as you left it. What is new could not be loaded yet.')
              : t('Older photos could not be loaded.')}
          </LoadFailed>
        ) : null}

        {isMobileLayout ? (
          <div className={`safe-x flex min-h-0 flex-1 ${isShortLayout ? '' : 'flex-col'}`}>
            {isShortLayout ? mobileNav : null}
            <main className="min-h-0 min-w-0 flex-1 overflow-hidden bg-surface">
              {activeMobilePanel === 'project' ? (
                <div className="h-full overflow-y-auto">
                  <Sidebar
                    dateTree={dateTree}
                    photosLoading={!photosComplete}
                    projectOverview={projectOverview}
                    onReloadProject={projectError ? () => void reloadProject() : undefined}
                    onRenameProject={handleRename}
                    renamePending={renameMutation.isPending}
                    renameError={renameErrorMessage}
                    onProjectOverviewChange={handleProjectInfoChange}
                    projectOverviewPending={projectInfoMutation.isPending}
                    projectOverviewError={projectInfoErrorMessage}
                    drafts={drafts}
                    onSelectDate={handleDateSelect}
                    selectedDateKey={selectedDateKey}
                    collapsed={false}
                    onCollapse={() => {}}
                    onExpand={() => {}}
                    mode="mobile"
                  />
                </div>
              ) : photoPanel ? (
                <div className={`flex h-full ${isShortLayout ? '' : 'flex-col'}`}>
                  <div className={isShortLayout ? 'min-w-0 flex-1' : 'h-[42%] flex-shrink-0'}>
                    {renderDetailView(false)}
                  </div>
                  <div
                    className={
                      isShortLayout
                        ? 'w-[min(46%,380px)] flex-shrink-0 border-l border-border'
                        : 'min-h-0 flex-1 border-t border-border'
                    }
                  >
                    {renderMobileInspector(photoPanel)}
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col">
                  {view === 'grid' && !isShortLayout ? (
                    <ActiveFilters
                      triggerRef={filterButton}
                      filters={currentFilters}
                      summary={filterSummary}
                      onClear={resetFilters}
                      className="mx-2 mt-2"
                    />
                  ) : null}
                  {view === 'grid' ? (
                    <>
                      <MobileGridToolbar
                        sort={<SortSelect finder={finder} compact />}
                        count={
                          // Below, the page says why there is none.
                          pendingFeedback || finder.meaning.unanswered || (photosMissing && !hasAny)
                            ? null
                            : visible.length - missingCount
                        }
                        missing={missingLabel}
                        complete={photosComplete}
                        soFar={soFar}
                        hiddenRejects={hiddenRejects}
                        onShowRejects={showRejects}
                        selecting={selectionBarShown}
                        selectedCount={actionCount}
                        onToggleSelecting={toggleSelecting}
                        onSelectAll={selectAll}
                        onCompare={selectionBarShown ? compareSelected : undefined}
                        filters={
                          <PhoneFilters
                            triggerRef={filterButton}
                            controls={filterControls}
                            count={currentFilters.length}
                            onReset={resetFilters}
                          />
                        }
                      />
                      <SortProblem finder={finder} />
                    </>
                  ) : null}
                  <div ref={setContentRef} className="min-h-0 min-w-0 flex-1 overflow-hidden">
                    {photosWorkspaceContent}
                  </div>
                  {(view === 'detail' && !photoOnly) || selectionBarShown ? cullingBar : null}
                </div>
              )}
            </main>
            {isShortLayout ? null : mobileNav}
          </div>
        ) : (
          <main
            className="flex-1 min-h-0 grid overflow-hidden"
            style={{
              gridTemplateColumns: photoOnly
                ? 'minmax(0,1fr)'
                : `${effectiveLeftWidth}px ${HANDLE_WIDTH}px minmax(0,1fr) ${HANDLE_WIDTH}px ${effectiveRightWidth}px`,
            }}
          >
            {photoOnly ? null : (
              <Sidebar
                dateTree={dateTree}
                photosLoading={!photosComplete}
                projectOverview={projectOverview}
                onReloadProject={projectError ? () => void reloadProject() : undefined}
                onRenameProject={handleRename}
                renamePending={renameMutation.isPending}
                renameError={renameErrorMessage}
                onProjectOverviewChange={handleProjectInfoChange}
                projectOverviewPending={projectInfoMutation.isPending}
                projectOverviewError={projectInfoErrorMessage}
                drafts={drafts}
                onSelectDate={handleDateSelect}
                selectedDateKey={selectedDateKey}
                collapsed={leftPanelCollapsed}
                onCollapse={() => setLeftPanelCollapsed(true)}
                onExpand={() => setLeftPanelCollapsed(false)}
              />
            )}

            {photoOnly ? null : (
              <button
                type="button"
                role="separator"
                aria-orientation="vertical"
                aria-valuemin={LEFT_COLLAPSED_WIDTH}
                aria-valuemax={LEFT_MAX_WIDTH}
                aria-valuenow={leftPanelCollapsed ? LEFT_COLLAPSED_WIDTH : leftPanelWidth}
                aria-valuetext={
                  leftPanelCollapsed
                    ? t('Collapsed')
                    : t('{width} pixels', { width: Math.round(leftPanelWidth) })
                }
                aria-label={t('Resize Project Overview panel')}
                tabIndex={0}
                className="panel-resizer"
                onPointerDown={handleLeftHandlePointerDown}
                onKeyDown={(event) => handlePanelKeyDown('left', event)}
                onDoubleClick={() => setLeftPanelCollapsed(!leftPanelCollapsed)}
              />
            )}

            <div ref={setContentRef} className="relative flex min-h-0 min-w-0 flex-col bg-surface">
              {photoOnly ? null : (
                <div inert={cropping} className={`shrink-0 ${cropping ? 'opacity-40' : ''}`}>
                  <ActiveFilters
                    triggerRef={filterButton}
                    filters={currentFilters}
                    summary={filterSummary}
                    onClear={resetFilters}
                    className="m-3"
                  />
                </div>
              )}
              {hasAny && view === 'grid' ? (
                <>
                  <div className="flex items-center justify-between gap-2 px-3 pt-1 text-footnote text-text-muted">
                    <p className="flex items-center gap-1.5">
                      {pendingFeedback || finder.meaning.unanswered
                        ? null
                        : countLabel(visible.length - missingCount) + soFar + missingLabel}
                      {hiddenRejects && !finder.meaning.unanswered ? (
                        <>
                          {' · '}
                          <HiddenRejects count={hiddenRejects} onShow={showRejects} />
                        </>
                      ) : null}
                    </p>
                    {/* Left of the order, so that nothing moves when it comes. */}
                    <div className="flex items-center gap-1">
                      {compareSelected ? (
                        <button
                          type="button"
                          onClick={compareSelected}
                          title={t('Compare the selected photos (Shift + C)')}
                          className="btn btn--plain btn--compact lg:h-8 lg:min-h-0"
                        >
                          {t('Compare')}
                        </button>
                      ) : null}
                      <SortSelect finder={finder} />
                    </div>
                  </div>
                  <SortProblem finder={finder} />
                </>
              ) : null}
              <div className="flex-1 min-h-0 min-w-0 overflow-hidden">{photosWorkspaceContent}</div>
              {/* If the panel does not show the edits, nobody could confirm the crop there. */}
              {cropping && !cropsInPanel ? cropControls : null}
              {hasAny && !photoOnly && (!cropping || cropsInPanel) ? (
                // While somebody crops, it only keeps its room, so that the photo does not move.
                <div inert={cropping} className={`shrink-0 ${cropping ? 'opacity-40' : ''}`}>
                  {cullingBar}
                </div>
              ) : null}
            </div>

            {photoOnly ? null : (
              <button
                type="button"
                role="separator"
                aria-orientation="vertical"
                aria-valuemin={RIGHT_COLLAPSED_WIDTH}
                aria-valuemax={RIGHT_MAX_WIDTH}
                aria-valuenow={rightPanelCollapsed ? RIGHT_COLLAPSED_WIDTH : rightPanelWidth}
                aria-valuetext={
                  rightPanelCollapsed
                    ? t('Collapsed')
                    : t('{width} pixels', { width: Math.round(rightPanelWidth) })
                }
                aria-label={t('Resize photo panel')}
                tabIndex={0}
                className="panel-resizer"
                onPointerDown={handleRightHandlePointerDown}
                onKeyDown={(event) => handlePanelKeyDown('right', event)}
                onDoubleClick={() => setRightPanelCollapsed(!rightPanelCollapsed)}
              />
            )}

            {photoOnly ? null : (
              <PhotoPanel
                requests={requests}
                collapsed={rightPanelCollapsed}
                onCollapse={() => setRightPanelCollapsed(true)}
                onExpand={() => setRightPanelCollapsed(false)}
                hasSelection={Boolean(currentPhoto)}
                selectionCount={selectedPhotoIds.size}
                photoId={currentAssetId}
                projectId={projectId}
                onUseAdjustments={applyAdjustmentsOf}
                onChangeDate={changeOpenDate}
                onChangePlace={changeOpenPlace}
                facts={photoFacts}
                description={currentAssetDetail?.description}
                suggestion={currentPhoto ? suggestions[currentPhoto.id] : null}
                about={aboutPhoto}
                metadataSummary={metadataSummary}
                metadataRows={metadataRows}
                warnings={photoWarnings}
                metadataLoading={metadataLoading}
                metadataError={metadataErrorMessage}
                quickFixControls={{
                  ...quickFixControls,
                  ...histogramControls,
                  onCopyEdits: canCopyEdits ? copyEdits : undefined,
                  onPasteEdits: paste,
                }}
                onChangeFilmData={changeOpenFilmData}
                activeTab={activeInspectorTab}
                onActiveTabChange={setActiveInspectorTab}
                onLiveQuickFixChange={handleLiveQuickFixChange}
              />
            )}
          </main>
        )}

        {menuAt && selectedPhotos.length ? (
          <PhotoMenu
            place={menuAt}
            photos={selectedPhotos}
            onRate={(patch) => applyInteraction(selectedPhotoIds, patch)}
            actions={{
              onOpen: view === 'grid' ? () => setView('detail') : undefined,
              onEdit: onlyVideos ? undefined : editPhoto,
              onInfo: showInfo,
              onPhotoOnly: photoShown ? () => setPhotoOnly((only) => !only) : undefined,
              photoOnly: photoOnlyWanted,
              onCopyEdits: canCopyEdits ? copyEdits : undefined,
              onPasteEdits: onlyVideos ? undefined : paste,
              onPasteChosen: onlyVideos ? undefined : choosePaste,
              onTurn: onlyVideos ? undefined : turnChosen,
              turnInEditor,
              onCompare: compareSelected,
              stack: stackActions,
              onChangeDate: canChangeDetails ? () => askForDate(selectedPhotos) : undefined,
              onChangePlace: canChangeDetails ? () => askForPlace(selectedPhotos) : undefined,
              onToggleSource: toggleSource,
              onNotFromPhone: denySource,
              onChangeKind: askForKind,
              fromPhone: allFromPhone,
              onChangeTexts: canChangeDetails ? () => askForTexts(selectedPhotos) : undefined,
              onChangeFilmData:
                analogTools && canChangeDetails ? () => askForFilmData(selectedPhotos) : undefined,
              onExport: () => setExportDialogOpen(true),
              onCompose: photoActions.onCompose,
              onToProject: askForProject,
              onRemove: removeChosen,
            }}
            onClose={closeMenu}
          />
        ) : null}
        {phoneRuleOpen && id && backup?.rules ? (
          <RuleDialog
            status={backup}
            rule={backup.rules.find(({ project }) => project === id)}
            project={{ id, title: projectName }}
            onClose={() => setPhoneRuleOpen(false)}
            onSaved={() =>
              setNotice({ message: t('The backup now puts these photos into this project.') })
            }
          />
        ) : null}
        {toProject && id ? (
          <ToProjectDialog
            count={toProject.count}
            sourceId={id}
            sourceName={projectName}
            create={toProject.create}
            canMove={Boolean(removeChosen)}
            onSend={sendToProject}
            onOpenProject={(project) => {
              setToProject(null)
              navigate(`/projects/${project.id}`)
            }}
            onClose={() => {
              setToProject(null)
              if (movedNotice.current) setNotice(movedNotice.current)
              movedNotice.current = null
            }}
          />
        ) : null}
        {importOpen && id ? (
          <ErrorBoundary
            fallback={
              <ModalShell
                title={t('Import photos into this project')}
                onClose={() => setImportOpen(false)}
              >
                <p className="text-sm">
                  {t('Something went wrong. Please close this and try again.')}
                </p>
              </ModalShell>
            }
          >
            <ImportDialog
              projectId={id}
              projectName={projectName}
              onClose={() => setImportOpen(false)}
              onFiles={(files) => {
                startImport(files, queryClient, id)
                setImportOpen(false)
              }}
              onAdded={() => {
                setImportOpen(false)
                void refreshAssets(true)
                void queryClient.invalidateQueries({
                  predicate: ({ queryKey }) => String(queryKey[0]).startsWith('imagehub-'),
                })
              }}
            />
          </ErrorBoundary>
        ) : null}
        {pasting && copiedEdits ? (
          <PasteEditsDialog
            count={pasting.length}
            groups={groupsToCopy(copiedEdits.state)}
            onPaste={pasteChosen}
            onClose={() => setPasting(null)}
          />
        ) : null}
        {readingChart ? (
          <ChartDialog
            photo={readingChart}
            // Without edits, as the corners belong to the whole photo.
            src={readingChart.previewSrc ?? readingChart.thumbSrc ?? ''}
            selectionCount={selectedRawIds.includes(readingChart.id) ? selectedRawIds.length : 1}
            onApply={applyChart}
            onClose={() => setReadingChart(null)}
          />
        ) : null}
        {dating ? (
          <PhotoDateDialog
            count={dating.length}
            takenAt={dating.find((photo) => photo.capturedAt)?.capturedAt}
            onChange={(change) =>
              changeDates(
                dating.map((photo) => photo.id),
                change
              )
            }
            onClose={() => setDating(null)}
          />
        ) : null}
        {sorting ? (
          <PhotoKindDialog
            count={sorting.length}
            kinds={sorting.map((photo) => photo.kind)}
            onChange={(kind) =>
              changeKind(
                sorting.flatMap(({ id, pairedAssetId, isStacked }) =>
                  isStacked && pairedAssetId ? [id, pairedAssetId] : [id]
                ),
                kind,
                sorting.length
              )
            }
            onClose={() => setSorting(null)}
          />
        ) : null}
        {placing ? (
          <PhotoPlaceDialog
            photoIds={placing.map((photo) => photo.id)}
            takenAt={placing.find((photo) => photo.capturedAt)?.capturedAt}
            onChange={(change) =>
              changePlaces(
                placing.map((photo) => photo.id),
                change
              )
            }
            onClose={() => setPlacing(null)}
          />
        ) : null}
        {writing ? (
          <PhotoTextsDialog
            photoIds={writing}
            onChange={(change) => changeTexts(writing, change)}
            onClose={() => setWriting(null)}
          />
        ) : null}
        {filmDataOf ? (
          <FilmDataDialog
            photoIds={filmDataOf}
            onChange={(change) => changeFilm(filmDataOf, change)}
            onClose={() => setFilmDataOf(null)}
          />
        ) : null}
        {comparedPhotos.length > 1 ? (
          <CompareDialog
            photos={comparedPhotos}
            adjustments={projectEdits}
            onChange={(photoId, patch) => applyInteraction(new Set([photoId]), patch)}
            onRemove={(photoId) => {
              const others = comparedPhotos.flatMap((photo) =>
                photo.id === photoId ? [] : photo.id
              )
              if (others.length > 1) showComparison(others, true)
              else navigate(-1)
            }}
            onClose={() => navigate(-1)}
          />
        ) : null}
        {slideshow && slides.length ? (
          <Slideshow
            photos={slides}
            complete={Boolean(slideshow.ids) || photosComplete}
            startId={slideshow.ids || held ? undefined : visible[current]?.id}
            adjustments={projectEdits}
            onClose={() => navigate(-1)}
          />
        ) : null}
        {generalSettingsOpen ? <SettingsDialog onClose={closeGeneralSettings} /> : null}
        <ExportDialog
          isOpen={exportDialogOpen}
          photos={actedOn}
          pictureOf={(photoId) => {
            const photo = photoById.get(photoId)
            return photo ? <StripImage photo={photo} state={projectEdits.get(photoId)} /> : null
          }}
          everything={actionCount === 0}
          incomplete={actionCount === 0 && !photosComplete}
          projectId={projectId ?? null}
          onSocialImage={
            // Without a selection, the export takes all photos, and this only the open one.
            actionCount > 0 && hasSocialPhoto
              ? () => {
                  setExportDialogOpen(false)
                  setSocialExportOpen(true)
                }
              : undefined
          }
          onClose={() => setExportDialogOpen(false)}
          onDevice={(settings, options) => exportOnDevice(actedOn, projectEdits, settings, options)}
        />
        {merging && projectId ? (
          <MergeDialog
            {...merging}
            projectId={projectId}
            onMerged={(photoId) => {
              setMerging(null)
              void queryClient.invalidateQueries({ queryKey: ['photo-stacks', projectId] })
              void refreshAssets().then(() => stayWith(photoId))
              setNotice({ message: t('The new photo is being made. It takes a moment.') })
            }}
            onClose={() => setMerging(null)}
          />
        ) : null}
        {sharing ? (
          <ShareGalleryDialog
            photoIds={onServer(sharedPhotos).map(({ id }) => id)}
            leftOut={leftOutOf(sharedPhotos)}
            projectId={projectId ?? null}
            title={projectName}
            onClose={() => setSharing(false)}
          />
        ) : null}
        {printing ? (
          <PrintDialog
            photos={onServer(actedOn)}
            leftOut={leftOutOf(actedOn)}
            projectId={projectId ?? null}
            onClose={() => setPrinting(false)}
          />
        ) : null}
        {composing ? (
          <NewCreationDialog
            photos={composing}
            leftOut={leftOutOf(composedPhotos)}
            projectId={projectId ?? null}
            title={projectName}
            onClose={() => setComposing(null)}
          />
        ) : null}
        {socialExportOpen && socialPhotos.length ? (
          <SocialMediaExportModal
            photos={socialPhotos}
            adjustments={projectEdits}
            onClose={() => setSocialExportOpen(false)}
          />
        ) : null}
      </div>
    </WorkspaceContexts>
  )
}

const NO_SUGGESTIONS: Suggestions = {}

/** Brush strokes, geometry and repair offsets travel with the edits. Stored images do not. */
function possibleEdits(photo: Photo | undefined, own: QuickFixState, next: QuickFixState) {
  if (!photo?.onPhone) return next
  if (!canEditOnPhone()) return own
  if (
    next.layers.some((layer) => layer.mask.some((part) => part.type === 'image')) ||
    next.retouch.some((step) => step.type === 'patch')
  )
    return { ...next, layers: own.layers, retouch: own.retouch }
  return next
}

const inferTypeFromName = (name: string): ImgType =>
  isRawFile(name) ? 'RAW' : isVideoFile(name) ? 'VIDEO' : 'JPEG'

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  if (value < min) return min
  if (value > max) return max
  return value
}
