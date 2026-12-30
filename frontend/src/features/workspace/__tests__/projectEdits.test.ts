import { expect, it, vi } from 'vitest'
import type { AssetListItem } from '../../../shared/api/assets'
import { collectRecipes, EditBatch, MAX_CACHED_EDITS, ProjectEdits } from '../edits/projectEdits'
import * as payload from '../edits/payload'

const brighter = { exposure: { exposure: 1 } }
const crop = { rotation: 2, rect: { x: 0.1, y: 0.15, width: 0.7, height: 0.75 } }
const layered = {
  crop,
  layers: [{ id: 'sky', name: 'Sky', opacity: 0.5, adjustments: brighter, mask: [] }],
  retouch: [{ id: 'patch' }],
}

const row = (id: string, quick_fix?: unknown) =>
  ({ id, metadata_state: quick_fix ? { edits: { quick_fix } } : null }) as AssetListItem

it('omits empty recipes only when replacing the whole list', () => {
  const files = Array.from({ length: 15_000 }, (_, i) => row(String(i)))
  files.push(row('edited', layered))
  const { recipes, newer } = collectRecipes(
    files,
    () => true,
    () => null,
    true
  )
  expect([...recipes]).toEqual([['edited', layered]])
  const initial = new ProjectEdits(new Map([['1', brighter]]))
  const loaded = initial.withList(recipes, newer)
  expect(loaded.hasEdits('1')).toBe(false)
  expect(loaded.get('edited').crop).toMatchObject(crop)

  const partial = collectRecipes(
    [row('edited')],
    () => true,
    () => null,
    false
  )
  expect(loaded.withChanges(partial.recipes).hasEdits('edited')).toBe(false)
  expect(loaded.hasEdits('edited')).toBe(true)
})

it('preserves pending resets and newer edits when a complete answer arrives late', () => {
  const items = [row('reset', brighter), row('saved'), row('twice', brighter), row('twice')]
  const { recipes, newer } = collectRecipes(
    items,
    (item) => item.id === 'twice',
    (id) => (id === 'reset' ? {} : null),
    true
  )
  expect([...recipes]).toEqual([['reset', {}]])
  expect(newer).toEqual(['saved'])
  const initial = new ProjectEdits(
    new Map([
      ['saved', brighter],
      ['reset', brighter],
    ])
  )
  const loaded = initial.withList(recipes, newer)
  expect(loaded.hasEdits('reset')).toBe(false)
  expect(loaded.get('saved')).toMatchObject(brighter)
})

it('distinguishes an unedited photo from a new ID when following a phone upload', () => {
  const files = new Set(['phone', 'known'])
  const hasPhoto = (id: string) => files.has(id)
  const edits = new ProjectEdits(new Map([['phone', layered]]))
  expect(edits.follow('phone', 'known', null, hasPhoto).hasEdits('known')).toBe(false)
  expect(edits.follow('phone', 'new', null, hasPhoto).get('new')).toEqual(edits.get('phone'))
  const empty = new ProjectEdits()
  expect(empty.follow('phone', 'known', brighter, hasPhoto).get('known')).toMatchObject(brighter)
  expect(empty.follow('unrelated', 'known', brighter, hasPhoto)).toBe(empty)
})

it('retains the open photo, drops old slider values and reconstructs all edits on return', () => {
  const count = MAX_CACHED_EDITS + 10
  const recipes = new Map<string, unknown>([
    ['open', brighter],
    ['other', layered],
  ])
  for (let i = 0; i < count; i++) recipes.set(String(i), brighter)
  const edits = new ProjectEdits(recipes)
  const active = edits.open('open')
  const other = edits.get('other')
  for (let i = 0; i < count; i++) edits.get(String(i))
  expect(edits.get('open')).toBe(active)
  const again = edits.get('other')
  expect(again).not.toBe(other)
  expect(again).toEqual(other)
  expect(again.crop).toMatchObject(crop)
  expect(again.layers[0].look).toMatchObject(brighter)
  expect(again.retouch).toEqual(layered.retouch)
})

