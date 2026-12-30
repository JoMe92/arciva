import type { AssetListItem } from '../../../shared/api/assets'
import { developmentOfEdits } from '../../../shared/api/profiles'
import { areQuickFixStatesEqual, hasQuickFixAdjustments } from './compare'
import { DEFAULT_STATE } from './defaults'
import { filmKindFromPayload } from './develop'
import type { SavedValues } from './looks'
import { quickFixStateFromApi, quickFixStateToPayload } from './payload'
import type { QuickFixState } from './types'
import { deepEqual } from './values'

export type EditSource = { get(id: string): QuickFixState | undefined }

/**
 * A selection is processed one photo at a time. Undo and redo keep the compact values
 * needed for saving, plus the first photo for the controls and a single-photo result.
 */
export class EditBatch {
  readonly recipes: Record<string, SavedValues> = {}
  first?: { id: string; state: QuickFixState }

  add(id: string, state: QuickFixState) {
    this.first ??= { id, state }
    this.recipes[id] = quickFixStateToPayload(state) ?? {}
    return this
  }
}

type Cached = { payload: unknown; state: QuickFixState }

/** A grid window, its neighbours and the open photo. The list itself has no such limit. */
export const MAX_CACHED_EDITS = 256
/** Fold small writes into the list occasionally instead of copying it on every edit. */
const MAX_CHANGES = 512

class EditCache {
  private recent = new Map<string, Cached>()
  active: string | null = null

  get(id: string, payload: unknown): QuickFixState {
    if (!payload) return DEFAULT_STATE
    const known = this.recent.get(id)
    // The complete list and later answers can repeat a recipe in a new object.
    // Compare only the photos we actually draw.
    if (known && (known.payload === payload || deepEqual(known.payload, payload)))
      return this.remember(id, payload, known.state)
    if (!Object.keys(payload).length) return DEFAULT_STATE
    const next = quickFixStateFromApi(payload) ?? DEFAULT_STATE
    // Saving can add explicit default values without changing the open photo.
    const state = known && areQuickFixStatesEqual(known.state, next) ? known.state : next
    return this.remember(id, payload, state)
  }

  remember(id: string, payload: unknown, state: QuickFixState) {
    this.recent.delete(id)
    this.recent.set(id, { payload, state })
    if (this.recent.size > MAX_CACHED_EDITS) {
      for (const oldest of this.recent.keys()) {
        if (oldest === this.active) continue
        this.recent.delete(oldest)
        break
      }
    }
    return state
  }
}

/** A complete list replaces the snapshot, so absent recipes already mean
 * unedited. A partial reply must explicitly clear any previous recipe. */
export function collectRecipes(
  items: AssetListItem[],
  current: (item: AssetListItem) => boolean,
  waitingFor: (id: string) => SavedValues | null,
  complete: boolean
) {
  const recipes = new Map<string, unknown>()
  const newer: string[] = []
  for (const item of items) {
    // The outbox can hold the only copy of a pending edit, including a reset.
    const waiting = waitingFor(item.id)
    if (!waiting && !current(item)) {
      newer.push(item.id)
      continue
    }
    const recipe = waiting ?? item.metadata_state?.edits?.quick_fix ?? null
    if (!complete || recipe !== null) recipes.set(item.id, recipe)
    else if (recipes.size) recipes.delete(item.id) // Last row wins for repeated IDs.
  }
  return { recipes, newer }
}

/**
 * Each render (and an export started there) reads its own immutable snapshot. Only the
 * cache is shared between snapshots of this project. A miss can always be rebuilt from
 * the compact recipe, including a change still waiting for the server.
 */
export class ProjectEdits implements EditSource {
  constructor(
    private readonly recipes: ReadonlyMap<string, unknown> = new Map(),
    private readonly cache = new EditCache(),
    private readonly changes: ReadonlyMap<string, unknown> = new Map()
  ) {}

  private recipe(id: string) {
    return this.changes.has(id) ? this.changes.get(id) : this.recipes.get(id)
  }

  get = (id: string) => this.cache.get(id, this.recipe(id))

  open(id: string | null) {
    this.cache.active = id
    return id ? this.get(id) : null
  }

  /** Keep the exact values just set on the controls, without a trip through the wire format. */
  remember(id: string, payload: SavedValues, state: QuickFixState) {
    this.cache.remember(id, payload, state)
  }

  filmKind(id: string) {
    const edits = this.recipe(id) as { film?: unknown } | null
    return filmKindFromPayload(edits?.film)
  }

  development = (id: string) => developmentOfEdits(this.recipe(id))

  hasEdits(id: string) {
    const state = this.get(id)
    return state !== DEFAULT_STATE && hasQuickFixAdjustments(state)
  }

  withChanges(changes: ReadonlyMap<string, unknown>) {
    if (!changes.size) return this
    if (!this.recipes.size && !this.changes.size) return new ProjectEdits(changes, this.cache)
    if (changes.size + this.changes.size <= MAX_CHANGES) {
      const next = new Map(this.changes)
      for (const [id, payload] of changes) next.set(id, payload)
      return new ProjectEdits(this.recipes, this.cache, next)
    }
    const next = this.combined()
    for (const [id, payload] of changes) next.set(id, payload)
    return new ProjectEdits(next, this.cache)
  }

  /** A complete list also forgets photos since removed. A late answer may omit newer edits. */
  withList(recipes: ReadonlyMap<string, unknown>, newer: string[]) {
    if (!newer.length) return new ProjectEdits(recipes, this.cache)
    const changes = new Map<string, unknown>()
    for (const id of newer) changes.set(id, this.recipe(id))
    return new ProjectEdits(recipes, this.cache, changes)
  }

  withDetail(id: string, payload: unknown) {
    return deepEqual(this.recipe(id) ?? null, payload)
      ? this
      : this.withChanges(new Map([[id, payload]]))
  }

  private combined() {
    const next = new Map(this.recipes)
    for (const [id, payload] of this.changes) next.set(id, payload)
    return next
  }

  follow(
    from: string,
    to: string,
    waiting: SavedValues | null = null,
    hasPhoto?: (id: string) => boolean
  ) {
    // The photo list also knows about unedited files missing from the recipe map.
    if (!this.changes.has(from) && !this.recipes.has(from) && !(waiting && hasPhoto?.(from)))
      return this
    const next = this.combined()
    // The phone's outbox has already combined waiting changes under the new ID.
    if (waiting || (!next.has(to) && !hasPhoto?.(to))) next.set(to, waiting ?? next.get(from))
    next.delete(from)
    return new ProjectEdits(next, this.cache)
  }
}
