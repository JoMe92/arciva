import { lost } from '../../api/__tests__/oldEdits'
import { NEW_EDITS } from '../../api/newEdits'
import { vi } from 'vitest'
import type { PhotoChange } from '../../api/deviceChanges'

/** As much of the server as these tests need. The real one is compared in `answers.test.ts`. */

type Marks = { rating: number; color_label: string; flag: string; edits: object | null }
type Data = { client: string | null; note: string | null; tags: string[]; archived: boolean }
type Photo = { sha: string; taken: number; state: 'present' | 'trashed' | 'deleted' }

const NOTHING: Marks = { rating: 0, color_label: 'None', flag: 'none', edits: null }

/** What the app keeps, as far as these tests ask for it. */
const LISTS =
  /^\/(auth\/me|v1\/(projects(\/[^/]+(\/assets(\/order)?)?)?|assets\/[^/]+(\/projects)?|image-hub\/(assets(\/compact)?|projects)))$/

export class FakeServer {
  offline = false
  /** The app answers instead, as it does while the server cannot be reached. */
  away = false
  /** There is no connection. The app says what it has kept, or that it has not, as `OfflineServer.kt`. */
  cut = false
  /** Whose answers they are, and the addresses with everything behind them. */
  readonly kept = new Map<string, string>()
  /** Who is logged in. */
  account = 'account'
  /** What an app that is newer asks for. */
  features = [NEW_EDITS]
  /** An answer to that question that is none. */
  featuresStatus = 200
  /** What the next question for changes in the library names. */
  changed: string[] = []
  readonly projects = new Map<
    string,
    { title: string; data: Data; photos: Map<string, Marks>; markedAt: Map<string, number> }
  >()
  readonly photos = new Map<string, Photo>()
  /** Photos that the server has turned, in quarters. */
  readonly turns = new Map<string, number>()
  readonly versions: { photo: string; name: string }[] = []
  /** What the real one would not accept in a request, with a 422. */
  refuses: RegExp | null = null
  readonly calls: { method: string; path: string; body: Record<string, unknown> }[] = []

