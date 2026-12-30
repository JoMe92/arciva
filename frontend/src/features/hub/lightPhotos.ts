import { useEffect, useMemo, useSyncExternalStore } from 'react'
import {
  fetchImageHubAssets,
  type CompactPhotoList,
  type ImageHubAsset,
  type ImageHubAssetType,
} from '../../shared/api/hub'
import { NO_CONNECTION } from '../../shared/api/send'
import { bytesOf } from '../../shared/base64'
import type { HubTile } from './types'

/** They are part of the address, whose length is limited. */
const IDS_PER_REQUEST = 100
const REQUESTS_AT_ONCE = 2
/** Tiles that appear together are asked for together. */
const COLLECT_MS = 30
const RETRY_AFTER_MS = 5_000

const KINDS: ImageHubAssetType[] = ['JPEG', 'RAW', 'VIDEO']
const IMPORT_DATE = 4
/** Set by the local library of the app, see `shared/library/lists.ts`. */
const ON_PHONE = 8
const FROM_FILE = 16

/**
 * A photo of a list with hundreds of thousands of them. The list knows only what it needs
 * to lay out, group and select photos. `details` follow for photos that somebody looks at.
 *
 * Getters on the prototype keep an object small, however many there are.
 */
export class LightPhoto implements ImageHubAsset {
  details?: ImageHubAsset

  constructor(
    readonly asset_id: string,
    private readonly time: number,
    private readonly bits: number,
    readonly pair_id: string | null,
    /** Only says whether the photo is in the project that photos are chosen for. */
    readonly projects: ImageHubAsset['projects']
  ) {}

  get original_filename() {
    return ''
  }
  get type() {
    return KINDS[this.bits & 3]
  }
  get taken_at() {
    return this.bits & IMPORT_DATE ? null : new Date(this.time).toISOString()
  }
  get created_at() {
    return this.bits & IMPORT_DATE ? new Date(this.time).toISOString() : null
  }
  get on_phone() {
    return Boolean(this.bits & ON_PHONE)
  }
  get from_file() {
    return Boolean(this.bits & FROM_FILE)
  }
  get is_paired() {
    return this.pair_id !== null
  }

  /** Another object, so that whoever shows the photo notices. */
  withDetails(details: ImageHubAsset): LightPhoto {
    const photo = new LightPhoto(this.asset_id, this.time, this.bits, this.pair_id, this.projects)
    photo.details = details
    return photo
  }

  withId(id: string): LightPhoto {
    const photo = new LightPhoto(id, this.time, this.bits, this.pair_id, this.projects)
    photo.details = this.details && renamedPhoto(this.details, id)
    return photo
  }
}

/** The photo after its ID has changed, with the addresses of its pictures. */
export function renamedPhoto(photo: ImageHubAsset, to: string): ImageHubAsset {
  if (photo instanceof LightPhoto) return photo.withId(to)
  const from = photo.asset_id
  const next = (url?: string | null) => url?.replace(from, to) ?? url
  return {
    ...photo,
    asset_id: to,
    thumb_url: next(photo.thumb_url),
    medium_url: next(photo.medium_url),
    grid_url: next(photo.grid_url),
    preview_url: next(photo.preview_url),
  }
}

/** All that is known of a photo at the moment. */
export const knownPhoto = (photo: ImageHubAsset): ImageHubAsset =>
  photo instanceof LightPhoto ? (photo.details ?? photo) : photo

/** Whether name, picture and projects of the photo are still missing. */
export const isUnknown = (photo: ImageHubAsset): boolean =>
  photo instanceof LightPhoto && !photo.details

/** A photo as it is known, after a change of it. What is not known yet follows later. */
export function changedPhoto(
  photo: ImageHubAsset,
  change: (known: ImageHubAsset) => ImageHubAsset
): ImageHubAsset {
  if (!(photo instanceof LightPhoto)) return change(photo)
  return photo.details ? photo.withDetails(change(photo.details)) : photo
}

