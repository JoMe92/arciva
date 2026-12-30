import FilterDialog from '../../components/FilterDialog'
import ThumbnailSize from '../../components/ThumbnailSize'
import Loading from '../../components/Loading'
import ViewSegments from '../../components/ViewSegments'
import { useTellAgent } from '../agent/agentStore'
import { usePageFrom } from '../agent/agentSize'
import AnalysisPaused from '../ai/AnalysisPaused'
import MeaningSearchBar from '../ai/MeaningSearchBar'
import { AiMark } from '../ai/AiMark'
import { acceptedMessage } from '../ai/suggestions'
import { useAi } from '../ai/useAi'
import MeaningSearchState from '../ai/MeaningSearchState'
import { useAnalogTools } from '../auth/useAnalogTools'
import { useMeaningSearch } from '../ai/useMeaningSearch'
import { acceptRatings, takeBackRatings } from '../../shared/api/ai'
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  FIRST_LIBRARY_PHOTOS,
  libraryStartPath,
  fetchImageHubProjects,
  fetchImageHubAssets,
  fetchCompactPhotos,
  fetchImageHubFacets,
  turnLibraryPhotos,
  type FetchImageHubAssetsParams,
  type ImageHubAssetsPage,
  type ImageHubProject,
  type MapArea,
  type Quarters,
} from '../../shared/api/hub'
import type { ColorLabelValue } from '../../shared/api/assets'
import CollageIcon from '../../shared/icons/CollageIcon'
import LinkIcon from '../../shared/icons/LinkIcon'
import NewCreationDialog, { type ChosenPhoto } from '../creations/NewCreationDialog'
import { formatDay } from '../galleries/GalleryFields'
import { ShareGalleryDialog } from '../galleries/ShareGalleryDialog'
import FilmIcon from '../../shared/icons/FilmIcon'
import MapIcon from '../../shared/icons/MapIcon'
import { fetchAlbums } from '../../shared/api/smartAlbums'
import { fetchSubjects } from '../../shared/api/things'
import { SUBJECTS_KEY } from '../things/keys'
import { shownFilters } from '../things/shownFilters'
import type { PhotoOrder } from '../../shared/api/assets'
import SortSelect from '../workspace/components/SortSelect'
import SmartAlbums, { AlbumNameForm } from './components/SmartAlbums'
import type { HubBrowserTab, HubFilterState, HubTile, HubViewMode, VirtualMetrics } from './types'
import type { ImgType } from '../workspace/types'
import {
  ALBUMS_KEY,
  buildFilters,
  filtersOfAlbum,
  sameFilters,
  countLabel,
  knownCountLabel,
  createDefaultFilters,
  countOnPhone,
  groupLibraryPages,
  tilePositions,
  photoDate,
  hasLatestEdits,
  photosNotInProject,
  withoutAssets,
  withPhotoId,
  withPhotoIds,
  withProject,
  withTurned,
} from './utils'
import { projectVersions } from './projectVersions'
import { isUnknown, knownTile, unpackPhotos, useIsMissed, useKnownTile } from './lightPhotos'
import { selectedInOrder } from '../../shared/selectedInOrder'
import { usePhotoPlace } from '../../shared/photoPlaces'
import { useDebouncedValue } from './hooks'
import { refreshLibrary } from './libraryUpdates'
import { useLibraryFeedback } from './LibraryFeedback'
import { useLibraryWindows, windowTiles } from './libraryWindows'
import ProjectList from './components/ProjectList'
import DateTree from './components/DateTree'
import FolderTree from './components/FolderTree'
import VirtualizedAssetGrid from './components/VirtualizedAssetGrid'
import { useMayLoad } from '../../shared/hooks/useFastScroll'
import { useHomeWaiting } from '../../shared/hooks/useHomeWaiting'
import AssetTile from './components/AssetTile'
import type { ProjectApiResponse } from '../../shared/api/projects'
import ActionBar, { type BarAction } from '../../components/ActionBar'
import { MoreIcon, OverflowMenu } from '../../components/OverflowMenu'
import NoticeBar from '../../components/NoticeBar'
import NoResults from '../../components/NoResults'
import EmptyState from '../../components/EmptyState'
import ImportProgress from './components/ImportProgress'
import { useImporting } from './importPhotos'
import { useServerQueue } from './importProgress'
import SwitchHint from '../moving/SwitchHint'
import LibraryIcon from '../../shared/icons/LibraryIcon'
import TurnIcon from '../../components/TurnIcon'
import UprightIcon from '../../components/UprightIcon'
import TrashIcon from '../../shared/icons/TrashIcon'
import { moveToTrash, removeFromProject, restoreFromTrash } from '../../shared/api/trash'
import AddToProjectDialog from './components/AddToProjectDialog'
import PhotoDetailsDialog from './components/PhotoDetailsDialog'
import PhotoViewer from './components/PhotoViewer'
import PhonePhotoDialog from './components/PhonePhotoDialog'
import { isNative, needsServer } from '../../shared/native'
import { NoPhotosYet } from '../phone/PhoneAccess'
import SavingRow from '../phone/SavingRow'
import { usePhotosHere } from '../phone/usePhotosHere'
import { useHoldsBack } from '../../shared/mobileData'
import { usePhonePhotos, withPhonePhotos } from './phonePhotos'
import { suggestsDiscard, useKeepInLibrary } from './discardPhotos'
import DiscardFilter from './components/DiscardFilter'
import type { PhonePhoto } from '../../shared/phone'
import ExportDialog from '../workspace/ExportDialog'
import { withBase } from '../../shared/api/base'
import ContextMenu from '../../components/ContextMenu'
import type { MenuItem } from '../../components/MenuEntries'
import { menuPlace, type MenuPlace } from '../../components/menuPlace'
import { usePageMenu } from '../../components/pageMenu'
import { useBack } from '../../shared/back'
import { useShortcuts } from '../../shared/hooks/useShortcuts'
import { useSteady } from '../../shared/hooks/useSteady'
import {
  CalendarIcon,
  CheckIcon,
  ImportIcon,
  PreviewIcon,
  LabelIcon,
  LayoutListIcon,
  ChevronRightIcon,
  ExportIcon,
  FilterIcon,
  FolderPlusIcon,
} from '../workspace/components/icons'
import { useEditShortcuts } from '../workspace/components/CompareButton'
import { usePhotoDates } from '../../shared/hooks/usePhotoDates'
import { usePhotoPlaces } from '../../shared/hooks/usePhotoPlaces'
import { usePhotoTexts } from '../../shared/hooks/usePhotoTexts'
import { useFilmData } from '../../shared/hooks/useFilmData'
import PhotoDateDialog from '../../components/modals/PhotoDateDialog'
import PhotoPlaceDialog from '../../components/modals/PhotoPlaceDialog'
import PhotoTextsDialog from '../../components/modals/PhotoTextsDialog'
import FilmDataDialog from '../../components/modals/FilmDataDialog'
import { useTurnPhotos } from '../workspace/useTurnPhotos'
import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { useNewerAnswer } from '../../shared/hooks/useNewerAnswer'
import { useKeptView } from '../../shared/hooks/useKeptView'
import { newPlace, type GridPlace } from '../../shared/gridPlace'
import { ratingLabel } from '../../shared/ratingLabel'
import ActiveFilters, {
  clearAndFocus,
  ClearFiltersButton,
  type ActiveFilter,
} from '../../components/ActiveFilters'
import { useThumbSize } from '../../shared/thumbSize'
import { formatDate, formatMonthYear, formatNumber } from '../../shared/format'
import { nameDate, scaleBelow, scaleOf } from '../../shared/dateScale'
import { LOCALE } from '../../shared/language'
import { count as countOf, t } from '../../shared/i18n'
import { colorName } from '../../shared/colorName'
import { rememberedFilters, rememberSource, type SourceFilter } from '../../shared/sourceFilter'
import { useServerCan } from '../../shared/hooks/useServerCan'
import { useKnownSource } from '../../shared/hooks/useSourceFilter'
import { usePhotoSource } from '../../shared/hooks/usePhotoSource'
import { usePhotoKind } from '../../shared/hooks/usePhotoKind'
import PhotoKindDialog from '../../components/modals/PhotoKindDialog'
import { PhoneIcon } from '../../shared/icons/PhoneIcon'
import {
  canDo,
  onPhotoId,
  setRemoved,
  useLibraryOpen,
  type ServerAbility,
} from '../../shared/library'
import RemoveDialog, { type Removal } from '../phone/RemoveDialog'
import SourceSelect, { sourceLabelOf } from '../../components/SourceSelect'
import LoadFailed from '../../components/LoadFailed'

/** A function, as the choice can change while the app is open. */
const startPath = () => libraryStartPath(rememberedFilters())

/** The rest follows in larger steps once the first photos are shown. For each of them,
 * the server sorts the whole library. */
const NEXT_PAGE_SIZE = 5000
/** Marks the position from which on a longer list comes all at once, without details. */
const COMPACT = 'compact:'
/** The server changes no more photos with one request. */
const MOST_AT_ONCE = 20_000
const RETRY_AFTER_MS = 10_000
/** Tiles before the end at which the viewer asks for the next page. */
const LOAD_AHEAD = 5
/** Pictures that one tap loads with mobile data: about what is on the screen. */
const LOAD_AT_ONCE = 60
/** The place moves in steps, so that scrolling does not draw the page again and again. */
const SHOWN_STEP = 12

const SOURCES: { value: HubBrowserTab; label: string }[] = [
  { value: 'all', label: t('All') },
  { value: 'project', label: t('Projects') },
  { value: 'date', label: t('Dates') },
  ...(canDo('search') ? [{ value: 'folder' as const, label: t('Folders') }] : []),
]

const RATING_OPTIONS = [
  { label: t('All ratings'), value: 0 },
  ...[1, 2, 3, 4, 5].map((value) => ({ label: ratingLabel(value), value })),
]

const LABEL_OPTIONS: ColorLabelValue[] = ['None', 'Red', 'Yellow', 'Green', 'Blue', 'Purple']

type ListSource = Pick<
  FetchImageHubAssetsParams,
  'mode' | 'projectId' | 'year' | 'month' | 'day' | 'folder' | 'sort'
>

type DateSelection = { year?: number; month?: number; day?: number }

// The names and dates below the photos need this much room.
const MIN_TILE_WIDTH = 220
const FILTERS_ID = 'library-filters-dialog'

/** What the library shows, for coming back to it. */
type LibraryView = {
  tab: HubBrowserTab
  viewMode: HubViewMode
  gridSize: number
  search: string
  filters: HubFilterState
  selectedProjectId: string | null
  dateSelection: DateSelection
  folder?: string
  /** Undefined for the usual one of the source. */
  sort?: PhotoOrder
  place: GridPlace
}

const dayLabel = (day: string) => formatDate(`${day}T00:00`)

function dateLabel({ year, month, day }: DateSelection): string {
  if (!year) return t('All dates')
  if (!month) return String(year)
  const date = new Date(year, month - 1, day ?? 1)
  return day ? formatDate(date) : formatMonthYear(date)
}

type ImageHubBrowserProps = {
  /** `page` opens photos in the viewer, `select` picks them for a project. */
  mode: 'page' | 'select'
  /** One photo is wanted, so all of them cannot be selected. */
  single?: boolean
  /** Shown at first. The user can take this filter away like any other. */
  startWith?: ImgType
  selectedIds?: Set<string>
  /** Adds the tiles to the selection, or takes them out of it. */
  onSelect?: (tiles: HubTile[], selected: boolean) => void
  /** Called when tiles are loaded. A tile may have gained the second photo of its pair. */
  onTilesLoaded?: (tiles: HubTile[]) => void
  /** For what a server makes of the photos: those that only the phone has are left out. */
  serverOnly?: boolean
  /** Photos of this project cannot be selected again. */
  currentProjectId?: string | null
  /** While photos are picked on a phone, their actions replace the navigation. */
  onPickingChanged?: (picking: boolean) => void
  /** Offered while there are no photos at all. */
  onImport?: () => void
}

