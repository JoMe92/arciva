import type { AiState } from '../api/ai'
import type { AssetDetail, AssetProjectUsage } from '../api/assets'
import type { AuthUser } from '../api/auth'
import { API_BASE } from '../api/base'
import type { ImageHubSettings, OwnerQuestions, PairSettings, UpdateCheck } from '../api/settings'
import type { LibraryChanges } from '../api/hub'
import type { Look, NewLook } from '../api/looks'
import type { ProcessingState } from '../api/processing'
import type { PhotoProfiles } from '../api/profiles'
import { NEW_EDITS } from '../api/newEdits'
import { askServer as fromServer, NO_CONNECTION, type Answer } from '../api/send'
import { sessionOf } from '../api/session'
import { t } from '../i18n'
import { deleteHere, putBack, takeOut } from './leftOut'
import { EACH_ID, ID, IdChanges, type Library } from './library'
import { assetsPage, compactPhotos, matches, NO_PAGE, NO_PHOTOS, type Ask } from './lists'
import { detail, linkOf, photosById, utcTime, type PhotoRow } from './photos'
import {
  askForProject,
  createProject,
  getProject,
  goneStep,
  hubProjects,
  listProjects,
  MADE_HERE,
  pairsStacked,
  photoOrder,
  projectChanges,
  projectOf,
  projectPhotos,
  updateProject,
} from './projects'
import { cannot, isMissing, refusal, reply } from './reply'
import { NEW_ID, type Step } from './rows'
import { sync, syncSoon } from './sync'
import { waitingMarks } from './waiting'
import { applyEdits, applyMarks, cleaned, linkPhotos, mergeChanges, versions } from './writes'

/**
 * Answers requests of the interface in the form of the server, for the photos that only this
 * phone has. Whatever is not named here goes to the server as it is.
 */

/** The user of a phone without a server. */
export const THIS_PHONE = 'this-phone'

const USER: AuthUser = { id: THIS_PHONE, email: '', is_owner: false, second_factor: false }
const PROCESSING: ProcessingState = { running: true, waiting: 0, originals: 'connected' }
const NO_AI: AiState = {
  program: '',
  company: '',
  search_service: null,
  can_search: false,
  searches_by_itself: false,
  installed: false,
  signed_in: false,
  sign_in_command: null,
  enabled: false,
  problem: null,
  resets_at: null,
  new: 0,
  waiting: 0,
  done: 0,
  failed: 0,
  unexplained: 0,
  phone: 'no',
}
const NO_PROFILES: PhotoProfiles = {
  available: false,
  colors_known: true,
  camera: null,
  used: null,
  profiles: [],
}

/** What the interface reads, and what is empty or fixed without a server. */
const ALONE: Record<string, unknown> = {
  '/auth/me': USER,
  // The library keeps every kind of edits.
  '/v1/features': { features: [NEW_EDITS] },
  '/v1/processing': PROCESSING,
  '/v1/ai': NO_AI,
  '/v1/color-profiles': [],
  '/v1/lookup-tables': [],
  '/v1/layer-presets': [],
  '/v1/image-hub/facets': { cameras: [], lenses: [], things: [] },
  '/v1/image-hub/folders': [],
  '/v1/image-hub/places': { places: [], tiles: null },
  '/v1/image-hub/similar': { groups: [], total: 0 },
  '/v1/settings/image-hub': { metadata_inheritance: 'ask' } satisfies ImageHubSettings,
  '/v1/settings/updates': { enabled: false, version: null, url: null } satisfies UpdateCheck,
  '/v1/settings/questions': { updates: false, open_folders: [] } satisfies OwnerQuestions,
}

type Question = {
  lib: Library
  method: string
  path: string
  query: URLSearchParams
  init: RequestInit | undefined
  /** The parts of the path that its pattern asks for. */
  ids: string[]
  body: <T>() => T
  /** The same question to the server. */
  ask: () => Promise<Response>
  askWith: (change: { path?: string; query?: URLSearchParams; body?: unknown }) => Promise<Response>
}

