import type { ImageHubAssetFilters } from '../api/hub'
import type { RequestError } from '../api/request'
import { needsServer } from '../native'
import { ONLY_ON_SERVER } from './reply'

/**
 * What a server does and the local library does not, as named in design.md ("Hidden in the first
 * step"). Everything that is not in this list works for photos of the phone as well.
 */
export type ServerAbility =
  | 'auto'
  | 'film-analysis'
  /** Zoom beyond the preview. */
  | 'full-size'
  | 'objects'
  | 'fill'
  | 'dust'
  | 'turn'
  | 'masks'
  | 'retouch'
  | 'server-export'
  | 'develop-raw'
  | 'cover'
  /** Title, keywords, date, place, source and the data of a film. */
  | 'details'
  | 'trash'
  | 'remove-from-project'
  | 'delete-project'
  | 'stacks'
  | 'galleries'
  | 'creations'
  | 'ai'
  /** Files that the user chooses. Without a server, photos come from the albums of the phone. */
  | 'import'
  /** By words, by folders, and saved searches of the library. */
  | 'search'
  /** Login, other devices, the backup, and everything else that is about the server itself. */
  | 'server'

/** Of these, a phone alone can do some by itself. */
const ALONE_TOO: ServerAbility[] = ['remove-from-project', 'delete-project']

type MaybeOnPhone = { on_phone?: boolean } | null | undefined

/**
 * Whether this can be offered for all of these photos. In a browser, and for photos of a server,
 * always.
 */
export const canDo = (ability: ServerAbility, ...photos: MaybeOnPhone[]): boolean =>
  needsServer() ? ALONE_TOO.includes(ability) : !photos.some((photo) => photo?.on_phone)

/** The library has answered that only a server can do this. */
export const needsServerError = (error: unknown) =>
  (error as Partial<RequestError> | null)?.status === ONLY_ON_SERVER

/** What the phone does not know of its photos. With one of them, only the server answers. */
const SERVER_ONLY = [
  'search',
  'cameras',
  'lenses',
  'things',
  'subjects',
  'aiPicks',
  'aiDiscards',
  'area',
] as const

const isSet = (value: unknown) =>
  Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null && value !== ''

/** Whether these filters leave out all photos that only the phone has. */
export const needsServerFor = (filters: ImageHubAssetFilters | undefined) =>
  Boolean(filters && SERVER_ONLY.some((name) => isSet(filters[name]) && filters[name] !== false))