/** A tile of a long list, which loads the rest of its photo once it is on the screen. */
const LoadedTile = memo(function LoadedTile({
  tile,
  projectId,
  notAtHome,
  onPress,
  onPick,
  onMenu,
  ...props
}: Omit<React.ComponentProps<typeof AssetTile>, 'onClick' | 'onSelect' | 'onContextMenu'> & {
  projectId?: string
  /** One set for all tiles, as each one would ask the server for it again. */
  notAtHome?: ReadonlySet<string>
  onPress: (tile: HubTile, event: React.MouseEvent) => void
  /** Left out if a photo cannot be selected with the circle. */
  onPick?: (tile: HubTile, event: React.MouseEvent) => void
  onMenu: (tile: HubTile, event: React.MouseEvent) => void
}) {
  const known = useKnownTile(tile, { projectId, passing: !useMayLoad() })
  const goesHome = [tile.primary, tile.secondary].some(
    (photo) => photo && notAtHome?.has(photo.asset_id)
  )
  const { type, broken, preview_url } = known.primary
  const missed = useIsMissed(tile.primary)
  // Films are never kept, and without its details, a photo cannot be shown.
  const file = type === 'VIDEO' || missed ? null : (preview_url ?? undefined)
  const place = usePhotoPlace(tile.phone || broken ? undefined : file)
  return (
    <AssetTile
      {...props}
      tile={known}
      goesHome={goesHome}
      place={place}
      onClick={(event) => onPress(tile, event)}
      onSelect={onPick && ((event) => onPick(tile, event))}
      onContextMenu={(event) => onMenu(tile, event)}
    />
  )
})

/** What another page wants to see here. */
type AskedPhotos = {
  area?: MapArea
  subjects?: string[]
  alike?: string[]
  source?: SourceFilter
  aiDiscards?: boolean
  dateTo?: string
} | null

/** What most people want with selected photos. The rest is in the menu, as on a phone. */
const WIDE_ACTIONS = new Set(['ai', 'add', 'export', 'share-gallery', 'keep', 'trash'])
/** Where the filters that are set would have no room beside all of them. */
const FEWER_ACTIONS = new Set(['add', 'export'])
const BAR_BUTTON = 'btn btn--compact whitespace-nowrap px-3'

/** What a server has to do. The other actions work for photos that only the phone has. */
const NEEDS_SERVER: Partial<Record<string, ServerAbility>> = {
  ai: 'ai',
  export: 'server-export',
  left: 'turn',
  right: 'turn',
  upright: 'turn',
  compose: 'creations',
  'share-gallery': 'galleries',
  date: 'details',
  place: 'details',
  texts: 'details',
  'film-data': 'details',
  source: 'details',
  kind: 'details',
  keep: 'ai',
  trash: 'trash',
}

const isTurn = ({ key }: BarAction) => NEEDS_SERVER[key] === 'turn'

/** Whether a photo that only the phone has keeps the server from doing this. */
const offers = (key: string, onPhone: number) => {
  const ability = NEEDS_SERVER[key]
  return !ability || canDo(ability, { on_phone: onPhone > 0 })
}

const allFromPhone = (list: HubTile[]) => list.every(({ primary }) => primary.source === 'phone')
const someUnknown = (list: HubTile[]) => list.some(({ primary }) => primary.source === 'unknown')

