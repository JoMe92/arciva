import type { AssetDetail, AssetListItem, MetadataState } from '../api/assets'
import type { ImageHubAsset, ImageHubAssetType } from '../api/hub'
import { isRawFile, isVideoFile, RAW, VIDEOS } from '../photoFiles'
import type { Library } from './library'
import type { Value } from './rows'

/** Photos of the phone in the form in which the server lists its own. */

export type PhotoRow = {
  id: string
  state: string
  sha256: string | null
  name: string | null
  type: string | null
  size: number | null
  width: number | null
  height: number | null
  taken: number | null
  added: number | null
  kind: string | null
  onServer: number
}

/** A photo in a project. */
export type LinkRow = {
  project: string
  photo: string
  rating: number | null
  label: string | null
  flag: string | null
  editsJson: string | null
  addedAt: number | null
  updatedAt: number | null
}
export type LinkedRow = PhotoRow & LinkRow

const PHOTO =
  'photos.id, photos.state, photos.sha256, photos.name, photos.type, photos.size, photos.width, ' +
  'photos.height, photos.taken, photos.added, photos.kind, photos.onServer'
const LINK =
  'link.project, link.photo, link.rating, link.label, link.flag, link.editsJson, link.addedAt, ' +
  'link.updatedAt'

/** Photos whose file is on the phone. Values: the scope. */
export const HERE = "photos.scope = ? AND photos.state = 'here'"
/** What only the phone has. Values: the scope. */
export const ONLY_HERE = `${HERE} AND photos.onServer = 0`

/**
 * Photos of a project that its list on the server lacks. The server may have the photo already,
 * but not yet in this project. Values: the scope and the project.
 */
export const IN_PROJECT =
  "photos.scope = ? AND link.project = ? AND photos.state = 'here' AND (photos.onServer = 0 OR " +
  'EXISTS (SELECT 1 FROM changes WHERE changes.photo = photos.id AND changes.scope = photos.scope ' +
  "AND changes.kind = 'link' AND changes.project = link.project))"

/** The same if the answer of the server is an old one, which may lack what has arrived since. */
export const IN_OLD_PROJECT = "photos.scope = ? AND link.project = ? AND photos.state = 'here'"

/**
 * `CROSS` keeps this order. SQLite would rather go through all photos of the scope for each project,
 * which takes minutes with 50,000 photos and 1,500 projects.
 */
export const FROM_LINKS = 'FROM inProjects link CROSS JOIN photos ON photos.id = link.photo'

/** What the clock showed, which the server writes as if it were UTC. */
export const wallMilliseconds = (time: number) => time - new Date(time).getTimezoneOffset() * 60_000
export const wallTime = (time: number) => new Date(wallMilliseconds(time)).toISOString()
export const utcTime = (time: number | null) => new Date(time ?? 0).toISOString()

export const picture = (id: string, size: 256 | 512 | 1024 | 2048) =>
  `/_phone/library/${id}?size=${size}`

const urlsOf = (id: string) => ({
  thumb_url: picture(id, 256),
  medium_url: picture(id, 512),
  grid_url: picture(id, 1024),
  preview_url: picture(id, 2048),
})

export const typeOf = ({ name, type }: Pick<PhotoRow, 'name' | 'type'>): ImageHubAssetType =>
  type?.startsWith('video/') || isVideoFile(name ?? '')
    ? 'VIDEO'
    : isRawFile(name ?? '')
      ? 'RAW'
      : 'JPEG'

const endsWith = (endings: string[]) =>
  `(${endings.map((ending) => `photos.name LIKE '%.${ending}'`).join(' OR ')})`
const IS_VIDEO = `(coalesce(photos.type, '') LIKE 'video/%' OR ${endsWith(VIDEOS)})`
/** `typeOf` for SQLite. */
export const TYPE = `CASE WHEN ${IS_VIDEO} THEN 'VIDEO' WHEN ${endsWith(RAW)} THEN 'RAW' ELSE 'JPEG' END`

type Edits = Record<string, unknown>