/** Changes only go to the server if it says that this account is logged in. */
const askServer =
  (lib: Library): Answer =>
  async (url, init) => {
    const isQuestion = (init?.method ?? 'GET').toUpperCase() === 'GET'
    // A login does not belong to an account yet.
    if (!isQuestion && !url.startsWith(`${API_BASE}/auth/`)) {
      const session = await sessionOf(lib.account)
      if (session === 'unknown') throw new Error(NO_CONNECTION)
      if (session === 'other') return refusal(503, t('Another account is logged in. Try again.'))
    }
    return fromServer(url, init)
  }

/** Null if only the server can answer. */
type Reply = (question: Question) => Promise<Response | null> | Response | null

const isAlone =
  (answer: (question: Question) => Promise<Response> | Response): Reply =>
  (question) =>
    question.lib.alone ? answer(question) : null

/** Asks for photos of the project in the query. One that only the phone has is empty there. */
const hubAsk =
  ({ lib, askWith, query }: Question, empty: unknown, path?: string): Ask =>
  async (next) => {
    const project = query.get('project_id')
    const ask = () => askWith({ query: next, path })
    if (!project) return ask()
    return (await askForProject(lib, project, ask)) ?? reply(empty)
  }

const send = (question: Question) => (body: unknown) => question.askWith({ body })

/** Photos of these that only the phone has. */
async function phoneOnly(lib: Library, ids: readonly string[]): Promise<Set<string>> {
  const found = await lib.rowsOf<{ id: string }>(
    ids,
    `SELECT id FROM photos WHERE scope = ? AND onServer = 0 AND id IN (IN)`,
    lib.scope
  )
  return new Set(found.map(({ id }) => id))
}

/** The server does this for its photos, and the answer simply lacks the others. */
const forServerPhotos =
  (empty: unknown): Reply =>
  async (question) => {
    const body = question.body<{ asset_ids?: string[] }>()
    const ids = body.asset_ids ?? []
    const phone = question.lib.alone ? new Set(ids) : await phoneOnly(question.lib, ids)
    if (!phone.size) return null
    const rest = ids.filter((id) => !phone.has(id))
    return rest.length ? question.askWith({ body: { ...body, asset_ids: rest } }) : reply(empty)
  }

const rowOf = async (lib: Library, id: string): Promise<PhotoRow | undefined> =>
  (await photosById(lib, [id]))[0]

async function photo({ lib, ids: [id], query, ask }: Question): Promise<Response | null> {
  const row = await rowOf(lib, id)
  if (!row) return lib.alone ? refusal(404, 'asset not found') : null
  const project = query.get('project_id')
  const link = project ? await linkOf(lib, project, id) : undefined
  if (lib.alone || !row.onServer)
    return row.state === 'gone' || row.state === 'removed'
      ? refusal(404, 'asset not found')
      : reply(detail(row, link))
  const answer = await ask()
  // Its file is here, so it opens without the server.
  if (isMissing(answer) && row.state === 'here') return reply(detail(row, link), 200, answer)
  if (!answer.ok || !link || !project) return answer
  const known = (await answer.json()) as AssetDetail
  const waiting = (await waitingMarks(lib, project)).get(`${project}/${id}`)
  // Until the upload has ended everywhere, the server may not know the photo in this project.
  if (!known.metadata_state) {
    const { id: _, metadata_state, ...marks } = detail(row, link)
    const { rating, color_label, picked, rejected } = marks
    return reply({ ...known, rating, color_label, picked, rejected, metadata_state }, 200, answer)
  }
  if (!waiting) return reply(known, 200, answer)
  const { edits, ...marks } = waiting
  const metadata_state = {
    ...known.metadata_state,
    ...marks,
    ...(edits !== undefined && { edits }),
  }
  return reply({ ...known, ...marks, metadata_state }, 200, answer)
}

async function projectsOfPhoto({ lib, ids: [id], ask }: Question): Promise<Response | null> {
  const row = await rowOf(lib, id)
  if (!row) return lib.alone ? refusal(404, 'asset not found') : null
  let answer: Response | undefined
  if (row.onServer && !lib.alone) {
    answer = await ask()
    if (!isMissing(answer)) return answer
  }
  const rows = await lib.rows<{ id: string; title: string; updatedAt: number | null }>(
    `SELECT projects.id, projects.title, coalesce(link.updatedAt, link.addedAt) AS updatedAt
     FROM inProjects link JOIN projects ON projects.id = link.project
     WHERE projects.scope = ? AND projects.gone = 0 AND link.photo = ?
     ORDER BY 3 DESC, projects.id`,
    lib.scope,
    id
  )
  return reply(
    rows.map(({ id: project_id, title: name, updatedAt }): AssetProjectUsage => ({
      project_id,
      name,
      cover_thumb: null,
      last_modified: utcTime(updatedAt),
      preview_image_url: null,
      last_updated_label: null,
    })),
    200,
    answer
  )
}