export default function ImageHubBrowser({
  mode,
  single = false,
  startWith,
  selectedIds,
  onSelect,
  onTilesLoaded,
  serverOnly = false,
  currentProjectId,
  onPickingChanged,
  onImport,
}: ImageHubBrowserProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { ids: notAtHome } = useHomeWaiting()
  const importing = useImporting()
  const server = useServerQueue()
  const [kept, readViewRef] = useKeptView<LibraryView>(mode === 'page' ? 'library' : null)
  // The map asks for the photos of an area, and the page of a person for theirs, and not
  // for what the library showed before.
  const [asked] = useState(() => {
    const { area, subjects, alike, source, aiDiscards, dateTo } =
      (mode === 'page' && (location.state as AskedPhotos)) || {}
    return area || subjects || alike || source || aiDiscards
      ? { area, subjects, alike, source, aiDiscards, dateTo }
      : undefined
  })
  const last = asked ? undefined : kept
  const [tab, setTab] = useState<HubBrowserTab>(last?.tab ?? 'all')
  const [viewMode, setViewMode] = useState<HubViewMode>(last?.viewMode ?? 'grid')
  const [search, setSearch] = useState(last?.search ?? '')
  const [chosenFilters, setFilters] = useState<HubFilterState>(
    () =>
      last?.filters ?? {
        ...createDefaultFilters(),
        ...(startWith ? { types: new Set([startWith]) } : (asked ?? rememberedFilters())),
      }
  )
  const canSource = useServerCan('photo-source')
  const canDiscard = useServerCan('phone-ai')
  const knownSource = useKnownSource(chosenFilters.source)
  // An older server ignores these filters, and the page must not name them then.
  const filters = useMemo(
    () => ({
      ...chosenFilters,
      source: knownSource,
      ...(canDiscard === false && { aiDiscards: undefined }),
    }),
    [canDiscard, chosenFilters, knownSource]
  )
  const chooseSource = (source: SourceFilter) => {
    rememberSource(source)
    setFilters((prev) => ({ ...prev, source }))
  }
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    last?.selectedProjectId ?? null
  )
  const [dateSelection, setDateSelection] = useState<DateSelection>(last?.dateSelection ?? {})
  const [folder, setFolder] = useState<string | undefined>(last?.folder)
  const [sort, setSort] = useState<PhotoOrder | undefined>(last?.sort)
  const usualOrder: PhotoOrder = tab === 'project' ? 'added' : 'newest'
  const canSort = useServerCan('library-order')
  // An older server ignores the order, and the page must not name it then.
  const order = (canSort === false ? undefined : sort) ?? usualOrder
  const place = useRef<GridPlace>(last?.place ?? newPlace())
  const [sourceOpen, setSourceOpen] = useState(false)
  const [filtersAt, setFiltersAt] = useState<DOMRect | null>(null)
  const filtersOpen = filtersAt !== null
  const [gridSize, setGridSize] = useState(last?.gridSize ?? MIN_TILE_WIDTH)
  const showSize = usePageFrom(1280)
  const { compact, short } = useCompactLayout()
  const thumbSize = useThumbSize()
  const debouncedSearch = useDebouncedValue(search, 300)
  useEffect(() => {
    readViewRef.current = () => ({
      tab,
      viewMode,
      gridSize,
      search,
      filters,
      selectedProjectId,
      dateSelection,
      folder,
      sort,
      place: place.current,
    })
  })

  const projectQuery = useInfiniteQuery({
    queryKey: ['imagehub-projects'],
    initialPageParam: null as string | null,
    enabled: tab === 'project',
    queryFn: ({ pageParam }) => fetchImageHubProjects({ cursor: pageParam, sort: '-updated_at' }),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  })
  const projects = useMemo(
    () => projectQuery.data?.pages.flatMap((page) => page.projects) ?? [],
    [projectQuery.data]
  )
  const activeProject =
    projects.find((project) => project.project_id === selectedProjectId) ?? projects[0] ?? null
  const activeProjectId = activeProject?.project_id ?? null

  // Set below, as the search by meaning decides whether words are searched.
  const [noneFor, setNoneFor] = useState('')
  const meaning = useMeaningSearch(
    search,
    undefined,
    noneFor !== search.trim() || !noneFor,
    filters.source
  )
  const { photos: found, unanswered } = meaning
  const alike = filters.alike
  const listed = useMemo(
    () => (found && alike ? found.filter((id) => alike.includes(id)) : (found ?? alike)),
    [found, alike]
  )
  const filtersPayload = useMemo(
    () =>
      listed
        ? { ...buildFilters(filters, meaning.active ? '' : debouncedSearch), ids: listed }
        : buildFilters(filters, meaning.active ? '' : debouncedSearch),
    [filters, debouncedSearch, listed, meaning.active]
  )
  const source = useMemo((): ListSource => {
    const other = order === usualOrder ? {} : { sort: order }
    if (tab === 'project') return { mode: tab, projectId: activeProjectId ?? undefined, ...other }
    if (tab === 'date') return { mode: tab, ...dateSelection, ...other }
    if (tab === 'folder') return { mode: tab, folder, ...other }
    return { mode: tab, ...other }
  }, [tab, activeProjectId, dateSelection, folder, order, usualOrder])
  const change = (next: Partial<HubFilterState>) => setFilters((prev) => ({ ...prev, ...next }))
  const feedback = useLibraryFeedback(filters.feedback, change, filtersOpen, source.projectId)
  const displayProject = filters.feedback?.project ?? source.projectId
  const { data: facets } = useQuery({
    queryKey: ['imagehub-facets', filters.source],
    queryFn: () => fetchImageHubFacets({ source: filters.source }),
    placeholderData: keepPreviousData,
    enabled: filtersOpen || Boolean(filters.things?.length),
  })
  const { data: subjects } = useQuery({
    queryKey: SUBJECTS_KEY,
    queryFn: fetchSubjects,
    enabled: canDo('ai') && (filtersOpen || Boolean(filters.subjects?.length)),
  })
  // Words that are searched by their meaning, or by a photo, cannot be looked up again.
  const albumFilters = meaning.active || alike ? undefined : filtersPayload
  const [namingAlbum, setNamingAlbum] = useState(false)
  const albumQuery = useQuery({
    queryKey: ALBUMS_KEY,
    queryFn: fetchAlbums,
    enabled: canDo('search'),
  })
  const albums = albumQuery.data ?? []
  const activeAlbum = albumFilters
    ? albums.find((album) => sameFilters(album.filters, albumFilters))
    : undefined
  const holdsBack = useHoldsBack()
  const [onlyHere, setOnlyHere] = useState(false)
  const phonePhotos = usePhonePhotos()
  const libraryOpen = useLibraryOpen()
  const canJump =
    mode === 'page' &&
    tab === 'all' &&
    order === 'newest' &&
    !filtersPayload &&
    !meaning.active &&
    !currentProjectId &&
    !isNative() &&
    !libraryOpen &&
    !holdsBack &&
    !onlyHere &&
    !phonePhotos.length
  const assetQueryKey = [
    'imagehub-assets',
    source,
    // Without filters, this would be the list with all photos.
    unanswered ? 'unanswered' : filtersPayload,
    // The answer for a long list says which photos are in this project.
    ...(currentProjectId ? [currentProjectId] : []),
    ...(canJump ? ['windows'] : []),
  ]
  const listKey = JSON.stringify(assetQueryKey)

  const assetQuery = useInfiniteQuery({
    queryKey: assetQueryKey,
    initialPageParam: null as string | null,
    enabled: !feedback.blocked && !unanswered && (tab !== 'project' || !!activeProjectId),
    queryFn: async (context): Promise<ImageHubAssetsPage> => {
      const { pageParam } = context
      if (!pageParam?.startsWith(COMPACT)) {
        const page = await fetchImageHubAssets({
          ...source,
          limit: pageParam ? NEXT_PAGE_SIZE : FIRST_LIBRARY_PHOTOS,
          cursor: pageParam,
          filters: filtersPayload,
        })
        return canJump && !pageParam ? page : { ...page, window_revision: undefined }
      }
      const list = await fetchCompactPhotos(
        {
          ...source,
          cursor: pageParam.slice(COMPACT.length),
          filters: filtersPayload,
          memberOf: currentProjectId,
        },
        context.signal
      )
      const assets = await unpackPhotos(list, currentProjectId, context.signal)
      return { assets, total: list.total, server_missing: list.server_missing }
    },
    getNextPageParam: ({ next_cursor, total, window_revision }) =>
      window_revision
        ? undefined
        : next_cursor && total - Number(next_cursor) > NEXT_PAGE_SIZE
          ? COMPACT + next_cursor
          : (next_cursor ?? undefined),
    // LibraryUpdates handles changed photos. A reopened feedback album also needs
    // to see visits made while it was closed, which do not change the files.
    staleTime: filters.feedback ? 0 : Infinity,
  })
  const missingFeedback = Boolean(
    filters.feedback && (assetQuery.error as { status?: number } | null)?.status === 404
  )
  const pages = feedback.blocked || missingFeedback ? undefined : assetQuery.data?.pages
  const firstPage = pages?.[0]
  const loaded = useMemo(
    () => (firstPage?.window_revision && pages ? windowTiles(pages) : undefined),
    [pages, firstPage]
  )
  const library = useMemo(
    () => loaded ?? groupLibraryPages(pages ?? [], serverOnly),
    [pages, loaded, serverOnly]
  )
  const allTiles = library.tiles
  // Which photos have a picture on this phone, while no others may be loaded.
  const photosHere = usePhotosHere(holdsBack || onlyHere)
  const [tilesHere, onlyOnServer] = useMemo(() => {
    if (!photosHere) return [allTiles, undefined]
    const here = allTiles.filter(
      (tile) =>
        tile.primary.on_phone ||
        tile.primary.from_file ||
        (tile.isPaired
          ? tile.assetIds.some((id) => photosHere.ids.has(id))
          : photosHere.ids.has(tile.id))
    )
    return [here, allTiles.length - here.length]
  }, [allTiles, photosHere])
  const tiles = onlyHere ? tilesHere : allTiles
  const positions = useMemo(
    () => (tiles === library.tiles ? library.positions : tilePositions(tiles)),
    [library, tiles]
  )
  /** About the first photo on the screen. */
  const [firstShown, setFirstShown] = useState(0)
  const shownPictures = useMemo(
    () =>
      holdsBack
        ? tiles
            .slice(firstShown, firstShown + LOAD_AT_ONCE)
            .flatMap(({ primary }) => withBase(primary.thumb_url) ?? [])
        : [],
    [firstShown, holdsBack, tiles]
  )
  // Photos of the phone have none of what can be filtered, and only a date to be sorted by.
  const onlyFromPhone =
    filtersPayload?.source === 'phone' && Object.keys(filtersPayload).length === 1
  const mixed =
    mode === 'page' &&
    tab === 'all' &&
    order === 'newest' &&
    (!filtersPayload || onlyFromPhone) &&
    !meaning.active
  const timeline = useMemo(
    () =>
      mixed && assetQuery.data
        ? withPhonePhotos(tiles, phonePhotos, !assetQuery.hasNextPage)
        : tiles,
    [assetQuery.data, assetQuery.hasNextPage, mixed, phonePhotos, tiles]
  )
  const [phonePhoto, setPhonePhoto] = useState<PhonePhoto | null>(null)
  useEffect(() => {
    onTilesLoaded?.(tiles)
  }, [onTilesLoaded, tiles])
  const total = onlyHere ? tiles.length : (pages?.[0]?.total ?? 0) - library.leftOut
  const totalLabel = !unanswered
    ? // Nobody knows yet how many there are.
      assetQuery.isPending && !onlyHere
      ? ''
      : knownCountLabel(total, !onlyHere && assetQuery.data?.pages[0]?.server_missing)
    : meaning.pending
      ? t('Searching…')
      : t('No answer')
  const phoneLeftOut =
    !unanswered &&
    Boolean(assetQuery.data?.pages[0]?.phone_left_out || (libraryOpen && meaning.active))
  const words = debouncedSearch.trim()
  const none =
    Boolean(words && !meaning.active && assetQuery.data) &&
    !assetQuery.isPlaceholderData &&
    !assetQuery.isFetching &&
    !total
  if (none && noneFor !== words) setNoneFor(words)
  // Also while they wait for the network. A list of no project is not asked for at all.
  const loading =
    (assetQuery.isPending && assetQuery.fetchStatus !== 'idle') ||
    (tab === 'project' && projectQuery.isPending)

  const { isFetching, isFetchingNextPage, isError, fetchNextPage } = assetQuery
  const hasNextPage = !feedback.blocked && !missingFeedback && assetQuery.hasNextPage
  // What is chosen stands in the title, and is known at once. Otherwise the photos decide,
  // but only when all of them are there: those that are missing may be of another year.
  const dateScale = useMemo(() => {
    if (order !== 'newest' && order !== 'oldest') return 'monthAndYear'
    if (tab === 'date' && dateSelection.year) return scaleBelow(dateSelection)
    if (loaded) return scaleOf(firstPage?.dates ?? [], (date) => date)
    if (hasNextPage) return 'monthAndYear'
    return scaleOf(timeline, (tile) => photoDate(tile.primary))
  }, [order, tab, dateSelection, hasNextPage, timeline, loaded, firstPage])
  // The grid and the background both ask: the second one joins the running request.
  const fetchOlder = useCallback(
    () => void fetchNextPage({ cancelRefetch: false }),
    [fetchNextPage]
  )
  // With all photos loaded, the scroll bar covers the whole library.
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) fetchOlder()
  }, [fetchOlder, hasNextPage, isError, isFetching])
  // After an error, scrolling asks no more: only this timer and "Try again" do.
  const loadingStopped = isError && hasNextPage
  useEffect(() => {
    if (!loadingStopped || isFetching) return
    const timer = window.setTimeout(fetchOlder, RETRY_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [fetchOlder, isFetching, loadingStopped])
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) fetchOlder()
  }, [fetchOlder, hasNextPage, isError, isFetchingNextPage])

  const handleScrollMetrics = useCallback(
    ({ scrollTop, scrollHeight, clientHeight }: VirtualMetrics) => {
      if (scrollTop + 2 * clientHeight >= scrollHeight) loadMore()
      if (!holdsBack || !scrollHeight) return
      const first = (scrollTop / scrollHeight) * tiles.length
      setFirstShown(Math.floor(first / SHOWN_STEP) * SHOWN_STEP)
    },
    [holdsBack, loadMore, tiles.length]
  )
  // Few of the photos may be on this phone, and an empty grid never asks for more.
  useEffect(() => {
    if (onlyHere && tiles.length < LOAD_AT_ONCE) loadMore()
  }, [allTiles, loadMore, onlyHere, tiles.length])

  // The open photo is part of the history, so going back closes it.
  const openPhotoId =
    mode === 'page' ? (location.state as { photo?: string } | null)?.photo : undefined
  const openIndex = openPhotoId ? (positions.get(openPhotoId) ?? -1) : -1
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const windows = useLibraryWindows(listKey, firstPage, loaded, openPhotoId, place, picked)
  const tileAt = (index: number) => (loaded ? loaded.at(index) : tiles[index])
  const shownTile = openIndex >= 0 ? tileAt(openIndex) : undefined
  // Waiting phone photos can shift the grid independently of the viewer.
  const gridIndex = useMemo(
    () => (shownTile && timeline !== tiles ? timeline.indexOf(shownTile) : openIndex),
    [openIndex, shownTile, tiles, timeline]
  )
  const showPhoto = (tile: HubTile, replace = false) =>
    navigate(location.pathname + location.search, { state: { photo: tile.id }, replace })

  // Photos picked on the library page.
  const queryClient = useQueryClient()
  // Further pages may have begun after an old first page, so all are loaded again.
  useNewerAnswer(startPath(), () => {
    void queryClient.invalidateQueries({ queryKey: ['imagehub-assets'] })
  })
  const lastPickedRef = useRef<string | null>(null)
  const [notice, setNotice] = useState<{
    message: string
    /** Shown as "Undo" unless it has another label. */
    action?: () => void
    actionLabel?: string
    second?: { label: string; onSelect: () => void }
    failed?: boolean
  } | null>(null)
  const [adding, setAdding] = useState<HubTile[] | null>(null)
  // A photo of the phone can get another ID with its upload. What is open and picked follows.
  const followRef = useRef<((from: string, to: string) => void) | null>(null)
  useEffect(() => {
    followRef.current = (from, to) => {
      setPicked((prev) => {
        if (!prev?.has(from)) return prev
        const next = new Set(prev)
        next.delete(from)
        return next.add(to)
      })
      if (lastPickedRef.current === from) lastPickedRef.current = to
      const follow = (tile: HubTile) => withPhotoId(tile, from, to)
      setAdding((prev) => prev && prev.map(follow))
      queryClient.setQueriesData<InfiniteData<ImageHubAssetsPage>>(
        { queryKey: ['imagehub-assets'] },
        (data) => data && withPhotoIds(data, from, to)
      )
      if (openPhotoId === from)
        navigate(location.pathname + location.search, { state: { photo: to }, replace: true })
    }
  })
  useEffect(() => onPhotoId(({ from, to }) => followRef.current?.(from, to)), [])
  const closeNotice = useCallback(() => setNotice(null), [])
  const pickedTiles = useMemo(() => {
    if (!picked?.size) return []
    if (!loaded) return selectedInOrder(tiles, positions, picked).map(knownTile)
    const selected = tiles.filter((tile) => picked.has(tile.id))
    // After a refresh, never offer an action on just the loaded part.
    return selected.length === picked.size ? selected : []
  }, [picked, tiles, positions, loaded])
  const picking = picked !== null
  const openTile = useKnownTile(shownTile, { projectId: displayProject })
  const pickedIds = useMemo(() => pickedTiles.flatMap((tile) => tile.assetIds), [pickedTiles])
  useTellAgent(
    mode === 'page'
      ? {
          photo_id: shownTile?.primary.asset_id,
          selected: pickedIds,
          label: pickedTiles.length
            ? t('{value} selected', { value: countLabel(pickedTiles.length) })
            : openTile?.primary.original_filename || undefined,
        }
      : null
  )
  useEffect(() => onPickingChanged?.(picking), [onPickingChanged, picking])
  useBack(picking && mode === 'page', () => setPicked(null))
  const selectable = useMemo(
    () =>
      mode === 'select'
        ? tiles.filter((tile) => photosNotInProject(tile, currentProjectId).length)
        : tiles,
    [currentProjectId, mode, tiles]
  )
  const selectionFailed = useSteady(() => {
    setNotice({
      message: t('Could not verify the selection. Please select the photos again.'),
      failed: true,
    })
  })
  const clearMissingSelection = useSteady(() => {
    setPicked(null)
    selectionFailed()
  })
  useEffect(() => {
    if (windows.missingSelection) clearMissingSelection()
  }, [clearMissingSelection, windows.missingSelection])
  const selectRange = useSteady((from: number, to: number, all = false) => {
    const apply = (ids: string[]) => {
      lastPickedRef.current = ids[from < to ? ids.length - 1 : 0]
      setPicked((prev) => new Set(all ? ids : [...(prev ?? []), ...ids]))
    }
    if (!all && loaded && Math.abs(to - from) < tiles.length) {
      const ids = []
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
        const tile = loaded.at(i)
        if (!tile) break
        ids.push(tile.id)
      }
      if (ids.length === Math.abs(to - from) + 1) return apply(ids)
    }
    void windows.select(from, to, apply, selectionFailed)
  })
  const pickAll =
    selectable.length && !single
      ? () => {
          if (loaded) return selectRange(0, total - 1, true)
          // Those that are still loading would be missing, and nobody would know.
          if (hasNextPage)
            setNotice({
              message: t(
                '{loaded} of {total} are loaded. You can select all of them once the rest is there.',
                { loaded: formatNumber(tiles.length), total: countLabel(total) }
              ),
            })
          else if (mode === 'select') onSelect?.(selectable.map(knownTile), true)
          else setPicked(new Set(tiles.map((tile) => tile.id)))
        }
      : undefined
  const allSelected = useMemo(
    () =>
      mode === 'select' &&
      selectable.length > 0 &&
      selectable.every((tile) => selectedIds?.has(tile.id)),
    [mode, selectable, selectedIds]
  )

  const pick = (tile: HubTile, range: boolean) => {
    const anchor = lastPickedRef.current
    const from = range && anchor ? positions.get(anchor) : undefined
    const to = positions.get(tile.id)
    if (loaded && from !== undefined && to !== undefined) return selectRange(from, to)
    lastPickedRef.current = tile.id
    const between =
      from !== undefined && to !== undefined && tiles[from].id === anchor
        ? tiles.slice(Math.min(from, to), Math.max(from, to) + 1)
        : null
    if (mode === 'select') {
      if (between) {
        const added = between.filter((other) => photosNotInProject(other, currentProjectId).length)
        onSelect?.(added.map(knownTile), true)
      } else onSelect?.([knownTile(tile)], !selectedIds?.has(tile.id))
      return
    }
    setPicked((prev) => {
      const next = new Set(prev)
      if (between) {
        for (const other of between) next.add(other.id)
      } else if (!next.delete(tile.id)) next.add(tile.id)
      return next
    })
  }

  /** With the keyboard: the photo with the focus, or all on the way from another one. */
  const keyPick = (tile: HubTile, from?: HubTile) => {
    if (tile.phone || from?.phone) return
    const isPicked = (id: string) =>
      Boolean(mode === 'select' ? selectedIds?.has(id) : picked?.has(id))
    if (from && !isPicked(from.id)) pick(from, false)
    if (from) lastPickedRef.current = from.id
    pick(tile, Boolean(from))
  }

  const refreshAll = useCallback(
    (ids?: string[]) => void refreshLibrary(queryClient, ids),
    [queryClient]
  )

  const trashTiles = async (removed: HubTile[]) => {
    const ids = removed.flatMap((tile) => tile.assetIds)
    const before = picked
    // They disappear at once. A list that is still loading would bring them back.
    await queryClient.cancelQueries({ queryKey: ['imagehub-assets'] })
    queryClient.setQueriesData<InfiniteData<ImageHubAssetsPage>>(
      { queryKey: ['imagehub-assets'] },
      (data) => data && withoutAssets(data, new Set(ids))
    )
    setPicked(null)
    try {
      const { changed } = await moveToTrash(ids)
      setNotice(
        changed === ids.length
          ? {
              message: t('{value} moved to the trash.', { value: countLabel(ids.length) }),
              action: () => void undoTrash(ids),
            }
          : { message: t('The list changed. Check the library and trash.'), failed: true }
      )
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      // They come back, and so does what was selected, for another try.
      setPicked(before)
      setNotice({
        message: t('Could not move the photos to the trash. {reason}', { reason }).trim(),
        failed: true,
        action: () => void trashTiles(removed),
        actionLabel: t('Try again'),
      })
    }
    refreshAll(ids)
  }

  const undoTrash = async (ids: string[]) => {
    try {
      const { changed } = await restoreFromTrash(ids)
      if (changed !== ids.length)
        setNotice({ message: t('The list changed. Check the library and trash.'), failed: true })
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      setNotice({
        message: t('Could not restore the photos. {reason}', { reason }).trim(),
        failed: true,
      })
    }
    refreshAll(ids)
  }

  /** Undoes adding photos to a project. */
  const takeOut = async (project: ProjectApiResponse, assetIds: string[]) => {
    try {
      await removeFromProject(project.id, assetIds)
      setNotice({ message: t('The photos are no longer in {title}.', { title: project.title }) })
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      setNotice({
        message: t('Could not take the photos out again. {reason}', { reason }).trim(),
        failed: true,
      })
    }
    for (const key of ['imagehub-assets', 'imagehub-projects', 'projects', 'project'])
      void queryClient.invalidateQueries({ queryKey: [key] })
  }

  const showAdded = (project: ProjectApiResponse, assetIds: string[], newPairs: boolean) => {
    const ids = new Set(assetIds)
    queryClient.setQueriesData<InfiniteData<ImageHubAssetsPage>>(
      { queryKey: ['imagehub-assets'] },
      (data) => data && withProject(data, ids, project)
    )
    // Without new pairs, the photos shown have not changed. Loading all of them again
    // would be a waste.
    void queryClient.invalidateQueries({
      queryKey: ['imagehub-assets'],
      refetchType: newPairs ? 'active' : 'none',
    })
    void queryClient.invalidateQueries({ queryKey: ['imagehub-projects'] })
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
    const count = adding?.length ?? 0
    setNotice({
      message: t('{count} added to {title}.', { count: countLabel(count), title: project.title }),
      action: canDo('remove-from-project', {
        on_phone: adding?.some(({ primary }) => primary.on_phone),
      })
        ? () => void takeOut(project, assetIds)
        : undefined,
      second: { label: t('Open'), onSelect: () => navigate(`/projects/${project.id}`) },
    })
    setAdding(null)
    setPicked(null)
  }

  const leaveOpenPhoto = () => {
    const neighbour = tileAt(openIndex + 1) ?? tileAt(openIndex - 1)
    if (neighbour) showPhoto(neighbour, true)
    else navigate(-1)
  }
  // Without a server, there is no trash of Arciva, and a dialog asks where they are removed from.
  const alone = needsServer()
  const [removing, setRemoving] = useState<HubTile[] | null>(null)
  const removeTiles = (list: HubTile[]) => (alone ? setRemoving(list) : void trashTiles(list))
  const trashOpenPhoto = () => {
    if (alone) return setRemoving([shownTile!])
    leaveOpenPhoto()
    void trashTiles([shownTile!])
  }
  const bringBack = async (ids: string[]) => {
    try {
      await setRemoved(ids, false)
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      setNotice({
        message: t('Could not restore the photos. {reason}', { reason }).trim(),
        failed: true,
      })
    }
    refreshAll(ids)
  }
  const hasRemoved = ({ ids, fromPhone, message }: Removal) => {
    if (shownTile && shownTile.assetIds.some((id) => ids.includes(id))) leaveOpenPhoto()
    setRemoving(null)
    setPicked(null)
    // Only the gallery app can take them out of the trash of the phone.
    setNotice({ message, action: fromPhone ? undefined : () => void bringBack(ids) })
  }

  const turnBatch = useCallback(
    async (ids: string[], quarters: Quarters) => {
      const turned = await turnLibraryPhotos(ids, quarters)
      // A list that is still loading would bring the old pictures back.
      await queryClient.cancelQueries({ queryKey: ['imagehub-assets'] })
      queryClient.setQueriesData<InfiniteData<ImageHubAssetsPage>>(
        { queryKey: ['imagehub-assets'] },
        (data) => data && withTurned(data, turned)
      )
      return turned.map((photo) => photo.asset_id)
    },
    [queryClient]
  )
  const refreshAfterTurn = useCallback(() => {
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) =>
        /^(asset-detail|imagehub-projects|projects$)/.test(String(queryKey[0])),
    })
  }, [queryClient])
  const notifyStep = useCallback(
    ({
      message,
      failed,
      step,
    }: {
      message: string
      failed?: boolean
      step?: { undo: () => void }
    }) => setNotice({ message, failed, action: step?.undo }),
    []
  )
  const { turn, turnUpright } = useTurnPhotos({
    turnBatch,
    onFinished: refreshAfterTurn,
    notify: notifyStep,
  })
  const turnTiles = (turned: HubTile[], quarters: 1 | 3) =>
    turn(
      turned.flatMap((tile) => tile.assetIds),
      quarters,
      turned.length
    )

  const refreshAfterDates = useCallback(
    (ids: string[]) => {
      refreshAll(ids)
      // Years and months have numbers, which only the server knows.
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          queryKey[0] === 'imagehub-assets' && (queryKey[1] as { mode: string }).mode === 'date',
      })
    },
    [queryClient, refreshAll]
  )
  const [dating, setDating] = useState<HubTile[] | null>(null)
  const askForDate = (list: HubTile[]) => {
    // A message would cover the dialog.
    setNotice(null)
    setDating(list)
  }
  const changeDates = usePhotoDates({ refresh: refreshAfterDates, notify: notifyStep })
  const [placing, setPlacing] = useState<HubTile[] | null>(null)
  const askForPlace = (list: HubTile[]) => {
    setNotice(null)
    setPlacing(list)
  }
  const changePlaces = usePhotoPlaces({ refresh: refreshAll, notify: notifyStep })
  const changeSource = usePhotoSource({ refresh: refreshAll, notify: notifyStep })
  const canKinds = useServerCan('photo-kinds')
  const changeKind = usePhotoKind({ refresh: refreshAll, notify: notifyStep })
  const keepPhotos = useKeepInLibrary(notifyStep)
  const keepTiles = (kept: HubTile[]) => {
    setPicked(null)
    void keepPhotos(
      kept.flatMap((tile) => tile.assetIds),
      kept.length
    )
  }
  const keepOpenPhoto = () => {
    const kept = shownTile!
    // Only then it leaves the list, and with it the large view.
    if (filters.aiDiscards) leaveOpenPhoto()
    keepTiles([kept])
  }
  const [sorting, setSorting] = useState<HubTile[] | null>(null)
  const [writing, setWriting] = useState<string[] | null>(null)
  const askForTexts = (list: HubTile[]) => {
    setNotice(null)
    setWriting(list.map((tile) => tile.primary.asset_id))
  }
  const changeTexts = usePhotoTexts({ refresh: refreshAll, notify: notifyStep })
  const { analogTools } = useAnalogTools()
  const [filmDataOf, setFilmDataOf] = useState<string[] | null>(null)
  const askForFilmData = (list: HubTile[]) => {
    setNotice(null)
    setFilmDataOf(list.map((tile) => tile.primary.asset_id))
  }
  const changeFilm = useFilmData({ refresh: refreshAll, notify: notifyStep })

  const [exporting, setExporting] = useState<HubTile[] | null>(null)
  const [sharing, setSharing] = useState<string[] | null>(null)
  const [composing, setComposing] = useState<ChosenPhoto[] | null>(null)
  const askForExport = (list: HubTile[]) => {
    setNotice(null)
    setExporting(list)
  }
  const [detailsShown, setDetailsShown] = useState(false)

  const { data: ai } = useAi()
  const acceptAiRatings = async (list: HubTile[]) => {
    try {
      const ids = list.flatMap((tile) => tile.assetIds)
      const accepted = await acceptRatings(list.map((tile) => tile.primary.asset_id))
      const refresh = () => refreshAll(ids)
      refresh()
      setNotice({
        message: acceptedMessage(accepted),
        action: accepted.links.length
          ? () => void takeBackRatings(accepted.links).then(refresh, failRatings)
          : undefined,
      })
    } catch (error) {
      failRatings(error)
    }
  }
  const failRatings = (error: unknown) =>
    setNotice({
      message: t('The ratings could not be changed. {word}', {
        word: error instanceof Error ? error.message : '',
      }),
      failed: true,
    })

  const allActionsFor = (list: HubTile[]): BarAction[] => [
    ...(list.some(({ primary }) =>
      isUnknown(primary) ? Boolean(ai?.done) : primary.ai_rating && !primary.rating
    )
      ? [
          {
            key: 'ai',
            more: true,
            label: t('Use AI ratings'),
            shortLabel: t('AI rating'),
            icon: <AiMark className="h-5 w-5" />,
            onSelect: () => void acceptAiRatings(list),
          },
        ]
      : []),
    {
      key: 'add',
      label: t('Add to project…'),
      buttonLabel: t('Add to project'),
      shortLabel: t('Add'),
      icon: <FolderPlusIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => setAdding(list),
    },
    {
      key: 'export',
      label: t('Export…'),
      buttonLabel: t('Export'),
      icon: <ExportIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => askForExport(list),
    },
    {
      key: 'share-gallery',
      more: true,
      label: t('Share gallery…'),
      buttonLabel: t('Share gallery'),
      shortLabel: t('Share'),
      icon: <LinkIcon className="h-5 w-5" />,
      onSelect: () => setSharing(list.map(({ primary }) => primary.asset_id)),
    },
    {
      key: 'left',
      more: true,
      label: t('Turn left'),
      icon: <TurnIcon left className="h-5 w-5" />,
      onSelect: () => turnTiles(list, 3),
    },
    {
      key: 'right',
      more: true,
      label: t('Turn right'),
      icon: <TurnIcon className="h-5 w-5" />,
      onSelect: () => turnTiles(list, 1),
    },
    {
      key: 'upright',
      more: true,
      label: t('Turn upright'),
      shortLabel: t('Upright'),
      icon: <UprightIcon className="h-5 w-5" />,
      onSelect: () => turnUpright(list.map((tile) => tile.assetIds)),
    },
    {
      key: 'compose',
      more: true,
      label: t('New collage, book or film…'),
      shortLabel: t('Collage'),
      icon: <CollageIcon className="h-5 w-5" />,
      onSelect: () =>
        setComposing(
          list.map(({ primary: { type, asset_id, width, height } }) => ({
            id: asset_id,
            ratio: width && height ? width / height : undefined,
            video: type === 'VIDEO',
          }))
        ),
    },
    {
      key: 'date',
      more: true,
      label: t('Change capture date…'),
      shortLabel: t('Date'),
      icon: <CalendarIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => askForDate(list),
    },
    {
      key: 'place',
      more: true,
      label: t('Change place…'),
      shortLabel: t('Place'),
      icon: <MapIcon className="h-5 w-5" />,
      onSelect: () => askForPlace(list),
    },
    {
      key: 'texts',
      more: true,
      label: t('Title and keywords…'),
      shortLabel: t('Keywords'),
      icon: <LabelIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => askForTexts(list),
    },
    ...(analogTools
      ? [
          {
            key: 'film-data',
            more: true,
            label: t('Film data…'),
            shortLabel: t('Film'),
            icon: <FilmIcon className="h-5 w-5" />,
            onSelect: () => askForFilmData(list),
          },
        ]
      : []),
    ...(canSource
      ? [
          {
            key: 'source',
            more: true,
            label: allFromPhone(list) ? t('Not from the phone') : t('From the phone'),
            shortLabel: t('Phone', undefined, 'source'),
            icon: <PhoneIcon className="h-5 w-5" />,
            onSelect: () =>
              void changeSource(
                list.flatMap((tile) => tile.assetIds),
                allFromPhone(list) ? 'not-phone' : 'phone',
                list.length
              ),
          },
        ]
      : []),
    // Nobody has said it yet, so both answers are possible.
    ...(canSource && someUnknown(list)
      ? [
          {
            key: 'not-source',
            more: true,
            label: t('Not from the phone'),
            icon: <PhoneIcon className="h-5 w-5" />,
            onSelect: () =>
              void changeSource(
                list.flatMap((tile) => tile.assetIds),
                'not-phone',
                list.length
              ),
          },
        ]
      : []),
    ...(canKinds && allFromPhone(list)
      ? [
          {
            key: 'kind',
            more: true,
            label: t('Kind of photo…'),
            shortLabel: t('Kind', undefined, 'photo'),
            icon: <LayoutListIcon className="h-5 w-5" />,
            onSelect: () => {
              setNotice(null)
              setSorting(list)
            },
          },
        ]
      : []),
    ...(canDiscard && (filters.aiDiscards || list.some(({ primary }) => suggestsDiscard(primary)))
      ? [
          {
            key: 'keep',
            label: t('Keep'),
            icon: <CheckIcon className="h-5 w-5" aria-hidden="true" />,
            onSelect: () => keepTiles(list),
          },
        ]
      : []),
    {
      key: 'trash',
      label: alone ? t('Remove…') : t('Move to trash'),
      shortLabel: alone ? t('Remove…') : t('Trash'),
      icon: <TrashIcon className="h-5 w-5" />,
      onSelect: () => removeTiles(list),
      danger: true,
    },
  ]
  /** Says so at once if there are more photos than the server accepts. */
  const ifNotTooMany = (list: HubTile[], act: () => void) => () => {
    if (list.reduce((count, tile) => count + tile.assetIds.length, 0) <= MOST_AT_ONCE) act()
    else
      setNotice({
        message: t('Select at most {MOST_AT_ONCE} at once, for example a year or a folder.', {
          MOST_AT_ONCE: countLabel(MOST_AT_ONCE),
        }),
      })
  }
  const actionsFor = (list: HubTile[], onPhone = countOnPhone(list)) => {
    const onlyVideos = list.length > 0 && list.every(({ primary }) => primary.type === 'VIDEO')
    return allActionsFor(list)
      .filter((action) => !onlyVideos || !isTurn(action))
      .filter(({ key }) => offers(key, onPhone) || (alone && key === 'trash'))
      .map((action) => ({ ...action, onSelect: ifNotTooMany(list, action.onSelect) }))
  }
  const pickedOnPhone = useMemo(() => countOnPhone(pickedTiles), [pickedTiles])
  const pickedActions = actionsFor(pickedTiles, pickedOnPhone)
  const allActionsFit = usePageFrom(1400)
  const inBar = ({ key }: BarAction) => (allActionsFit ? WIDE_ACTIONS : FEWER_ACTIONS).has(key)
  const barButton = ({ key, label, buttonLabel, icon, onSelect, danger }: BarAction) => (
    <button
      key={key}
      type="button"
      onClick={onSelect}
      className={`${BAR_BUTTON} ${danger ? 'btn--danger-plain' : 'btn--plain'}`}
    >
      {icon}
      {buttonLabel ?? label}
    </button>
  )
  const startPicking = (tile?: HubTile) => {
    lastPickedRef.current = tile?.id ?? null
    setPicked(new Set(tile ? [tile.id] : []))
  }

  // A right-click on a photo. The menu is for all picked photos if the photo is one of them.
  const [menu, setMenu] = useState<{ place: MenuPlace; tiles: HubTile[] } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const openTileMenu = (tile: HubTile, event: React.MouseEvent) => {
    const place = menuPlace(event)
    if (!place || mode === 'select' || tile.phone) return
    if (place.touch) {
      // With a finger, the bar at the bottom has the actions.
      if (!picked?.has(tile.id)) pick(tile, false)
      return
    }
    const targets = picked?.has(tile.id) ? pickedTiles : [knownTile(tile)]
    if (targets.length) setMenu({ place, tiles: targets })
  }

  // Always the same functions, so that only the tiles that changed draw again.
  const pressTile = useSteady((tile: HubTile, event: React.MouseEvent) => {
    if (tile.phone) setPhonePhoto(tile.phone)
    // Ctrl and Shift select in every grid, without a button before.
    else if (mode === 'select' || picked || event.ctrlKey || event.metaKey || event.shiftKey)
      pick(tile, event.shiftKey)
    else showPhoto(tile)
  })
  const pickTile = useSteady((tile: HubTile, event: React.MouseEvent) => pick(tile, event.shiftKey))
  const menuOfTile = useSteady(openTileMenu)
  const menuItems = (list: HubTile[]): MenuItem[] => {
    const [tile] = list
    const actions = actionsFor(list)
    // The keys are for picked photos.
    const keys: Record<string, string> = picked?.has(tile.id)
      ? { add: 'L', export: 'E', left: t('Shift + R'), right: 'R', trash: 'Delete' }
      : {}
    return [
      ...(list.length === 1
        ? [
            {
              key: 'open',
              label: t('Open'),
              icon: <PreviewIcon className="h-5 w-5" />,
              onSelect: () => showPhoto(tile),
            },
            ...projectVersions(tile, navigate, filters.feedback),
          ]
        : []),
      ...(picked?.has(tile.id)
        ? []
        : [
            {
              key: 'select',
              label: t('Select'),
              icon: <CheckIcon className="h-5 w-5" />,
              onSelect: () => (picked ? pick(tile, false) : startPicking(tile)),
            },
          ]),
      ...actions.map(({ key, label, icon, onSelect }) => ({
        key,
        label,
        icon,
        onSelect,
        shortcut: keys[key],
        separated: ['add', 'left', 'date', 'trash'].includes(key),
      })),
    ]
  }
  usePageMenu(
    mode === 'page'
      ? [
          ...(onImport
            ? [
                {
                  key: 'import',
                  label: t('Import photos into the library'),
                  icon: <ImportIcon className="h-5 w-5" />,
                  onSelect: onImport,
                },
              ]
            : []),
          ...(tiles.length && !picked
            ? [
                {
                  key: 'select',
                  label: t('Select photos'),
                  icon: <CheckIcon className="h-5 w-5" />,
                  onSelect: () => startPicking(),
                },
              ]
            : []),
          ...(pickAll
            ? [{ key: 'all', label: t('Select all'), shortcut: t('Ctrl + A'), onSelect: pickAll }]
            : []),
          ...(picked
            ? [
                {
                  key: 'done',
                  label: t('End the selection'),
                  shortcut: t('Esc'),
                  onSelect: () => setPicked(null),
                },
              ]
            : []),
        ]
      : null
  )
  const searchRef = useRef<HTMLInputElement>(null)
  const filterButton = useRef<HTMLButtonElement>(null)
  useShortcuts(
    mode === 'page'
      ? {
          '/': () => searchRef.current?.focus(),
          l: pickedTiles.length
            ? ifNotTooMany(pickedTiles, () => setAdding(pickedTiles))
            : undefined,
          escape: picked ? () => setPicked(null) : undefined,
        }
      : {}
  )
  useEditShortcuts({
    // Without photos as well, or the browser would mark the text of the page.
    onSelectAll: pickAll ?? (() => undefined),
    inDialog: mode === 'select',
    onTurn:
      pickedTiles.length && !pickedOnPhone
        ? (quarters) => ifNotTooMany(pickedTiles, () => turnTiles(pickedTiles, quarters))()
        : undefined,
    onRemove:
      pickedTiles.length && (alone || !pickedOnPhone)
        ? ifNotTooMany(pickedTiles, () => removeTiles(pickedTiles))
        : undefined,
    onExport:
      pickedTiles.length && !pickedOnPhone
        ? ifNotTooMany(pickedTiles, () => askForExport(pickedTiles))
        : undefined,
  })

  const currentFilters: ActiveFilter[] = [...feedback.chips]
  for (const type of filters.types)
    currentFilters.push({
      label: type === 'VIDEO' ? t('Video') : type,
      onRemove: () =>
        change({ types: new Set([...filters.types].filter((other) => other !== type)) }),
    })
  if (filters.rating)
    currentFilters.push({
      label: ratingLabel(filters.rating),
      onRemove: () => change({ rating: 0 }),
    })
  if (filters.label !== 'Any')
    currentFilters.push({
      label: filters.label === 'None' ? t('No label') : colorName(filters.label),
      onRemove: () => change({ label: 'Any' }),
    })
  for (const key of ['camera', 'lens'] as const) {
    const label = filters[key]
    if (label) currentFilters.push({ label, onRemove: () => change({ [key]: undefined }) })
  }
  for (const key of ['dateFrom', 'dateTo'] as const) {
    const day = filters[key]
    if (day)
      currentFilters.push({
        label: `${key === 'dateFrom' ? t('From') : t('To')} ${dayLabel(day)}`,
        onRemove: () => change({ [key]: undefined }),
      })
  }
  const shown = shownFilters(filters, facets?.things, subjects)
  for (const { label, without } of shown.chosen)
    currentFilters.push({ label, onRemove: () => change(without) })
  if (filters.aiPicks)
    currentFilters.push({ label: t('AI picks'), onRemove: () => change({ aiPicks: false }) })
  if (filters.aiDiscards)
    currentFilters.push({
      label: t('Suggested to delete'),
      onRemove: () => change({ aiDiscards: undefined }),
    })
  if (filters.origin)
    currentFilters.push({
      label: filters.origin === 'original' ? t('Originals only') : t('Exports only'),
      onRemove: () => change({ origin: undefined }),
    })
  if (filters.source)
    currentFilters.push({
      label: sourceLabelOf(filters.source),
      onRemove: () => chooseSource(undefined),
    })
  if (alike)
    currentFilters.push({
      label: t('Photos that look alike'),
      onRemove: () => change({ alike: undefined }),
    })
  if (filters.area)
    currentFilters.push({
      label: t('Area on the map'),
      onRemove: () => change({ area: undefined }),
    })
  if (onlyHere)
    currentFilters.push({
      label: t('With a picture on this phone'),
      onRemove: () => setOnlyHere(false),
    })
  const filterCount = currentFilters.length
  const typed = search.trim()
  // The button counts only what its panel holds.
  if (typed) currentFilters.unshift({ label: `“${typed}”`, onRemove: () => setSearch('') })
  const clearFilters = () => {
    setOnlyHere(false)
    feedback.resetProject()
    rememberSource(undefined)
    setFilters(createDefaultFilters())
  }
  const clearAll = () => {
    setSearch('')
    clearFilters()
  }
  // With the filters: in their bar, or in the open panel. A phone has room for it only there.
  // The name is asked for in the same place.
  const saveAlbumButton =
    !albumFilters || activeAlbum || !canDo('search') ? null : namingAlbum ? (
      <AlbumNameForm albums={albums} filters={albumFilters} onClose={() => setNamingAlbum(false)} />
    ) : (
      <button
        type="button"
        onClick={() => setNamingAlbum(true)}
        className="btn btn--plain btn--compact whitespace-nowrap"
      >
        {t('Save as album…')}
      </button>
    )
  const sourceLabel =
    tab === 'all'
      ? (activeAlbum?.name ?? (filters.area ? t('Area on the map') : t('All photos')))
      : tab === 'date'
        ? dateLabel(dateSelection)
        : tab === 'folder'
          ? (folder?.split('/').join(' / ') ?? t('All folders'))
          : (activeProject?.name ?? t('Projects'))

  // What visitors read. The name of a folder or a filter is not meant for them.
  const galleryTitle =
    activeAlbum?.name ??
    (tab === 'project' && activeProject
      ? activeProject.name
      : t('Photos of {day}', { day: formatDay(new Date().toISOString()) }))

  // The best results of a search by meaning come first.
  const sortSelect =
    listed || !canSort ? null : (
      <SortSelect finder={{ order, setOrder: setSort }} compact={compact} />
    )
  const viewSwitch = (
    <ViewSegments
      label={t('View')}
      options={[
        { value: 'grid', label: t('Grid') },
        { value: 'list', label: t('List') },
      ]}
      value={viewMode}
      onChange={setViewMode}
    />
  )

  // Small screens have no height to spare for a row that says "All photos".
  const summaryOnTop = compact && mode === 'page'
  // While something is filtered, the row with the filters has the number of photos.
  const titleRow = !summaryOnTop || tab !== 'all' || (short && !!filtersPayload)
  // Wide screens have that row anyway. A second one would push the photos down.
  const inlineFilters = mode === 'select' && filtersOpen
  const filtersInRow = !compact && currentFilters.length > 0 && !inlineFilters
  const selectAllInMenu = !compact && !allActionsFit && pickedTiles.length > 0
  const pickedLabel =
    compact && !pickedTiles.length
      ? t('Select photos')
      : t('{value} selected', { value: pickedTiles.length.toLocaleString(LOCALE) })
  const summary = (
    <div
      className={`flex items-center gap-1 ${
        // All actions must be reachable, however long their names are.
        pickedTiles.length && !compact ? 'min-w-0 flex-wrap' : 'flex-shrink-0'
      }`}
    >
      <span
        className={`text-xs text-text-muted ${
          // Always the same room, or the field beside it would change its width while one types.
          summaryOnTop ? 'text-right max-sm:sr-only sm:min-w-20' : ''
        }`}
        aria-live="polite"
      >
        {picked ? pickedLabel : null}
        {selectedIds?.size
          ? t('{value} selected', { value: selectedIds.size.toLocaleString(LOCALE) })
          : ''}
        {/* On a phone, both numbers would leave no room for the name of the source. */}
        {selectedIds?.size && !compact ? ' · ' : ''}
        {picked || (selectedIds?.size && compact) ? null : totalLabel}
      </span>
      {picking && !selectAllInMenu ? (
        <button
          type="button"
          onClick={pickAll}
          disabled={!pickAll || pickedTiles.length === (loaded ? total : tiles.length)}
          className="btn btn--plain btn--compact whitespace-nowrap px-3 max-lg:min-h-control"
        >
          {t('Select all')}
        </button>
      ) : null}
      {mode === 'select' && !single && tiles.length ? (
        <button
          type="button"
          onClick={allSelected ? () => onSelect?.(selectable, false) : pickAll}
          disabled={!allSelected && !pickAll}
          className="btn btn--plain btn--compact whitespace-nowrap px-3 max-lg:min-h-control"
        >
          {allSelected ? t('Select none') : t('Select all')}
        </button>
      ) : null}
      {pickedTiles.length && !compact ? (
        <>
          {pickedActions.filter((action) => inBar(action) && !action.danger).map(barButton)}
          <OverflowMenu
            label={t('More actions for the selected photos')}
            items={[
              ...(selectAllInMenu
                ? [
                    {
                      key: 'select-all',
                      label: t('Select all'),
                      icon: <CheckIcon className="h-5 w-5" />,
                      disabled: !pickAll || pickedTiles.length === (loaded ? total : tiles.length),
                      onSelect: () => pickAll?.(),
                    },
                  ]
                : []),
              ...pickedActions.filter((action) => !inBar(action)),
            ]}
            trigger={{
              className: `${BAR_BUTTON} btn--plain`,
              content: (
                <>
                  <MoreIcon className="h-5 w-5" aria-hidden="true" />
                  {t('More')}
                </>
              ),
            }}
          />
          {pickedActions.filter((action) => inBar(action) && action.danger).map(barButton)}
        </>
      ) : null}
      {mode === 'page' ? (
        <button
          type="button"
          aria-pressed={picked !== null}
          // It stays while a search loads, or the field would move under the finger.
          disabled={!picked && !tiles.length}
          onClick={() => {
            if (picked) setPicked(null)
            else startPicking()
          }}
          className="btn btn--plain btn--compact whitespace-nowrap px-3 max-lg:min-h-control"
        >
          {picked ? t('Done') : t('Select')}
        </button>
      ) : null}
    </div>
  )

  const fieldClass = 'field field--compact min-w-0'

  const message = (content: React.ReactNode) => (
    <div className="flex h-full flex-col items-center justify-center-safe gap-3 overflow-auto p-6 text-center text-sm text-text-muted">
      {content}
    </div>
  )

  // Nothing to search or filter.
  const libraryEmpty =
    mode === 'page' &&
    tab === 'all' &&
    !filtersPayload &&
    !unanswered &&
    !loading &&
    !assetQuery.error &&
    !tiles.length

  const smartAlbums =
    libraryEmpty || !canDo('search') ? null : (
      <>
        {/* While the whole library waits, the photo grid already says so. */}
        {albumQuery.isPending && !loading ? (
          <Loading
            inlineOfflineHint={t('Your albums will load automatically when you are back online.')}
          >
            {t('Loading your albums…')}
          </Loading>
        ) : albumQuery.isError ? (
          <LoadFailed onRetry={albumQuery.refetch} busy={albumQuery.isFetching}>
            {t('Your albums could not be loaded.')}
          </LoadFailed>
        ) : null}
        <SmartAlbums
          albums={albums}
          active={activeAlbum}
          filters={albumFilters}
          naming={namingAlbum}
          onNaming={setNamingAlbum}
          onOpen={(album) => {
            setTab('all')
            feedback.resetProject()
            setSearch(album?.filters.search ?? '')
            setFilters(
              album
                ? filtersOfAlbum(album.filters)
                : { ...createDefaultFilters(), ...rememberedFilters() }
            )
          }}
        />
      </>
    )

  // At large type the controls can fill the screen. Let the whole column scroll to the
  // message, while a photo grid keeps its own viewport for virtualisation.
  const resultsSize = timeline.length ? 'min-h-40 flex-1' : 'grow shrink-0'
  const arriving = libraryEmpty && (importing || Boolean(server?.waiting))
  return (
    <>
      {/* The room at the edges is for the ring of the focus, which would be cut off. */}
      <div className="-m-1 flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-1 lg:gap-3">
        <div
          className={`flex-wrap items-center gap-2 lg:gap-3 ${libraryEmpty ? 'hidden' : 'flex'}`}
        >
          {/* One row on a phone, however long the words are, so that "Select" keeps its place. */}
          <div
            className={`contents ${summaryOnTop ? 'max-sm:flex max-sm:w-full max-sm:items-center max-sm:gap-2' : ''}`}
          >
            {summaryOnTop && picking ? (
              // Narrow screens have no room for the source as well, which then stays as it is.
              <p
                className="min-w-0 flex-1 truncate text-sm font-semibold leading-[46px] sm:hidden"
                aria-hidden="true"
              >
                {pickedLabel}
              </p>
            ) : null}
            <div
              className={
                summaryOnTop
                  ? // The room at the edges is for the ring of the focus.
                    `no-scrollbar max-sm:-m-1 max-sm:min-w-0 max-sm:flex-1 max-sm:overflow-x-auto max-sm:p-1 max-sm:*:min-w-max max-[380px]:[&_button]:px-2 ${picking ? 'max-lg:hidden' : ''}`
                  : undefined
              }
            >
              <ViewSegments
                label={t('Source')}
                options={SOURCES}
                value={tab}
                onChange={(next) => {
                  setTab(next)
                  setSourceOpen(next !== 'all')
                }}
              />
            </div>
            {summaryOnTop ? <div className="max-sm:shrink-0 sm:order-last">{summary}</div> : null}
          </div>
          {canDo('search') ? (
            <input
              ref={searchRef}
              type="search"
              aria-label={t('Search photos')}
              title={mode === 'page' ? t('Search photos (/)') : undefined}
              // Too wide for the first row of a phone.
              className="field field--search min-w-[120px] flex-1 max-sm:basis-1/2 lg:min-h-control-compact lg:py-1.5"
              placeholder={compact ? t('Name, camera…') : t('Search name, camera, May 2024…')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && meaning.available) meaning.ask()
              }}
            />
          ) : null}
          {!compact && mode === 'page' && viewMode === 'grid' && showSize ? (
            <ThumbnailSize
              value={gridSize}
              min={MIN_TILE_WIDTH}
              max={380}
              initial={MIN_TILE_WIDTH}
              onChange={setGridSize}
            />
          ) : null}
          {compact ? null : viewSwitch}
          {sortSelect}
          <button
            ref={filterButton}
            type="button"
            aria-label={filterCount ? t('Filters ({filterCount})', { filterCount }) : t('Filters')}
            aria-expanded={filtersOpen}
            aria-haspopup={mode === 'page' ? 'dialog' : undefined}
            aria-controls={mode === 'page' && filtersOpen ? FILTERS_ID : undefined}
            onClick={(event) =>
              setFiltersAt(filtersOpen ? null : event.currentTarget.getBoundingClientRect())
            }
            className={`btn btn--secondary btn--compact max-lg:min-h-control ${
              // The word is below the icon, as for the order, so that the search keeps its room.
              compact
                ? 'min-w-14 flex-col gap-0.5 rounded-item px-2 py-1 text-[0.6875rem] leading-none'
                : ''
            } ${
              filterCount ? 'border-primary bg-surface-muted' : filtersOpen ? 'border-text' : ''
            }`}
          >
            <span className="flex items-center gap-1">
              <FilterIcon className="h-4 w-4" aria-hidden="true" />
              {compact && filterCount ? <span aria-hidden="true">{filterCount}</span> : null}
            </span>
            {compact ? (
              t('Filters')
            ) : (
              <span>
                {filterCount ? t('Filters ({filterCount})', { filterCount }) : t('Filters')}
              </span>
            )}
          </button>
          {short && compact && filterCount ? (
            <ClearFiltersButton onClear={() => clearAndFocus(filterButton, clearAll)} />
          ) : null}
        </div>

        {/* A phone has no room for a third row while nothing is filtered. */}
        {!compact || (!filtersOpen && !short && filtersPayload) ? smartAlbums : null}

        {libraryEmpty || unanswered ? null : (
          <MeaningSearchBar meaning={meaning} className="px-2 lg:-mt-2" />
        )}
        {short && compact ? null : <AnalysisPaused className="px-2" />}

        {inlineFilters || filtersInRow || (short && compact) ? null : (
          <ActiveFilters
            triggerRef={filterButton}
            filters={currentFilters}
            summary={
              loading
                ? t('Loading…')
                : tab === 'all' && activeAlbum
                  ? `${activeAlbum.name} · ${totalLabel}`
                  : totalLabel
            }
            onClear={clearAll}
          />
        )}
        {serverOnly && libraryOpen ? (
          <p role="status" className="px-2 text-footnote text-text-muted">
            {t('Photos that only this phone has are left out here. This needs your server.')}
          </p>
        ) : phoneLeftOut ? (
          <p role="status" className="px-2 text-footnote text-text-muted">
            {t(
              'Photos that only this phone has are not in this list. Only your server can find them like this.'
            )}
          </p>
        ) : null}
        {pickedOnPhone ? (
          <p role="status" className="message">
            {needsServer()
              ? t('Here you can add photos to a project. There you can rate, edit and export them.')
              : countOf(
                  pickedOnPhone,
                  '{n} photo is only on this phone, so it can only be added to a project. Everything else needs your server.',
                  '{n} photos are only on this phone, so they can only be added to a project. Everything else needs your server.'
                )}
          </p>
        ) : null}

        {filtersOpen && !libraryEmpty ? (
          <FilterDialog
            id={FILTERS_ID}
            embedded={mode === 'select'}
            anchorRect={filtersAt}
            onClose={() => setFiltersAt(null)}
            onClear={filterCount ? clearFilters : undefined}
            showLabel={
              unanswered || (assetQuery.isFetching && !tiles.length)
                ? t('Show photos')
                : t('Show {total}', { total: countLabel(total) })
            }
            className="touch-panel grid grid-cols-2 items-end gap-3 text-footnote large-letters:[&>*]:col-span-full"
          >
            {compact && smartAlbums ? (
              <div className="col-span-full empty:hidden">{smartAlbums}</div>
            ) : null}
            {compact ? <div className="col-span-2">{viewSwitch}</div> : null}
            <div className="col-span-2 flex flex-wrap items-center gap-2">
              <span className="sr-only font-medium lg:not-sr-only">{t('Type')}</span>
              {(['JPEG', 'RAW', 'VIDEO'] as const).map((type) => {
                const active = filters.types.has(type)
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setFilters((prev) => {
                        const types = new Set(prev.types)
                        if (!types.delete(type)) types.add(type)
                        return { ...prev, types }
                      })
                    }
                    className="chip"
                  >
                    {type === 'VIDEO' ? t('Video') : type}
                  </button>
                )
              })}
            </div>
            {filters.area ? (
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, area: undefined }))}
                aria-label={t('Remove the area on the map')}
                className="btn btn--secondary btn--compact col-span-2 justify-self-start"
              >
                <MapIcon className="h-4 w-4" />
                {t('Area on the map')} <span aria-hidden="true">×</span>
              </button>
            ) : null}
            {ai?.done || filters.aiPicks ? (
              <button
                type="button"
                aria-pressed={Boolean(filters.aiPicks)}
                title={t('The best of the whole library, as the AI sees it')}
                onClick={() => setFilters((prev) => ({ ...prev, aiPicks: !prev.aiPicks }))}
                className="chip col-span-2 justify-self-start not-aria-pressed:border-dashed not-aria-pressed:border-ai not-aria-pressed:text-ai"
              >
                <AiMark />
                {t('AI picks')}
              </button>
            ) : null}
            <DiscardFilter
              active={Boolean(filters.aiDiscards)}
              onChange={(aiDiscards) => change({ aiDiscards: aiDiscards || undefined })}
            />
            <label className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">{t('Rating')}</span>
              <select
                value={filters.rating}
                onChange={(event) => feedback.changeMinimum(Number(event.target.value))}
                className={fieldClass}
              >
                {RATING_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">{t('Color')}</span>
              <select
                value={filters.label}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    label: event.target.value as 'Any' | ColorLabelValue,
                  }))
                }
                className={fieldClass}
              >
                <option value="Any">{t('All colors')}</option>
                {LABEL_OPTIONS.map((label) => (
                  <option key={label} value={label}>
                    {colorName(label)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">{t('Origin')}</span>
              <select
                value={filters.origin ?? ''}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    origin: (event.target.value || undefined) as HubFilterState['origin'],
                  }))
                }
                className={fieldClass}
              >
                <option value="">{t('Originals and exports')}</option>
                <option value="original">{t('Originals only')}</option>
                <option value="export">{t('Exports only')}</option>
              </select>
            </label>
            {canSource || !canDo('server') ? (
              <label className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">
                  {canDo('server') ? t('Phone photos') : t('Kind', undefined, 'photo')}
                </span>
                <SourceSelect
                  value={filters.source}
                  onChange={chooseSource}
                  className={fieldClass}
                />
              </label>
            ) : null}
            {(['camera', 'lens'] as const).map((key) => {
              const options = facets?.[key === 'camera' ? 'cameras' : 'lenses'] ?? []
              // A photo that was just deleted may have been the only one with the chosen value.
              if (!options.length && !filters[key]) return null
              return (
                <label key={key} className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium">{key === 'camera' ? t('Camera') : t('Lens')}</span>
                  <select
                    value={filters[key] ?? ''}
                    onChange={(event) =>
                      setFilters((prev) => ({ ...prev, [key]: event.target.value || undefined }))
                    }
                    className={fieldClass}
                  >
                    <option value="">
                      {key === 'camera' ? t('All cameras') : t('All lenses')}
                    </option>
                    {options.map((option) => (
                      <option key={option.name} value={option.name}>
                        {option.name} ({option.asset_count})
                      </option>
                    ))}
                  </select>
                </label>
              )
            })}
            {shown.selects.map(({ key, label, all, options, chosen }) => (
              <div key={key} className="flex min-w-0 flex-col gap-1">
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium">{label}</span>
                  {/* Each choice adds one more that has to be in the photo. */}
                  <select
                    value=""
                    onChange={(event) =>
                      change({ [key]: [...(filters[key] ?? []), event.target.value] })
                    }
                    className={fieldClass}
                  >
                    <option value="">{chosen.length ? t('And also…') : all}</option>
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                {chosen.map(({ label: name, without }) => (
                  <button
                    key={name}
                    type="button"
                    aria-label={t('Remove filter: {name}', { name })}
                    onClick={() => change(without)}
                    className="btn btn--secondary btn--compact"
                  >
                    <span className="truncate">{name}</span> <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            ))}
            <div className="contents">
              {/* The dates beside the photos are the place for it, unless a period is set. */}
              {(tab === 'date' && !filters.dateFrom && !filters.dateTo
                ? []
                : (['dateFrom', 'dateTo'] as const)
              ).map((key) => (
                <label key={key} className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium">{key === 'dateFrom' ? t('From') : t('To')}</span>
                  <input
                    type="date"
                    value={filters[key] ?? ''}
                    onChange={(event) =>
                      setFilters((prev) => ({ ...prev, [key]: event.target.value || undefined }))
                    }
                    className={`${fieldClass} max-lg:min-h-control`}
                  />
                </label>
              ))}
            </div>
            {feedback.panel}
            <div className="col-span-full flex flex-wrap items-center justify-end gap-2 empty:hidden">
              {saveAlbumButton}
            </div>
          </FilterDialog>
        ) : null}

        <div
          className={`-m-1 flex flex-col gap-2 overflow-hidden p-1 lg:flex-row lg:gap-4 ${resultsSize}`}
        >
          {tab === 'all' ? null : (
            <aside
              className={`max-h-[45%] flex-shrink-0 flex-col overflow-y-auto rounded-xl border border-border bg-surface lg:max-h-none lg:w-72 ${compact && (!sourceOpen || inlineFilters) ? 'hidden' : 'flex'}`}
            >
              {tab === 'project' ? (
                <ProjectList
                  projects={projects}
                  serverMissing={projectQuery.data?.pages[0]?.server_missing}
                  isLoading={projectQuery.isPending}
                  error={projectQuery.error}
                  onRetry={() => void projectQuery.refetch()}
                  activeProjectId={activeProjectId}
                  onSelectProject={(id) => {
                    setSelectedProjectId(id)
                    setSourceOpen(false)
                  }}
                  hasMore={projectQuery.hasNextPage}
                  onLoadMore={() => projectQuery.fetchNextPage()}
                  isFetchingMore={projectQuery.isFetchingNextPage}
                />
              ) : unanswered || feedback.blocked || missingFeedback ? (
                // The numbers beside dates and folders would be those of all photos.
                <p className="p-4 text-caption text-text-muted">{totalLabel}</p>
              ) : tab === 'folder' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setFolder(undefined)
                      setSourceOpen(false)
                    }}
                    className={`h-control flex-shrink-0 px-9 text-left text-body lg:h-control-compact ${folder ? '' : 'bg-surface-muted font-semibold'}`}
                  >
                    {t('All folders')}
                  </button>
                  <FolderTree
                    filtersPayload={filtersPayload}
                    selected={folder}
                    onSelect={(path) => {
                      setFolder(path)
                      setSourceOpen(false)
                    }}
                  />
                </>
              ) : (
                <DateTree
                  filtersPayload={filtersPayload}
                  selection={dateSelection}
                  onSelect={(next) => {
                    setDateSelection(next)
                    if (next.day || !next.year) setSourceOpen(false)
                  }}
                />
              )}
            </aside>
          )}

          <section
            aria-label={t('Photos')}
            className="-m-1 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-1"
          >
            {titleRow && !libraryEmpty ? (
              <div
                // Wider screens show the number of photos next to the search.
                className={`flex min-h-11 items-center justify-between gap-3 pb-1 text-sm ${summaryOnTop && tab === 'all' ? 'sm:hidden' : ''}`}
              >
                {compact && tab !== 'all' ? (
                  <button
                    type="button"
                    aria-expanded={sourceOpen && !inlineFilters}
                    onClick={() => {
                      setSourceOpen(inlineFilters || !sourceOpen)
                      setFiltersAt(null)
                    }}
                    className="btn btn--plain min-w-0 shrink px-0"
                  >
                    <span className="truncate">{sourceLabel}</span>
                    <ChevronRightIcon
                      className={`h-4 w-4 flex-shrink-0 transition-transform ${sourceOpen && !inlineFilters ? '-rotate-90' : 'rotate-90'}`}
                      aria-hidden="true"
                    />
                  </button>
                ) : filtersInRow && tab === 'all' && !activeAlbum ? null : (
                  // "All photos" would be wrong beside filters.
                  <h2
                    className={`truncate font-semibold ${filtersInRow ? 'max-w-[30%] shrink-0' : ''}`}
                    aria-live="polite"
                  >
                    {sourceLabel}
                  </h2>
                )}
                {filtersInRow ? (
                  <ActiveFilters
                    triggerRef={filterButton}
                    inRow
                    filters={currentFilters}
                    // Selected photos have their actions in this row.
                    action={filtersOpen || pickedTiles.length ? null : saveAlbumButton}
                    onClear={clearAll}
                  />
                ) : null}
                {summaryOnTop ? (
                  <span className="flex-shrink-0 text-xs text-text-muted sm:hidden">
                    {totalLabel}
                  </span>
                ) : (
                  summary
                )}
              </div>
            ) : null}

            {unanswered || loading ? null : (
              <SavingRow
                paths={shownPictures}
                onlyOnServer={onlyHere ? 0 : onlyOnServer}
                onlyHere={onlyHere}
                onOnlyHere={setOnlyHere}
                className="mb-2 flex-shrink-0"
              />
            )}
            {feedback.stale}
            <div className={timeline.length ? 'min-h-0 flex-1' : 'grow shrink-0'}>
              {feedback.blocked ? (
                message(feedback.blocked)
              ) : unanswered ? (
                <MeaningSearchState meaning={meaning} />
              ) : assetQuery.error && !tiles.length ? (
                message(
                  <>
                    <LoadFailed onRetry={() => assetQuery.refetch()}>
                      {t('Could not load the photos. {message}', {
                        message: assetQuery.error.message,
                      })}
                    </LoadFailed>
                    {missingFeedback ? (
                      <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={(event) => {
                          feedback.edit()
                          const trigger = filterButton.current ?? event.currentTarget
                          trigger.focus()
                          setFiltersAt(trigger.getBoundingClientRect())
                        }}
                      >
                        {t('Change feedback filters')}
                      </button>
                    ) : null}
                  </>
                )
              ) : loading ? (
                <div className="flex h-full">
                  <Loading>{t('Loading photos…')}</Loading>
                </div>
              ) : timeline.length ? (
                <VirtualizedAssetGrid
                  // A new source starts at the top.
                  key={listKey + windows.restoreKey}
                  items={timeline}
                  windows={
                    loaded && {
                      count: total,
                      at: loaded.at,
                      load: windows.load,
                      selectRange,
                      labelAt: (index) =>
                        nameDate(
                          firstPage?.dates?.[Math.floor(index / (firstPage.stride ?? 1))],
                          dateScale
                        ),
                    }
                  }
                  viewMode={viewMode}
                  rowHeight={
                    viewMode === 'list' ? 68 : (width) => (compact ? width : (width * 2) / 3 + 56)
                  }
                  columnWidth={compact ? thumbSize : gridSize}
                  pinch={compact}
                  place={place}
                  listKey={listKey}
                  openIndex={gridIndex}
                  gap={viewMode === 'list' ? 8 : compact ? 4 : 12}
                  itemKey={(tile) => tile.id}
                  renderItem={(tile, _, width) => (
                    <LoadedTile
                      projectId={displayProject}
                      tile={tile}
                      notAtHome={notAtHome}
                      viewMode={viewMode}
                      compact={compact}
                      width={width}
                      selected={
                        tile.phone
                          ? undefined
                          : mode === 'select'
                            ? !!selectedIds?.has(tile.id)
                            : picked?.has(tile.id)
                      }
                      disabled={
                        mode === 'select' && !photosNotInProject(tile, currentProjectId).length
                      }
                      onPress={pressTile}
                      onPick={
                        mode === 'page' && !picked && !compact && !tile.phone ? pickTile : undefined
                      }
                      onMenu={menuOfTile}
                    />
                  )}
                  onScrollMetrics={handleScrollMetrics}
                  onKeySelect={keyPick}
                  dateLabel={
                    order === 'newest' || order === 'oldest'
                      ? (tile) => nameDate(photoDate(tile.primary), dateScale)
                      : undefined
                  }
                />
              ) : filtersPayload || onlyHere ? (
                <div className="flex h-full flex-col overflow-auto">
                  <NoResults
                    onReset={() => clearAndFocus(filterButton, clearAll)}
                    onSearchMeaning={meaning.available && !meaning.active ? meaning.ask : undefined}
                  />
                </div>
              ) : arriving ? (
                <div className="flex h-full items-center justify-center overflow-auto">
                  <ImportProgress />
                </div>
              ) : libraryEmpty ? (
                <div className="flex h-full items-center justify-center overflow-auto">
                  <EmptyState
                    icon={<LibraryIcon />}
                    title={t('No photos yet')}
                    secondAction={
                      onImport && { label: t('Import photos into the library'), onSelect: onImport }
                    }
                    extra={needsServer() ? <NoPhotosYet /> : onImport && <SwitchHint />}
                  >
                    {t('All your photos will be here, whether or not they belong to a project.')}
                  </EmptyState>
                </div>
              ) : (
                message(t('No photos.'))
              )}
            </div>
            {(loadingStopped || windows.stopped) && tiles.length ? (
              <LoadFailed
                onRetry={windows.stopped ? windows.retry : fetchOlder}
                busy={isFetching}
                className="mx-3"
              >
                {t('Older photos could not be loaded.')}
              </LoadFailed>
            ) : null}
          </section>
        </div>

        {openTile ? (
          <PhotoViewer
            tiles={tiles}
            feedback={filters.feedback}
            galleries={feedback.galleries}
            projectId={displayProject}
            tileAt={loaded?.at}
            index={openIndex}
            total={hasNextPage || loaded ? total : tiles.length}
            onIndexChange={(index) => {
              const next = tileAt(index)
              if (next) showPhoto(next, true)
              if (!loaded && index >= tiles.length - LOAD_AHEAD) loadMore()
            }}
            onAdd={() => setAdding([openTile])}
            onTurn={(quarters) => turnTiles([openTile], quarters)}
            onChangeDate={() => askForDate([openTile])}
            onChangePlace={() => askForPlace([openTile])}
            onChangeTexts={() => askForTexts([openTile])}
            onExport={() => askForExport([openTile])}
            onShowDetails={() => setDetailsShown(true)}
            onDelete={trashOpenPhoto}
            onKeep={canDiscard ? keepOpenPhoto : undefined}
            onClose={() => navigate(-1)}
          />
        ) : null}
        {removing ? (
          <RemoveDialog
            ids={removing.flatMap((tile) => tile.assetIds)}
            onRemoved={hasRemoved}
            onClose={() => setRemoving(null)}
          />
        ) : null}
        {phonePhoto ? (
          <PhonePhotoDialog photo={phonePhoto} onClose={() => setPhonePhoto(null)} />
        ) : null}
        {menu ? (
          <ContextMenu
            place={menu.place}
            label={t('Photo')}
            title={
              menu.tiles.length > 1
                ? countLabel(menu.tiles.length)
                : menu.tiles[0].primary.original_filename || t('Photo')
            }
            items={menuItems(menu.tiles)}
            onClose={closeMenu}
          />
        ) : null}
        {notice ? (
          <NoticeBar
            notice={notice}
            onClose={closeNotice}
            actionLabel={notice.actionLabel}
            onUndo={notice.action}
            second={notice.second}
          />
        ) : null}
        {detailsShown && openTile ? (
          <PhotoDetailsDialog
            photo={openTile.primary}
            analogTools={analogTools}
            onChangeDate={() => {
              setDetailsShown(false)
              askForDate([openTile])
            }}
            onChangePlace={() => {
              setDetailsShown(false)
              askForPlace([openTile])
            }}
            onChangeTexts={() => {
              setDetailsShown(false)
              askForTexts([openTile])
            }}
            onChangeFilmData={() => {
              setDetailsShown(false)
              askForFilmData([openTile])
            }}
            onClose={() => setDetailsShown(false)}
          />
        ) : null}
        {exporting ? (
          <ExportDialog
            isOpen
            projectId={null}
            photos={exporting.map(({ primary }) => ({
              id: primary.asset_id,
              thumbSrc: withBase(primary.thumb_url),
              edited: hasLatestEdits(primary),
            }))}
            onClose={() => setExporting(null)}
          />
        ) : null}
        {composing ? (
          <NewCreationDialog
            photos={composing}
            projectId={null}
            title=""
            onClose={() => setComposing(null)}
          />
        ) : null}
        {sharing ? (
          <ShareGalleryDialog
            photoIds={sharing}
            projectId={null}
            title={galleryTitle}
            onClose={() => setSharing(null)}
          />
        ) : null}
        {dating ? (
          <PhotoDateDialog
            count={dating.length}
            takenAt={dating.find((tile) => tile.primary.taken_at)?.primary.taken_at}
            onChange={async (change) => {
              await changeDates(
                dating.map((tile) => tile.primary.asset_id),
                change
              )
              setPicked(null)
            }}
            onClose={() => setDating(null)}
          />
        ) : null}
        {sorting ? (
          <PhotoKindDialog
            count={sorting.length}
            kinds={sorting.map((tile) => tile.primary.kind)}
            onChange={(kind) =>
              changeKind(
                sorting.flatMap((tile) => tile.assetIds),
                kind,
                sorting.length
              )
            }
            onClose={() => setSorting(null)}
          />
        ) : null}
        {placing ? (
          <PhotoPlaceDialog
            photoIds={placing.map((tile) => tile.primary.asset_id)}
            takenAt={placing.find((tile) => tile.primary.taken_at)?.primary.taken_at}
            onChange={async (change) => {
              await changePlaces(
                placing.map((tile) => tile.primary.asset_id),
                change
              )
              setPicked(null)
            }}
            onClose={() => setPlacing(null)}
          />
        ) : null}
        {writing ? (
          <PhotoTextsDialog
            photoIds={writing}
            onChange={async (change) => {
              await changeTexts(writing, change)
              setPicked(null)
            }}
            onClose={() => setWriting(null)}
          />
        ) : null}
        {filmDataOf ? (
          <FilmDataDialog
            photoIds={filmDataOf}
            onChange={async (change) => {
              await changeFilm(filmDataOf, change)
              setPicked(null)
            }}
            onClose={() => setFilmDataOf(null)}
          />
        ) : null}
        {adding ? (
          <AddToProjectDialog tiles={adding} onAdded={showAdded} onClose={() => setAdding(null)} />
        ) : null}
      </div>
      {picking && compact ? (
        <ActionBar
          actions={pickedActions.filter((action) => !isTurn(action))}
          menu={{
            label: t('Turn'),
            icon: <TurnIcon className="h-5 w-5" />,
            items: pickedActions.filter(isTurn),
          }}
          disabled={!pickedTiles.length}
          rail={short}
          // The page has a margin, which the bar does not need.
          className={short ? 'nav-rail' : '-mx-3'}
        />
      ) : null}
    </>
  )
}