export function editsOf(json: string | null): Edits | null {
  if (!json) return null
  try {
    const edits = JSON.parse(json) as Edits | null
    return edits && Object.keys(edits).length ? edits : null
  } catch {
    return null
  }
}
export const adjustmentsOf = (json: string | null) =>
  (editsOf(json)?.quick_fix as Edits | undefined) ?? null

export type MarkValues = {
  rating: number
  color_label: NonNullable<AssetListItem['color_label']>
  picked: boolean
  rejected: boolean
}
export const marksOf = (link: Pick<LinkRow, 'rating' | 'label' | 'flag'>): MarkValues => ({
  rating: link.rating ?? 0,
  color_label: (link.label ?? 'None') as MarkValues['color_label'],
  picked: link.flag === 'picked',
  rejected: link.flag === 'rejected',
})

/** The name without folder and ending. */
const stemOf = (name: string) => name.replace(/(.)\.[^.]*$/, '$1').trim() || null

export function listItem(photo: LinkedRow): AssetListItem {
  const edits = editsOf(photo.editsJson)
  return {
    id: photo.id,
    status: 'READY',
    taken_at: wallTime(photo.taken ?? 0),
    ...urlsOf(photo.id),
    original_filename: photo.name,
    metadata_warnings: [],
    created_at: utcTime(photo.added),
    width: photo.width,
    height: photo.height,
    is_preview: false,
    preview_order: null,
    basename: stemOf(photo.name ?? ''),
    pair_id: null,
    pair_role: null,
    paired_asset_id: null,
    paired_asset_type: null,
    stack_primary_asset_id: photo.id,
    ...marksOf(photo),
    metadata_source_project_id: null,
    metadata_state: edits && { edits },
    exported: false,
    turn: 0,
    source: 'phone',
    kind: photo.kind,
    on_phone: true,
  }
}

/** Neither a photo in a project nor its state has an ID of its own on the phone. */
export const stateOf = (link: LinkRow): MetadataState => ({
  id: link.photo,
  link_id: link.photo,
  project_id: link.project,
  ...marksOf(link),
  rating_basis: null,
  edits: editsOf(link.editsJson),
  source_project_id: null,
  created_at: utcTime(link.addedAt),
  updated_at: utcTime(link.updatedAt ?? link.addedAt),
})

export function detail(photo: PhotoRow, link?: LinkRow): AssetDetail {
  return {
    id: photo.id,
    status: 'READY',
    original_filename: photo.name ?? '',
    mime: photo.type ?? '',
    size_bytes: photo.size ?? 0,
    width: photo.width,
    height: photo.height,
    taken_at: wallTime(photo.taken ?? 0),
    storage_uri: null,
    sha256: photo.sha256,
    reference_count: 1,
    queued_at: null,
    processing_started_at: null,
    completed_at: null,
    last_error: null,
    metadata_warnings: [],
    thumb_url: picture(photo.id, 256),
    preview_url: picture(photo.id, 2048),
    derivatives: [],
    metadata: null,
    title: null,
    description: null,
    keywords: [],
    copyright: null,
    film: null,
    latitude: null,
    longitude: null,
    ...marksOf(link ?? { rating: null, label: null, flag: null }),
    metadata_state: link ? stateOf(link) : null,
    format: typeOf(photo),
    pixel_format: null,
    pixel_hash: null,
    folders: [],
    exported: false,
    source: 'phone',
    kind: photo.kind,
    on_phone: !photo.onServer,
  }
}

type Ref = NonNullable<ImageHubAsset['projects']>[number]
type RefRow = LinkRow & { title: string | null }