/** The tile with all that is known of its photos. */
export function knownTile(tile: HubTile): HubTile {
  return withKnownPhotos(
    tile,
    knownPhoto(tile.primary),
    tile.secondary && knownPhoto(tile.secondary)
  )
}

function withKnownPhotos<T extends HubTile>(
  tile: T,
  primary: ImageHubAsset,
  secondary?: ImageHubAsset
): T {
  if (primary === tile.primary && secondary === tile.secondary) return tile
  // The IDs of a single photo are a getter on the prototype.
  return { ...tile, assetIds: tile.assetIds, primary, secondary }
}

const ID_LENGTH = 36
const HEX = new TextEncoder().encode('0123456789abcdef')

/**
 * All ids, one after the other, in a single text. A library can have hundreds of thousands,
 * and putting each together from its parts takes several times as long as cutting it out.
 */
function idsOf(bytes: Uint8Array): (position: number) => string {
  const count = Math.floor(bytes.length / 16)
  const letters = new Uint8Array(count * ID_LENGTH)
  let to = 0
  for (let from = 0; from < count * 16; from += 1) {
    const index = from & 15
    if (index === 4 || index === 6 || index === 8 || index === 10) letters[to++] = 45 // -
    letters[to++] = HEX[bytes[from] >> 4]
    letters[to++] = HEX[bytes[from] & 15]
  }
  const text = new TextDecoder().decode(letters)
  return (position) => text.slice(position * ID_LENGTH, (position + 1) * ID_LENGTH)
}

// Blocks start on a three-byte boundary in every column, so their Base64
// can be decoded independently. Only the final block can contain padding.
const PHOTOS_PER_BLOCK = 4095
const WORK_MS = 8

function block(text: string, first: number, width: number) {
  const start = (first / 3) * 4 * width
  return bytesOf(text.slice(start, start + (PHOTOS_PER_BLOCK / 3) * 4 * width))
}

/**
 * Server and phone emit positions in ascending order. Read once per photo,
 * in order, to avoid expanding a sparse column into a full index.
 */
function offsets(text: string) {
  if (!text) return
  const positions = new Uint32Array(bytesOf(text).buffer)
  for (let i = 1; i < positions.length; i++) {
    if (positions[i] > positions[i - 1]) continue
    // For unordered positions, preserve the original last-entry-wins semantics.
    const indices = new Map<number, number>()
    positions.forEach((position, index) => indices.set(position, index))
    return (position: number) => indices.get(position)
  }
  let next = 0
  return (position: number) => (positions[next] === position ? next++ : undefined)
}

/** Pair IDs occupy their own blocks because not every photo has a pair. */
function pairIds(text: string) {
  const blocks: ReturnType<typeof idsOf>[] = []
  return (index: number) => {
    const blockIndex = Math.floor(index / PHOTOS_PER_BLOCK)
    const first = blockIndex * PHOTOS_PER_BLOCK
    const idAt = (blocks[blockIndex] ??= idsOf(block(text, first, 16)))
    return idAt(index - first)
  }
}

export async function unpackPhotos(
  list: CompactPhotoList,
  memberOf?: string | null,
  signal?: AbortSignal
): Promise<LightPhoto[]> {
  signal?.throwIfAborted()
  let started = performance.now()
  const paired = offsets(list.paired)
  const pairIdAt = pairIds(list.pairs)
  const members = memberOf ? offsets(list.members) : undefined
  const membership = memberOf ? [{ project_id: memberOf, title: '', linked_at: '' }] : undefined
  const photos = new Array<LightPhoto>(list.count)
  for (let first = 0; first < list.count; first += PHOTOS_PER_BLOCK) {
    if (performance.now() - started >= WORK_MS) {
      await new Promise<void>((resume) => setTimeout(resume, 0))
      signal?.throwIfAborted()
      started = performance.now()
    }
    const end = Math.min(first + PHOTOS_PER_BLOCK, list.count)
    const idAt = idsOf(block(list.ids, first, 16))
    const times = new Float64Array(block(list.times, first, 8).buffer)
    const kinds = block(list.kinds, first, 1)
    for (let position = first; position < end; position++) {
      const index = position - first
      const pair = paired?.(position)
      photos[position] = new LightPhoto(
        idAt(index),
        times[index],
        kinds[index],
        pair === undefined ? null : pairIdAt(pair),
        members?.(position) === undefined ? undefined : membership
      )
    }
  }
  return photos
}