  constructor() {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (this.offline) throw new TypeError('Failed to fetch')
      if (this.away)
        return new Response('{"detail":"The server does not answer."}', { status: 504 })
      const { pathname, searchParams, search } = new URL(url, 'http://localhost')
      const isQuestion = (init?.method ?? 'GET') === 'GET'
      const address = `${this.account} ${pathname}${search}`
      if (this.cut) {
        const kept = this.kept.get(address)
        if (!isQuestion || !LISTS.test(pathname)) return new Response('{}', { status: 504 })
        return kept
          ? new Response(kept, { headers: { 'X-Arciva-Kept': '1' } })
          : new Response('{"detail":"There is no connection."}', {
              status: 503,
              headers: { 'X-Arciva-Not-Kept': '1' },
            })
      }
      const body = JSON.parse((init?.body as string) ?? '{}')
      const method = init?.method ?? 'GET'
      this.calls.push({ method, path: pathname, body })
      if (this.refuses?.test((init?.body as string) ?? ''))
        return new Response('{"detail":"Invalid"}', { status: 422 })
      const answer = this.answer(method, pathname, searchParams, body)
      const [status, content] = answer ?? [404, { detail: 'Not found' }]
      if (isQuestion && status === 200) this.kept.set(address, JSON.stringify(content))
      return new Response(status === 204 ? null : JSON.stringify(content), { status })
    })
  }

  project(id: string, title = 'Trip', data: Partial<Data> = {}) {
    this.projects.set(id, {
      title,
      data: { client: null, note: null, tags: [], archived: false, ...data },
      photos: new Map(),
      markedAt: new Map(),
    })
  }
  photo(
    id: string,
    taken: number,
    {
      project,
      sha = `sha-${id}`,
      ...marks
    }: Partial<Marks> & { project?: string; sha?: string } = {}
  ) {
    this.photos.set(id, { sha, taken, state: 'present' })
    if (project) this.projects.get(project)!.photos.set(id, { ...NOTHING, ...marks })
  }
  marks = (project: string, photo: string) => this.projects.get(project)?.photos.get(photo)
  asked = (method: string, path: RegExp) =>
    this.calls.filter((call) => call.method === method && path.test(call.path))

  private item(id: string, marks: Marks = NOTHING) {
    const { taken } = this.photos.get(id)!
    const { rating, color_label, flag, edits } = marks
    const state = { rating, color_label, picked: flag === 'picked', rejected: flag === 'rejected' }
    return {
      id,
      original_filename: `${id.slice(0, 4)}.jpg`,
      taken_at: new Date(taken).toISOString(),
      created_at: new Date(taken).toISOString(),
      ...state,
      metadata_state: edits && { ...state, edits },
      turn: this.turns.get(id) ?? 0,
    }
  }

  private out = (id: string) => {
    const { title, data, photos } = this.projects.get(id)!
    return {
      id,
      title,
      ...data,
      asset_count: photos.size,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      preview_images: [],
    }
  }

  /** An older server says nothing about what it does not know. */
  private keep = <T>(edits: T): T => (this.features.includes(NEW_EDITS) ? edits : lost(edits))

  /** As `_apply_marks` in `device_changes.py`: one time for all marks. */
  private mergeMarks(id: string, photo: string, change: NonNullable<PhotoChange['marks']>) {
    const { photos, markedAt } = this.projects.get(id)!
    const known = photos.get(photo)!
    const [at, before] = [Date.parse(change.changed_at), markedAt.get(photo) ?? 0]
    for (const name of ['rating', 'color_label', 'flag'] as const)
      if (change.now[name] !== undefined && (at >= before || change.base[name] === known[name]))
        Object.assign(known, { [name]: change.now[name] })
    markedAt.set(photo, Math.max(at, before))
  }

  private answer(
    method: string,
    path: string,
    query: URLSearchParams,

    body: any
  ): [number, unknown] | null {
    const ok = (content: unknown): [number, unknown] => [200, content]
    if (path === '/auth/me') return ok({ id: this.account, email: '' })
    if (path === '/v1/features') return [this.featuresStatus, { features: this.features }]
    if (path === '/v1/projects') {
      if (method === 'GET') return ok([...this.projects.keys()].map(this.out))
      if (!this.projects.has(body.id)) {
        const { id, title, ...data } = body
        this.project(id, title, data)
      }
      return [201, this.out(body.id)]
    }
    if (path === '/v1/uploads/check')
      return ok({
        files: body.checksums.map((sha: string) => {
          const found = [...this.photos].find(([, photo]) => photo.sha === sha)
          return found
            ? { state: found[1].state, asset_id: found[1].state === 'present' ? found[0] : null }
            : { state: 'missing', asset_id: null }
        }),
      })
    if (path === '/v1/device-changes')
      return ok(
        (body.photos as PhotoChange[]).map(({ project_id, asset_id, marks, edits }) => {
          const known = this.marks(project_id, asset_id)
          if (!known) return { project_id, asset_id, result: 'gone' }
          if (marks) this.mergeMarks(project_id, asset_id, marks)
          if (edits) known.edits = edits.now && { quick_fix: this.keep(edits.now) }
          return { project_id, asset_id, result: 'saved', version: null }
        })
      )
    if (path === '/v1/image-hub/assets') return ok(this.page(query))
    if (path === '/v1/image-hub/assets/compact') return ok(this.compact(query))
    if (path === '/v1/image-hub/changes')
      return ok({
        until: `${this.calls.length}`,
        complete: true,
        processing: 0,
        developing: 0,
        ids: this.changed,
      })
    if (path === '/v1/looks' && method === 'PUT') return ok({ id: 'l', ...body })
    const photo = /^\/v1\/assets\/([^/]+)$/.exec(path)?.[1]
    if (photo) {
      if (!this.photos.has(photo)) return null
      const marks = this.marks(query.get('project_id') ?? '', photo)
      return ok({
        ...this.item(photo, marks),
        metadata_state: marks ? { edits: marks.edits } : null,
      })
    }
    const [, id, rest] = /^\/v1\/projects\/([^/]+)(.*)$/.exec(path) ?? []
    const project = this.projects.get(id)
    if (!project) return null
    if (!rest) {
      if (method === 'DELETE') this.projects.delete(id)
      if (method === 'PATCH') {
        const { title = project.title, ...data } = body
        Object.assign(project, { title, data: { ...project.data, ...data } })
      }
      return method === 'DELETE' ? [204, null] : ok(this.out(id))
    }
    const items = (ids: string[]) => ids.map((one) => this.item(one, project.photos.get(one)))
    if (rest === '/assets') return ok(items([...project.photos.keys()]))
    if (rest === '/assets/changes')
      return ok({
        until: `${this.calls.length}`,
        complete: true,
        processing: 0,
        developing: 0,
        total: project.photos.size,
        items: [],
      })
    if (rest === '/assets:link') {
      const ids: string[] = body.asset_ids
      if (ids.some((one) => this.photos.get(one)?.state !== 'present')) return null
      const added = ids.filter((one) => !project.photos.has(one))
      added.forEach((one) => project.photos.set(one, { ...NOTHING }))
      return ok({ linked: added.length, duplicates: ids.length - added.length, items: items(ids) })
    }
    if (rest === '/assets/interactions:apply') {
      const ids: string[] = body.asset_ids
      if (ids.some((one) => !project.photos.has(one))) return null
      for (const one of ids)
        Object.assign(
          project.photos.get(one)!,
          body.rating !== undefined && { rating: body.rating }
        )
      return ok({ items: items(ids) })
    }
    if (rest === '/assets/quick-fix:batch') {
      const [here, gone] = [true, false].map((there) =>
        body.items.filter((one: { asset_id: string }) => project.photos.has(one.asset_id) === there)
      )
      for (const { asset_id, adjustments } of here)
        project.photos.get(asset_id)!.edits = { quick_fix: this.keep(adjustments) }
      return ok({
        items: items(here.map((one: { asset_id: string }) => one.asset_id)),
        refused: gone.map(({ asset_id }: { asset_id: string }) => ({
          asset_id,
          reason: 'The photo is no longer in this project.',
        })),
      })
    }
    const version = /^\/assets\/([^/]+)\/versions$/.exec(rest)?.[1]
    if (version) {
      this.versions.push({ photo: version, name: body.name })
      return ok({ id: 'v', ...body })
    }
    return null
  }

  /** Every photo is a RAW file, so that a test sees which ones are of the server. */
  private compact(query: URLSearchParams) {
    query.set('limit', '1000')
    const { assets, total } = this.page(query)
    const text = (values: Uint8Array | Float64Array | Uint32Array) =>
      btoa(String.fromCharCode(...new Uint8Array(values.buffer)))
    const bytes = assets.flatMap(({ asset_id }) =>
      (asset_id.replaceAll('-', '').match(/../g) ?? []).map((two) => parseInt(two, 16))
    )
    const project = this.projects.get(query.get('member_of') ?? '')
    const members = assets.flatMap(({ asset_id }, place) =>
      project?.photos.has(asset_id) ? [place] : []
    )
    return {
      total,
      count: assets.length,
      ids: text(new Uint8Array(bytes)),
      times: text(new Float64Array(assets.map(({ taken_at }) => Date.parse(taken_at)))),
      kinds: text(new Uint8Array(assets.map(() => 1))),
      paired: '',
      pairs: '',
      members: text(new Uint32Array(members)),
    }
  }

  private page(query: URLSearchParams) {
    const { ratings } = JSON.parse(query.get('filters') || '{}') as { ratings?: number[] }
    const best = (id: string) =>
      Math.max(0, ...[...this.projects.values()].map(({ photos }) => photos.get(id)?.rating ?? 0))
    const all = [...this.photos]
      .filter(([id, { state }]) => state === 'present' && best(id) >= Math.min(...(ratings ?? [0])))
      .sort(([a, one], [b, two]) => two.taken - one.taken || (a < b ? -1 : 1))
    const start = Number(query.get('cursor') ?? 0)
    const end = start + Number(query.get('limit') ?? 100)
    return {
      assets: all.slice(start, end).map(([id, { taken }]) => ({
        asset_id: id,
        original_filename: `${id.slice(0, 4)}.jpg`,
        type: 'JPEG',
        taken_at: new Date(taken - new Date(taken).getTimezoneOffset() * 60_000).toISOString(),
        rating: best(id),
        projects: [...this.projects].flatMap(([project_id, { title, photos }]) =>
          photos.has(id) ? [{ project_id, title, linked_at: '' }] : []
        ),
      })),
      total: all.length,
      next_cursor: end < all.length ? String(end) : null,
      buckets: [],
    }
  }
}