/** Photos of the library with their projects. The project `first` comes first. */
export async function hubItems(
  lib: Library,
  photos: PhotoRow[],
  first?: string | null
): Promise<ImageHubAsset[]> {
  const links = await lib.rowsOf<RefRow>(
    photos.map(({ id }) => id),
    `SELECT ${LINK}, projects.title FROM inProjects link
     JOIN projects ON projects.id = link.project AND projects.gone = 0 AND projects.scope = ?
     WHERE link.photo IN (IN) ORDER BY link.addedAt DESC`,
    lib.scope
  )
  const refs = new Map<string, Ref[]>()
  for (const link of links) {
    const ref: Ref = {
      project_id: link.project,
      title: link.title ?? '',
      linked_at: utcTime(link.addedAt),
      metadata_state: stateOf(link),
    }
    const known = refs.get(link.photo) ?? []
    refs.set(link.photo, link.project === first ? [ref, ...known] : [...known, ref])
  }
  photos.forEach(({ id }) => lib.seen.add(id))
  return photos.map((photo) => {
    const projects = refs.get(photo.id) ?? []
    const state = projects[0]?.metadata_state as MetadataState | undefined
    return {
      asset_id: photo.id,
      original_filename: photo.name ?? '',
      type: typeOf(photo),
      exported: false,
      broken: false,
      width: photo.width,
      height: photo.height,
      created_at: utcTime(photo.added),
      taken_at: wallTime(photo.taken ?? 0),
      ...urlsOf(photo.id),
      is_paired: false,
      pair_id: null,
      ai_rating: null,
      ai_pick: false,
      rating: state?.rating ?? 0,
      label: state?.color_label ?? 'None',
      projects,
      source: 'phone',
      kind: photo.kind,
      on_phone: !photo.onServer,
      ...(photo.onServer && { from_file: true }),
    }
  })
}

export const photosById = (lib: Library, ids: readonly string[]) =>
  lib.rowsOf<PhotoRow>(
    ids,
    `SELECT ${PHOTO} FROM photos WHERE photos.scope = ? AND photos.id IN (IN)`,
    lib.scope
  )

export const photoPage = (
  lib: Library,
  { where, values, order }: { where: string; values: Value[]; order: string },
  limit: number,
  offset: number
) =>
  lib.rows<PhotoRow>(
    `SELECT ${PHOTO} FROM photos WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...values,
    limit,
    offset
  )

export type PhotoSort = 'newest' | 'oldest' | 'added' | 'name'

const ORDERS: Record<PhotoSort, string> = {
  newest: 'photos.taken DESC, photos.name DESC, photos.id',
  oldest: 'photos.taken, photos.name, photos.id',
  added: 'link.addedAt DESC, photos.taken DESC, photos.id',
  name: 'lower(photos.name), photos.id',
}

/** The photos of the phone in a project. */
export async function linkedPhotos(
  lib: Library,
  project: string,
  sort: PhotoSort,
  { limit, old }: { limit?: number; old?: boolean } = {}
): Promise<LinkedRow[]> {
  const sql = `SELECT ${PHOTO}, ${LINK} ${FROM_LINKS} WHERE ${
    old ? IN_OLD_PROJECT : IN_PROJECT
  } ORDER BY ${ORDERS[sort]}`
  const found = limit
    ? await lib.rows<LinkedRow>(`${sql} LIMIT ?`, lib.scope, project, limit)
    : await lib.allRows<LinkedRow>(sql, lib.scope, project)
  found.forEach(({ id }) => lib.seen.add(id))
  return found
}

/** These photos in the project, whoever has them, in the order of `ids`. */
export async function linkedById(
  lib: Library,
  project: string,
  ids: readonly string[]
): Promise<LinkedRow[]> {
  const found = await lib.rowsOf<LinkedRow>(
    ids,
    `SELECT ${PHOTO}, ${LINK} ${FROM_LINKS}
     WHERE photos.scope = ? AND link.project = ? AND photos.id IN (IN)`,
    lib.scope,
    project
  )
  const byId = new Map(found.map((row) => [row.id, row]))
  return ids.flatMap((id) => byId.get(id) ?? [])
}

export const linkOf = (lib: Library, project: string, photo: string) =>
  lib.one<LinkRow>(
    `SELECT ${LINK} ${FROM_LINKS} WHERE photos.scope = ? AND link.project = ? AND link.photo = ?`,
    lib.scope,
    project,
    photo
  )

export async function countLinked(lib: Library, project: string, old = false): Promise<number> {
  const row = await lib.one<{ n: number }>(
    `SELECT count(*) AS n ${FROM_LINKS} WHERE ${old ? IN_OLD_PROJECT : IN_PROJECT}`,
    lib.scope,
    project
  )
  return row?.n ?? 0
}