/** Photos that are shown without details, with the project whose ratings come first. */
const wanted = new Map<LightPhoto, string | undefined>()
const asked = new Set<LightPhoto>()
/** Those whose details could not be loaded the last time. */
const missed = new WeakSet<ImageHubAsset>()
const listeners = new Set<() => void>()
let running = 0
let timer: number | undefined

function plan(delay: number) {
  if (timer !== undefined) return
  timer = window.setTimeout(() => {
    timer = undefined
    while (running < REQUESTS_AT_ONCE && askForSome());
  }, delay)
}

function askForSome(): boolean {
  const open = [...wanted].filter(([photo]) => !asked.has(photo) && !photo.details)
  if (!open.length) return false
  // Those that came last are on the screen now.
  const projectId = open[open.length - 1][1]
  const photos = open
    .filter(([, project]) => project === projectId)
    .slice(-IDS_PER_REQUEST)
    .map(([photo]) => photo)
  photos.forEach((photo) => asked.add(photo))
  running += 1
  void loadDetails(photos, projectId)
    .then(
      () => {
        photos.forEach((photo) => wanted.delete(photo))
        return 0
      },
      () => {
        photos.forEach((photo) => missed.add(photo))
        listeners.forEach((listener) => listener())
        return RETRY_AFTER_MS
      }
    )
    .then((delay) => {
      photos.forEach((photo) => asked.delete(photo))
      running -= 1
      plan(delay)
    })
  return true
}

async function loadDetails(photos: LightPhoto[], projectId?: string) {
  const ids = photos.map((photo) => photo.asset_id)
  const { assets, server_missing } = await fetchImageHubAssets({
    mode: 'all',
    projectId,
    limit: ids.length,
    filters: { ids },
  })
  const found = new Map(assets.map((asset) => [asset.asset_id, asset]))
  for (const photo of photos) photo.details = found.get(photo.asset_id) ?? photo.details
  listeners.forEach((listener) => listener())
  // Without a connection, the phone only knows its own. The others are asked for again.
  if (server_missing && photos.some((photo) => !photo.details)) throw new Error(NO_CONNECTION)
}

/** The photos with their details, for those who cannot do without. */
export async function withDetails(photos: ImageHubAsset[]): Promise<ImageHubAsset[]> {
  const missing = photos.filter(
    (photo): photo is LightPhoto => photo instanceof LightPhoto && !photo.details
  )
  for (let start = 0; start < missing.length; start += IDS_PER_REQUEST)
    await loadDetails(missing.slice(start, start + IDS_PER_REQUEST))
  return photos.map(knownPhoto)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether nobody can say what this photo is, for example without a connection. */
export const useIsMissed = (photo: ImageHubAsset) =>
  useSyncExternalStore(subscribe, () => isUnknown(photo) && missed.has(photo))

/** Loads the details of a tile as long as it is shown. */
export function useKnownTile<T extends HubTile | undefined>(
  tile: T,
  { projectId, passing }: { projectId?: string; passing?: boolean } = {}
): T {
  const primary = useSyncExternalStore(subscribe, () => tile && knownPhoto(tile.primary))
  const secondary = useSyncExternalStore(
    subscribe,
    () => tile?.secondary && knownPhoto(tile.secondary)
  )
  useEffect(() => {
    if (passing) return
    const missing = [tile?.primary, tile?.secondary].filter(
      (photo): photo is LightPhoto => photo instanceof LightPhoto && !photo.details
    )
    if (!missing.length) return
    missing.forEach((photo) => wanted.set(photo, projectId))
    plan(COLLECT_MS)
    return () => missing.forEach((photo) => wanted.delete(photo))
  }, [passing, projectId, tile])
  return useMemo(
    () => (tile && primary ? withKnownPhotos(tile, primary, secondary) : tile),
    [primary, secondary, tile]
  )
}