it('shares only unchanged values across snapshots, including while exporting the earlier one', () => {
  const before = new ProjectEdits(
    new Map([
      ['a', brighter],
      ['b', brighter],
    ])
  )
  const a = before.get('a')
  const b = before.get('b')
  const after = before.withChanges(
    new Map<string, unknown>([
      ['a', layered],
      ['b', structuredClone(brighter)],
    ])
  )
  expect(after.get('b')).toBe(b)
  expect(after.get('a')).not.toBe(a)
  expect(after.get('a').layers).toHaveLength(1)
  expect(before.get('a')).toEqual(a)
  expect(after.get('a').layers).toHaveLength(1)
  expect(after.withDetail('a', structuredClone(layered))).toBe(after)
  const reset = after.withDetail('a', null)
  expect(reset.hasEdits('a')).toBe(false)
  expect(reset.get('a').layers).toEqual([])
  expect(reset.get('b')).toBe(b)
})

it('reads film and RAW preview data for a whole list without expanding any slider values', () => {
  const film = { kind: 'bw', black: [0, 0, 0], white: [1, 1, 1] }
  const edits = new ProjectEdits(
    new Map<string, unknown>([
      ['film', { film }],
      ['broken', { film: { kind: 'bw' } }],
      ['raw', { profile: 'camera', neutral: [1, 0.5, 1] }],
      ['reset', {}],
    ])
  )
  const convert = vi.spyOn(payload, 'quickFixStateFromApi')
  try {
    expect(edits.filmKind('film')).toBe('bw')
    expect(edits.filmKind('broken')).toBeNull()
    expect(edits.development('raw')).toEqual({ profile: 'camera', neutral: [1, 0.5, 1] })
    expect(edits.hasEdits('reset')).toBe(false)
    expect(convert).not.toHaveBeenCalled()
  } finally {
    convert.mockRestore()
  }
})

it('moves the edits with a phone ID and keeps a known target, even one without edits', () => {
  const edits = new ProjectEdits(
    new Map<string, unknown>([
      ['phone', layered],
      ['known', null],
    ])
  )
  expect(edits.follow('phone', 'new').get('new')).toEqual(edits.get('phone'))
  expect(edits.follow('phone', 'known').hasEdits('known')).toBe(false)
  expect(edits.follow('phone', 'known').hasEdits('phone')).toBe(false)
  expect(edits.follow('phone', 'known', brighter).get('known')).toMatchObject(brighter)
  expect(edits.follow('unknown', 'new')).toBe(edits)
})

it('keeps the compact version of each change beyond the cache window', () => {
  const batch = new EditBatch()
  const restored = payload.quickFixStateFromApi(layered)!
  for (let i = 0; i < MAX_CACHED_EDITS + 10; i++) {
    batch.add(String(i), { ...restored, exposure: { ...restored.exposure, exposure: i / 100 } })
  }
  const edits = new ProjectEdits(new Map(Object.entries(batch.recipes)))
  for (const id of Object.keys(batch.recipes)) {
    const state = edits.get(id)
    expect(state.exposure.exposure).toBe(Number(id) / 100)
    expect(state.layers).toEqual(restored.layers)
    expect(state.crop).toEqual(restored.crop)
    expect(state.retouch).toEqual(restored.retouch)
  }
  expect(edits.get('0')).toEqual(restored)
})

it('keeps confirmations newer than a complete list, including resets, and drops removed IDs', () => {
  const initial = new ProjectEdits(
    new Map([
      ['removed', brighter],
      ['a', brighter],
    ])
  )
  const changes = new Map<string, unknown>([
    ['a', null],
    ['b', layered],
  ])
  const saved = initial.withChanges(changes)
  const refreshed = saved.withList(new Map([['c', brighter]]), ['a', 'b'])
  expect(refreshed.hasEdits('removed')).toBe(false)
  expect(refreshed.hasEdits('a')).toBe(false)
  expect(refreshed.get('b')).toEqual(saved.get('b'))
  expect(refreshed.get('c')).toMatchObject(brighter)
  const many = new Map<string, unknown>()
  for (let i = 0; i < 1_000; i++) many.set(String(i), brighter)
  const next = refreshed.withChanges(many)
  expect(next.get('b')).toEqual(saved.get('b'))
  expect(next.get('999')).toMatchObject(brighter)
  expect(refreshed.hasEdits('999')).toBe(false)
})
