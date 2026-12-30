import { newId } from '../newId'
import type { Entry } from './outbox'

export const STORAGE_KEY = 'arciva:unsaved:'
export const PAGE = newId()
let sequence = 0

export const keyOf = (kind: Entry['kind'], projectId: string, assetId: string) =>
  `${kind}/${projectId}/${assetId}`

/** Keep the same arrays that earlier pages and the app can read. A large mask gets its own. */
const GROUP_SIZE = 32
const GROUP_CHARS = 16_384
type Group = { storage: Storage; key: string; text: string; ids: string[] }

/** If both stores are full, a change must still survive a logout and the next login here. */
const unsaved = new Map<string, Entry[]>()
export const hasUnsaved = () => unsaved.size > 0

const idOf = (entry: Entry) => keyOf(entry.kind, entry.projectId, entry.assetId)
const isEntry = (entry: Entry) =>
  entry &&
  typeof entry.assetId === 'string' &&
  typeof entry.projectId === 'string' &&
  Number.isFinite(entry.at) &&
  ((entry.kind === 'edits' && entry.adjustments) || (entry.kind === 'marks' && entry.marks))

/**
 * A page writes a fresh key before retiring an earlier one. This also protects a newer
 * change by another tab while the app is taking over what was in the browser.
 */
export class BrowserChanges {
  private readonly user: string
  private readonly groups = new Map<string, Set<Group>>()
  private readonly encoded = new WeakMap<Entry, string>()
  private lastSingle?: string
  readonly dirty = new Set<string>()

  constructor(user: string) {
    this.user = user
  }

  private remember(group: Group) {
    for (const id of group.ids) {
      const earlier = this.groups.get(id)
      if (earlier) earlier.add(group)
      else this.groups.set(id, new Set([group]))
    }
  }

  /** Reading is synchronous. The first view of a project already needs these changes. */
  read(): Entry[] {
    const found: Entry[] = []
    const prefix = `${STORAGE_KEY}${this.user}:`
    for (const area of ['localStorage', 'sessionStorage'] as const) {
      try {
        const storage = window[area]
        for (const key of Object.keys(storage)) {
          if (!key.startsWith(prefix) || key.slice(prefix.length).includes(':')) continue
          try {
            const text = storage.getItem(key)
            if (!text) continue
            const list: Entry[] = JSON.parse(text)
            // An unreadable list is never a candidate for cleanup.
            if (!Array.isArray(list) || !list.every(isEntry)) continue
            const ids = list.map(idOf)
            this.remember({ storage, key, text, ids })
            if (area === 'sessionStorage') ids.forEach((id) => this.dirty.add(id))
            for (const entry of list) found.push(entry)
          } catch (error) {
            console.error('Earlier changes could not be read', error)
          }
        }
      } catch {
        // Access to either store can be disabled independently.
      }
    }
    for (const entry of unsaved.get(this.user) ?? []) {
      found.push(entry)
      this.dirty.add(idOf(entry))
    }
    // Several pages can have changed different marks of the same photo.
    return found.sort((a, b) => a.at - b.at)
  }

  private forget(group: Group) {
    const { storage, key, text, ids } = group
    // Older pages can still replace a whole list at the same key.
    try {
      if (storage.getItem(key) === text) storage.removeItem(key)
    } catch {
      // Already saved elsewhere. A later start can safely send it again.
    }
    for (const id of ids) {
      const groups = this.groups.get(id)
      groups?.delete(group)
      if (groups?.size === 0) this.groups.delete(id)
    }
  }

  /** Only after the native store has committed the changes. */
  takenOver() {
    unsaved.delete(this.user)
    for (const groups of this.groups.values()) {
      for (const group of groups) this.forget(group)
    }
  }

  private write(ids: string[], parts: string[], previous: Set<Group>) {
    const text = `[${parts.join(',')}]`
    // A previous attempt can have stopped halfway through a batch at the quota.
    for (const group of this.groups.get(ids[0]) ?? []) {
      if (
        group.storage === localStorage &&
        group.text === text &&
        localStorage.getItem(group.key) === text
      ) {
        previous.delete(group)
        return
      }
    }
    const key = `${STORAGE_KEY}${this.user}:${PAGE}-${++sequence}`
    localStorage.setItem(key, text)
    this.remember({ storage: localStorage, key, text, ids })
  }

  save(entries: Map<string, Entry>, rebased: boolean) {
    if (!this.dirty.size) return
    const previous = new Set<Group>()
    let changed = this.dirty
    // Separate a photo edited repeatedly, without making one key per photo
    // when stepping through a list and rating each one just once.
    const single = this.dirty.size === 1 ? this.dirty.values().next().value : undefined
    const repeated = single !== undefined && single === this.lastSingle
    this.lastSingle = single
    try {
      for (const id of this.dirty) {
        for (const group of this.groups.get(id) ?? []) {
          if (previous.has(group)) continue
          // Older releases stored one potentially huge list. Leave it in place
          // underneath new edits, but retire it on a removal or a new basis.
          // Otherwise together() would restore the basis from before confirmation.
          if (
            !rebased &&
            group.ids.length > GROUP_SIZE &&
            entries.has(id) &&
            group.storage === localStorage
          )
            continue
          previous.add(group)
          // Another tab may already have replaced this group. Copying its
          // neighbours back from here would bring back stale edits.
          if (group.storage.getItem(group.key) !== group.text) continue
          for (const other of group.ids) {
            if (changed.has(other)) continue
            // On a quota error only the original changes belong in the fallback.
            if (changed === this.dirty) changed = new Set(this.dirty)
            changed.add(other)
          }
        }
      }

      let ids: string[] = []
      let parts: string[] = []
      let length = 0
      for (const id of changed) {
        const entry = entries.get(id)
        if (!entry) continue
        // Every revision is a new object, including a change to its basis.
        const text = this.encoded.get(entry) ?? JSON.stringify(entry)
        // Large masks always occupy their own key and never need a second cached copy.
        if (text.length < GROUP_CHARS) this.encoded.set(entry, text)
        if (
          ids.length &&
          ((repeated && ids[0] === single) ||
            ids.length >= GROUP_SIZE ||
            length + text.length > GROUP_CHARS)
        ) {
          this.write(ids, parts, previous)
          ids = []
          parts = []
          length = 0
        }
        ids.push(id)
        parts.push(text)
        length += text.length + 1
      }
      if (ids.length) this.write(ids, parts, previous)
      for (const group of previous) this.forget(group)
      unsaved.delete(this.user)
      this.dirty.clear()
    } catch {
      // Keep every earlier copy. The tab's own storage can still survive a reload,
      // but closing the tab would lose it, so continue to warn and retry.
      const waiting: Entry[] = []
      for (const id of this.dirty) {
        const entry = entries.get(id)
        if (entry) waiting.push(entry)
      }
      if (!waiting.length) {
        unsaved.delete(this.user)
        return
      }
      unsaved.set(this.user, waiting)
      try {
        const key = `${STORAGE_KEY}${this.user}:${PAGE}-overflow`
        const text = JSON.stringify(waiting)
        sessionStorage.setItem(key, text)
        for (const group of previous) {
          if (group.storage !== sessionStorage || group.key !== key) continue
          if (group.text === text) return
          this.forget(group)
        }
        this.remember({ storage: sessionStorage, key, text, ids: waiting.map(idOf) })
      } catch {
        // Only the in-memory copy is left.
      }
    }
  }
}