async function profilesOf({ lib, ids: [id] }: Question): Promise<Response | null> {
  const row = await rowOf(lib, id)
  if (!row) return lib.alone ? refusal(404, 'asset not found') : null
  return row.onServer && !lib.alone ? null : reply(NO_PROFILES)
}

async function libraryChanges({ lib, query, ask }: Question): Promise<Response> {
  const number = lib.now()
  const since = query.get('since')
  const answer = lib.alone ? undefined : await ask()
  if (answer && !answer.ok) return answer
  const server: LibraryChanges = answer
    ? ((await answer.json()) as LibraryChanges)
    : {
        until: new Date().toISOString(),
        complete: true,
        processing: 0,
        developing: 0,
        ids: [],
        import_state: PROCESSING,
        ai: null,
      }
  const ids = since ? lib.since(since) : []
  // The pages of the merged lists begin somewhere else now.
  if (server.ids.length || !server.complete) lib.places.clear()
  lib.keepMoment(server.until, number)
  return reply(
    ids
      ? { ...server, ids: [...new Set([...server.ids, ...ids])] }
      : { ...server, ids: [], complete: false },
    200,
    answer
  )
}

/** Looks belong to no photo. With a server, it keeps them. */
async function looks({ lib, method, ids: [id], body }: Question): Promise<Response | null> {
  if (!lib.alone) return null
  const all = async () =>
    (
      await lib.allRows<{ id: string; dataJson: string }>(
        "SELECT id, dataJson FROM changes WHERE scope = ? AND kind = 'look' ORDER BY id",
        lib.scope
      )
    )
      .map((row): Look => ({ id: row.id, category: '', ...(JSON.parse(row.dataJson) as NewLook) }))
      .sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1))
  if (method === 'GET') return reply(await all())
  if (method === 'DELETE') {
    const [{ changed }] = await lib.write([
      {
        sql: "DELETE FROM changes WHERE scope = ? AND kind = 'look' AND id = ?",
        values: [lib.scope, id],
      },
    ])
    return changed ? reply(null, 204) : refusal(404, 'Look not found')
  }
  const present = await all()
  const changed = method === 'PATCH' ? present.find((look) => look.id === id) : undefined
  if (method === 'PATCH' && !changed) return refusal(404, 'Look not found')
  const changes = body<Partial<NewLook> & Pick<Look, 'own'>>()
  const { over } = changes
  if (over?.strength && Object.keys(cleaned(over.adjustments)).length) {
    // Only the server can calculate one look out of the edits and the look over them.
    if (over.strength < 1 || Object.keys(cleaned(changes.adjustments ?? {})).length)
      return refusal(
        422,
        t('Without a server, only the edits or a look at full strength can be saved, not both.')
      )
    changes.own = {}
    changes.adjustments = over.adjustments
  }
  // Those of the old values say nothing about the new ones.
  if (changes.adjustments) changes.own ??= null
  const given = { ...changed, ...changes }
  const name = given.name?.trim()
  if (!name) return refusal(422, 'A look needs a name.')
  const same = present.find((look) => look.name === name)
  if (changed && same && same.id !== id)
    return refusal(409, 'There is a look with this name already.')
  const old = changed ?? same
  const category = (given.category ?? old?.category ?? '').trim()
  const dataJson = JSON.stringify({
    name,
    category,
    adjustments: cleaned(given.adjustments ?? {}),
    ...(given.own && { own: given.own }),
  })
  await lib.write([
    old
      ? {
          sql: 'UPDATE changes SET dataJson = ? WHERE scope = ? AND id = ?',
          values: [dataJson, lib.scope, old.id],
        }
      : {
          sql: `INSERT INTO changes (id, scope, kind, dataJson, at) VALUES (${NEW_ID}, ?, 'look', ?, ?)`,
          values: [lib.scope, dataJson, Date.now()],
        },
  ])
  return reply((await all()).find((look) => look.name === name))
}

