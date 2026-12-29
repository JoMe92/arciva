import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { needsNewEdits, NEW_EDITS, NEW_FIELDS, savesNewEdits } from '../newEdits'
import { LOOK, lost, NEW_KINDS, OLD_KINDS } from './oldEdits'

/** The app can be newer than the server, which loses what it does not know without a word. */

const [recorded] = Object.values(
  import.meta.glob<{ paths: Record<string, string[]> }>(
    '../../../../../backend/tests/fixtures/edit_fields.json',
    { eager: true, import: 'default' }
  )
)

it('knows the same new fields as the server', () => {
  expect(recorded.paths).toEqual({ [NEW_EDITS]: NEW_FIELDS })
})

it.each(NEW_KINDS)('finds %s', (_, edits) => {
  expect(needsNewEdits(edits)).toBe(true)
  expect(needsNewEdits(lost(edits))).toBe(false)
  const body = JSON.stringify({ items: [{ adjustments: OLD_KINDS }, { adjustments: edits }] })
  expect(savesNewEdits('/v1/projects/p/assets/quick-fix:batch', { body })).toBe(true)
  // Only shown, and not saved.
  expect(savesNewEdits('/v1/assets/a/region', { body })).toBe(false)
})

it('takes everything else as known', () => {
  expect(needsNewEdits(OLD_KINDS)).toBe(false)
  const body = JSON.stringify({ items: [{ adjustments: OLD_KINDS }] })
  expect(savesNewEdits('/v1/projects/p/assets/quick-fix:batch', { body })).toBe(false)
})

const SAVES: [string, string, object][] = [
  ['many photos', '/v1/projects/p/assets/quick-fix:batch', { items: [{ adjustments: LOOK }] }],
  ['one photo', '/v1/projects/p/assets/a/quick-fix', LOOK],
  ['late changes', '/v1/device-changes', { photos: [{ edits: { now: LOOK } }] }],
  ['a version', '/v1/projects/p/assets/a/versions', { name: 'One', adjustments: LOOK }],
  ['a saved look', '/v1/looks', { name: 'One', adjustments: {}, over: { strength: 1 } }],
  ['the group of a look', '/v1/looks', { name: 'One', adjustments: {}, category: 'bw' }],
  ['a changed look', '/v1/looks/l', { category: 'bw' }],
]

it.each(NEW_KINDS)('only looks at what is saved, not at what it is based on: %s', (_, edits) => {
  const request = (base: object | null, now: object) => ({
    body: JSON.stringify({ photos: [{ asset_id: 'a', edits: { base, now, turn: 0 } }] }),
  })
  expect(savesNewEdits('/v1/device-changes', request(edits, OLD_KINDS))).toBe(false)
  expect(savesNewEdits('/v1/device-changes', request(null, edits))).toBe(true)
  expect(savesNewEdits('/v1/device-changes', request(edits, edits))).toBe(true)
})

describe('requests with such edits', () => {
  const sent = vi.fn()
  let features: () => Response
  const list = (names: string[]) => () => Response.json({ features: names })
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
    sent.mockReset()
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/features')) return features()
      sent(url, init?.method)
      return Response.json({})
    })
  })
  afterEach(() => vi.unstubAllGlobals())
  const save = async (path: string, body: object) =>
    (await import('../send')).send(path, { method: 'POST', body: JSON.stringify(body) })
  const state = () => import('../oldServer')

  it.each(SAVES)('never reach an older server: %s', async (_, path, body) => {
    for (const answer of [() => new Response('', { status: 404 }), list(['photo-source'])]) {
      features = answer
      await expect(save(path, body)).rejects.toMatchObject({ serverIsOld: true })
    }
    expect(sent).not.toHaveBeenCalled()
    expect((await state()).isServerOld()).toBe(true)
    // It was updated meanwhile.
    features = list([NEW_EDITS])
    await save(path, body)
    expect(sent).toHaveBeenCalledOnce()
    expect((await state()).isServerOld()).toBe(false)
  })

  it.each([
    ['a problem of the server', () => new Response('', { status: 503 })],
    [
      'an answer that the phone has kept',
      () => Response.json({ features: [] }, { headers: { 'X-Arciva-Kept': '1' } }),
    ],
    [
      'no connection',
      () => {
        throw new TypeError('Failed to fetch')
      },
    ],
  ])('wait without calling the server old: %s', async (_, answer) => {
    features = answer
    const error = await save('/v1/looks', LOOK).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toHaveProperty('serverIsOld')
    expect(sent).not.toHaveBeenCalled()
    expect((await state()).isServerOld()).toBe(false)
  })

  it('ask a server that keeps them only once', async () => {
    const answer = vi.fn(list([NEW_EDITS]))
    features = answer
    await save('/v1/device-changes', LOOK)
    await save('/v1/device-changes', LOOK)
    expect([sent.mock.calls.length, answer.mock.calls.length]).toEqual([2, 1])
  })

  it('are the only ones that ask', async () => {
    features = vi.fn(list([]))
    await save('/v1/projects/p/assets/quick-fix:batch', { items: [{ adjustments: OLD_KINDS }] })
    expect(sent).toHaveBeenCalledOnce()
    expect(features).not.toHaveBeenCalled()
  })
})

describe('what an older server does not have at all', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (status: number, detail: string) =>
    vi.stubGlobal('fetch', async () => Response.json({ detail }, { status }))

  it('is named as such, and not as a missing photo', async () => {
    const { request } = await import('../request')
    for (const [status, detail] of [
      [404, 'Not Found'],
      [405, 'Method Not Allowed'],
    ] as const) {
      answer(status, detail)
      await expect(request('/v1/subjects/questions')).rejects.toMatchObject({
        status,
        message: 'The server needs an update for this. Update Arciva there first.',
      })
    }
    answer(404, 'Photo not found')
    await expect(request('/v1/assets/a')).rejects.toThrow('Photo not found')
  })

  it('stops requests of which it would ignore a part', async () => {
    const sent: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      sent.push(url.replace(/^.*\/v1/, ''))
      return Response.json({ features: ['photo-source'] })
    })
    const { createGallery } = await import('../galleries')
    const { setUpAtFly } = await import('../galleryHost')
    const options = { title: '', downloads: false, expires_at: null, photo_ids: [] }
    await expect(
      createGallery({ ...options, project_id: null, delivers_id: 'g' } as never)
    ).rejects.toThrow('needs an update')
    const host = { token: 't', name: 'n', organisation: 'personal' }
    await expect(setUpAtFly({ ...host, existing: true })).rejects.toThrow('needs an update')
    expect(sent).toEqual(['/features', '/features'])
    await createGallery({ ...options, project_id: null } as never)
    expect(sent.at(-1)).toBe('/galleries')
  })
})
