import type { GridImages } from '../../shared/api/gridImages'
import type { PhotoSource } from '../../shared/api/photoSource'
import type { SourceFilter } from '../../shared/sourceFilter'
import type { PlaceholderRatio } from '../../shared/placeholder'
import type { AssetStatus } from '../../shared/api/assets'
import type { PhotoFinder } from './photoFinder'
import type { ClientFilter, FeedbackGallery } from '../../shared/api/galleries'
import type { ClientFeedback } from './clientFeedback'

export type ImgType = 'JPEG' | 'RAW' | 'VIDEO'
export type ColorTag = 'None' | 'Red' | 'Green' | 'Blue' | 'Yellow' | 'Purple'

export type Photo = {
  feedback?: ClientFeedback
  id: string
  name: string
  basename?: string | null
  type: ImgType
  date: string | null // Effective date used for grouping
  capturedAt?: string | null
  uploadedAt?: string | null
  rating: 0 | 1 | 2 | 3 | 4 | 5
  picked: boolean
  rejected: boolean
  tag: ColorTag
  status: AssetStatus
  thumbSrc?: string | null
  gridImages?: GridImages | null
  /** 1024 px. */
  gridSrc?: string | null
  previewSrc?: string | null
  /** `previewSrc` is a smaller picture, as the large one is not on this phone. */
  reduced?: boolean
  /** A tiny blurred picture (ThumbHash) for a phone that may not load one. */
  placeholder?: string | null
  placeholderRatio: PlaceholderRatio
  /** Width / height of the original, if known. */
  aspectRatio?: number | null
  /** Width of the original in pixels, if known. */
  pixelWidth?: number | null
  /** Quarters by which it was turned here. The original stays as it is. */
  turn?: number
  isPreview: boolean
  previewOrder: number | null
  metadataWarnings: string[]
  pairId?: string | null
  pairedAssetId?: string | null
  pairedAssetType?: ImgType | null
  stackPrimaryAssetId?: string | null
  displayType?: string
  isStacked?: boolean
  /** The stack of the photo, if others of it are in the same list. */
  stack?: {
    coverId: string
    count: number
    open: boolean
    /** This photo is the one on top. */
    top: boolean
  }
  hasEdits?: boolean
  /** Imported from a folder for finished photos, so it is no original. */
  exported?: boolean
  /** Only this phone has it, see `shared/library/`. */
  onPhone?: boolean
  /** Whether the backup of a phone sent it. */
  source?: PhotoSource
  /** What a photo of a phone shows, see `shared/photoKinds.ts`. */
  kind?: string | null
  /** The AI suggests to delete it, see `openDiscard`. */
  aiDiscard?: boolean
}

export type DateTreeDayNode = {
  id: string
  label: string
  count: number
  year: string
  month: string
  day: string
  parentYearId: string
  parentMonthId: string
}

export type DateTreeMonthNode = {
  id: string
  label: string
  count: number
  year: string
  month: string
  parentYearId: string
  days: DateTreeDayNode[]
}

export type DateTreeYearNode = {
  id: string
  label: string
  count: number
  year: string
  months: DateTreeMonthNode[]
}

/** A year, a month of it or a day of that month in the list of dates. */
export type DateTreeNode = { id: string; year: string; month?: string; day?: string }

export type GridSelectOptions = {
  shiftKey?: boolean
  metaKey?: boolean
  ctrlKey?: boolean
}

export type WorkspaceFilterControls = {
  clientError?: string
  clients?: {
    filter: ClientFilter
    galleries: FeedbackGallery[]
    legacy: boolean
    change: (filter: ClientFilter) => void
    openGallery: (id: string) => void
    retry: () => void
  }
  minStars: 0 | 1 | 2 | 3 | 4 | 5
  setMinStars: (value: 0 | 1 | 2 | 3 | 4 | 5) => void
  filterColor: 'Any' | ColorTag
  setFilterColor: (value: 'Any' | ColorTag) => void
  showJPEG: boolean
  setShowJPEG: (value: boolean) => void
  showRAW: boolean
  setShowRAW: (value: boolean) => void
  showVideos: boolean
  setShowVideos: (value: boolean) => void
  showExports: boolean
  setShowExports: (value: boolean) => void
  /** Photos of a phone, all others, or both. */
  source: SourceFilter
  setSource: (value: SourceFilter) => void
  /** Only a project that has some needs the filter. */
  hasPhonePhotos: boolean
  onlyPicked: boolean
  setOnlyPicked: (value: boolean) => void
  hideRejected: boolean
  setHideRejected: (value: boolean) => void
  dateFilterActive: boolean
  selectedDateLabel: string | null
  clearDateFilter: () => void
  finder: PhotoFinder
  /** Photos that match all filters. Null while the search by meaning has no answer. */
  resultCount: number | null
  /** Follows the number while more photos may come. */
  resultsSoFar?: string
}

export type MobileWorkspacePanel = 'project' | 'photos' | 'edit' | 'details'

export type ProjectRef = {
  id: string
  name: string
}

export type InspectorField = {
  label: string
  value: string
}

export type MetadataSummary = {
  rating: number
  colorLabel: ColorTag
  /** Null if the photo was neither picked nor rejected. */
  pickRejectLabel: string | null
  picked: boolean
  rejected: boolean
  hasEdits: boolean
}

export type ProjectOverviewData = {
  title: string
  description: string
  client: string
  tags: string[]
  assetCount: number
  /** Without a connection: only so many are on this phone, and nobody knows the rest. */
  serverMissing?: boolean
  createdAt: string | null
}

export type CropAspectRatioId =
  'free' | 'original' | '1:1' | '5:4' | '4:3' | '3:2' | '16:9' | '2:1' | 'own'

export type CropRect = {
  x: number
  y: number
  width: number
  height: number
}

/** Changes to rating, color label, pick and reject. */
export type InteractionPatch = {
  rating?: Photo['rating']
  tag?: ColorTag
  picked?: boolean
  rejected?: boolean
}