const setPairs = (lib: Library, stacked: boolean): Step => ({
  sql: "INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, 'pairs', ?)",
  values: [lib.scope, String(stacked)],
})

async function deletedProject({ lib, ids: [id], body, ask }: Question): Promise<Response | null> {
  if (lib.alone) return deleteHere(lib, id, body<{ confirm_title?: string }>().confirm_title)
  const row = await projectOf(lib, id)
  if (!row) return null
  if ((await madeHere(lib, [id])).length) return cannot()
  const answer = await ask()
  if (answer.ok) await lib.write([goneStep(lib, id)])
  return answer
}

const PROJECT = `/v1/projects/(${ID})`

const ROUTES: [method: string, path: string, answer: Reply][] = [
  ['GET', '/v1/projects', ({ lib, ask }) => listProjects(lib, ask)],
  [
    'POST',
    '/v1/projects',
    ({ lib, body, askWith }) => createProject(lib, body(), (next) => askWith({ body: next })),
  ],
  ['GET', PROJECT, ({ lib, ids: [id], ask }) => getProject(lib, id, ask)],
  ['PATCH', PROJECT, ({ lib, ids: [id], body, ask }) => updateProject(lib, id, body(), ask)],
  ['DELETE', PROJECT, deletedProject],
  [
    'GET',
    `${PROJECT}/assets`,
    ({ lib, ids: [id], query, ask }) => projectPhotos(lib, id, query, ask),
  ],
  [
    'GET',
    `${PROJECT}/assets/order`,
    ({ lib, ids: [id], query, ask, askWith }) =>
      photoOrder(lib, id, query, ask, () => askWith({ path: `/v1/projects/${id}/assets` })),
  ],
  [
    'GET',
    `${PROJECT}/assets/changes`,
    ({ lib, ids: [id], query, ask }) => projectChanges(lib, id, query, ask),
  ],
  [
    'POST',
    `${PROJECT}/assets:link`,
    (question) => {
      const { lib, ids, body, init } = question
      const [id] = ids
      return linkPhotos(
        lib,
        id,
        body(),
        send(question),
        () => fromServer(`${API_BASE}/v1/projects/${id}`, { credentials: init?.credentials }),
        () => sync(lib)
      )
    },
  ],
  ...(
    [
      ['remove', takeOut],
      ['restore', putBack],
    ] as const
  ).map(([name, change]): [string, string, Reply] => [
    'POST',
    `${PROJECT}/assets:${name}`,
    isAlone(({ lib, ids: [id], body }) =>
      change(lib, id, body<{ asset_ids?: string[] }>().asset_ids ?? [])
    ),
  ]),
  [
    'POST',
    `${PROJECT}/assets/interactions:apply`,
    (question) => applyMarks(question.lib, question.ids[0], question.body(), send(question)),
  ],
  [
    'POST',
    `${PROJECT}/assets/quick-fix:batch`,
    (question) => applyEdits(question.lib, question.ids[0], question.body(), send(question)),
  ],
  ['POST', `${PROJECT}/assets/(?:suggested-adjustments|film-analysis)`, forServerPhotos({})],
  ['POST', `${PROJECT}/assets:turn`, forServerPhotos({ items: [] })],
  [
    'GET',
    `${PROJECT}/stacks`,
    async ({ lib, ids: [id], ask }) => (await askForProject(lib, id, ask)) ?? reply([]),
  ],
  [
    'GET|PUT|DELETE',
    `${PROJECT}/assets/(${ID})/versions(?:/(${ID}))?`,
    ({ lib, method, ids: [project, id, version], body }) =>
      versions(
        lib,
        project,
        id,
        method,
        version,
        method === 'PUT' ? body() : { name: '', adjustments: {} }
      ),
  ],
  [
    'POST',
    '/v1/device-changes',
    (question) => mergeChanges(question.lib, question.body(), send(question)),
  ],
  ['GET', `/v1/assets/(${ID})`, photo],
  ['GET', `/v1/assets/(${ID})/projects`, projectsOfPhoto],
  ['GET', `/v1/assets/(${ID})/profiles`, profilesOf],
  ['GET|PUT|PATCH|DELETE', `/v1/looks(?:/(${ID}))?`, looks],
  [
    'GET',
    '/v1/image-hub/assets',
    (question) => assetsPage(question.lib, question.query, hubAsk(question, NO_PAGE)),
  ],
  [
    'GET',
    '/v1/image-hub/assets/compact',
    (question) =>
      compactPhotos(
        question.lib,
        question.query,
        hubAsk(question, NO_PHOTOS),
        hubAsk(question, NO_PAGE, '/v1/image-hub/assets'),
        question.init?.signal
      ),
  ],
  ['GET', '/v1/image-hub/changes', libraryChanges],
  ['GET', '/v1/image-hub/projects', ({ lib, query, ask }) => hubProjects(lib, query, ask)],
  [
    'GET',
    '/v1/image-hub/matches',
    (question) => matches(question.lib, question.query, hubAsk(question, [])),
  ],
  ['POST', '/v1/image-hub/assets:(?:turn|find-turns)', forServerPhotos([])],
  [
    'GET',
    '/v1/settings/pairs',
    isAlone(async ({ lib }) =>
      reply({ stack_pairs: await pairsStacked(lib) } satisfies PairSettings)
    ),
  ],
  [
    'PUT',
    '/v1/settings/pairs',
    isAlone(async ({ lib, body }) => {
      const { stack_pairs } = body<PairSettings>()
      await lib.write([setPairs(lib, stack_pairs)])
      return reply({ stack_pairs })
    }),
  ],
]

const PATTERNS = ROUTES.map(
  ([method, path, answer]) =>
    [new RegExp(`^(?:${method})$`), new RegExp(`^${path}$`), answer] as const
)

const madeHere = (lib: Library, ids: readonly string[]) =>
  lib.rowsOf(
    ids,
    `SELECT id FROM projects WHERE scope = ? AND ${MADE_HERE} AND id IN (IN)`,
    lib.scope
  )

/** Names a photo that the server does not have, or a project that only the phone has. */
async function needsPhone(lib: Library, text: string): Promise<boolean> {
  const ids = [...new Set(text.match(EACH_ID) ?? [])]
  if (!ids.length) return false
  if ((await phoneOnly(lib, ids)).size) return true
  return (await madeHere(lib, ids)).length > 0
}

/** What `send()` of the interface asks. */
export function answerOf(lib: Library): Answer {
  return async (url, init) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    const address = lib.withPresentIds(url.startsWith(API_BASE) ? url.slice(API_BASE.length) : url)
    const [path, search = ''] = address.split('?')
    const text = typeof init?.body === 'string' ? lib.withPresentIds(init.body) : undefined
    const next: RequestInit | undefined = text === undefined ? init : { ...init, body: text }
    const withPath = (to: string, query: string) => `${API_BASE}${to}${query ? `?${query}` : ''}`
    const toServer = askServer(lib)
    const ask = () => toServer(withPath(path, search), next)
    // A picture of the phone, which the app itself has, also without a server.
    if (path.startsWith('/_phone/')) return ask()

    for (const [methods, pattern, answer] of PATTERNS) {
      const found = methods.test(method) && pattern.exec(path)
      if (!found) continue
      const question: Question = {
        lib,
        method,
        path,
        query: new URLSearchParams(search),
        init,
        ids: found.slice(1),
        body: <T>() => JSON.parse(text ?? '{}') as T,
        ask,
        askWith: ({ path: to = path, query, body }) =>
          toServer(withPath(to, query?.toString() ?? search), {
            ...next,
            ...(body !== undefined && { body: JSON.stringify(body) }),
          }),
      }
      let response: Response | null
      try {
        response = await answer(question)
      } catch (error) {
        // Comes again in a moment, see `worthAnotherTry` in the outbox.
        if (!(error instanceof IdChanges)) throw error
        return refusal(503, t('The photo is just being saved. Try again in a moment.'))
      }
      // Whoever has left the page does not want an answer that came from the phone either.
      init?.signal?.throwIfAborted()
      if (response) {
        if (method !== 'GET') syncSoon(lib)
        return response
      }
      return lib.alone ? cannot(true) : ask()
    }
    if (lib.alone) return method === 'GET' && path in ALONE ? reply(ALONE[path]) : cannot(true)
    return (await needsPhone(lib, `${path} ${text ?? ''}`)) ? cannot() : ask()
  }
}
