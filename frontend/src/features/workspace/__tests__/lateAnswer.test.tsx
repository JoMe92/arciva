import { act, configure, fireEvent, screen, waitFor } from '@testing-library/react'
import type { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openOutbox, outboxState, sendNow } from '../../../shared/saving/outbox'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

// The whole page takes its time on a busy computer.
configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 60_000 })

type Edits = { exposure?: { exposure?: number; contrast?: number } | null }

/** What the server has. */
let saved: Record<string, Edits>
/** Answers about a single photo that are on their way, with what the server had before. */
let onTheirWay: (() => void)[]
let slow: boolean
let offline: boolean
let client: QueryClient

const answer = async (pathname: string, init?: RequestInit): Promise<unknown> => {
  const [, asset] = /\/v1\/assets\/([ab])$/.exec(pathname) ?? []
  if (asset) {
    const old = file(asset, saved[asset])
    if (slow) await new Promise<void>((arrive) => onTheirWay.push(arrive))
    return old
  }
  if (pathname.endsWith('/projects/p/assets')) return [file('a', saved.a), file('b', saved.b)]
  if (pathname.endsWith('/quick-fix:batch')) {
    if (offline) throw new TypeError('offline')
    const { items } = JSON.parse(String(init?.body))
    for (const { asset_id, adjustments } of items) saved[asset_id] = adjustments
    return {
      items: items.map((item: { asset_id: string }) => file(item.asset_id, saved[item.asset_id])),
      refused: [],
    }
  }
  if (pathname.endsWith('/device-changes')) {
    const { photos } = JSON.parse(String(init?.body))
    return photos.map((photo: { project_id: string; asset_id: string; edits: { now: Edits } }) => {
      saved[photo.asset_id] = photo.edits.now
      return { project_id: photo.project_id, asset_id: photo.asset_id, result: 'saved' }
    })
  }
}

const slider = (name: string) => screen.findByRole('slider', { name })
/** Drags the slider to a place between 0 and 100, and releases it. */
const move = async (name: string, value: string) => {
  const input = await slider(name)
  fireEvent.pointerDown(input)
  fireEvent.change(input, { target: { value } })
  fireEvent.pointerUp(input)
}
const save = () =>
  act(async () => {
    await sendNow()
  })
const arrive = () =>
  act(async () => {
    slow = false
    onTheirWay.splice(0).forEach((next) => next())
    await new Promise((done) => setTimeout(done, 50))
  })
/** The page loads the open photo again, and the answer takes its time. */
const askSlowly = async () => {
  slow = true
  act(() => void client.invalidateQueries({ queryKey: ['asset-detail'] }))
  await waitFor(() => expect(onTheirWay).toHaveLength(1))
}

beforeEach(async () => {
  saved = { a: { exposure: { exposure: 1 } }, b: { exposure: { exposure: 1 } } }
  onTheirWay = []
  slow = offline = false
  await openOutbox('user')
  ;({ client } = await openSmallProject([file('a', saved.a), file('b', saved.b)], { answer }))
  fireEvent.keyDown(window, { key: 'd' })
  fireEvent.keyDown(window, { key: 'q' })
  await slider('Exposure')
  await waitFor(() => expect(client.isFetching()).toBe(0))
})
afterEach(async () => {
  await openOutbox(null)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The photo that is open. The newest photo is the first one. */
const open = () =>
  client.getQueryCache().findAll({ queryKey: ['asset-detail'], type: 'active' })[0]
    .queryKey[1] as string

it.each(['after the edit was saved', 'while the edit waits'])(
  'keeps an edit if an older answer arrives %s',
  async (when) => {
    const photo = open()
    await askSlowly()
    await move('Exposure', '90')
    if (when.startsWith('while')) await arrive()
    await save()
    const edited = saved[photo].exposure?.exposure
    expect(edited).toBeGreaterThan(1)
    if (when.startsWith('after')) await arrive()
    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(await slider('Exposure')).toHaveValue('90')

    // The next edit starts from what is shown, and would take the older one along.
    await move('Contrast', '70')
    await save()
    expect(saved[photo].exposure).toMatchObject({
      exposure: edited,
      contrast: 1.7,
    })
  }
)

it('keeps an edit that was sent late, also after another photo was open', async () => {
  const photo = open()
  await askSlowly()
  offline = true
  await move('Exposure', '90')
  await save()
  expect(outboxState().waiting).toBe(1)
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 40_000)
  await save()
  expect(outboxState().waiting).toBe(0)
  expect(saved[photo].exposure?.exposure).toBeGreaterThan(1)
  await arrive()
  const [there, back] = photo === 'a' ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight']
  fireEvent.keyDown(window, { key: there })
  await waitFor(() => expect(open()).not.toBe(photo))
  await waitFor(() => expect(client.isFetching()).toBe(0))
  fireEvent.keyDown(window, { key: back })
  await waitFor(() => expect(open()).toBe(photo))
  await waitFor(() => expect(client.isFetching()).toBe(0))
  expect(await slider('Exposure')).toHaveValue('90')
})

it('shows what another device has changed since', async () => {
  const photo = open()
  await move('Exposure', '90')
  await save()
  saved[photo] = { exposure: { exposure: -1 } }
  await act(() => client.invalidateQueries({ queryKey: ['asset-detail'] }))
  await waitFor(async () =>
    expect(await slider('Exposure')).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^[-−]1/)
    )
  )
})

it('sends the original base and replaces the waiting edit with the winning version', async () => {
  const photo = open()
  offline = true
  await move('Exposure', '90')
  await save()
  expect(outboxState().waiting).toBe(1)

  const versionKey = ['edit-versions', 'p', photo]
  client.setQueryData(versionKey, [])
  saved[photo] = { exposure: { exposure: -1 } }
  const fetch = globalThis.fetch
  let sent
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!String(input).endsWith('/device-changes')) return fetch(input, init)
    sent = JSON.parse(String(init?.body)).photos
    return new Response(
      JSON.stringify([
        { project_id: 'p', asset_id: photo, result: 'saved', version: 'From this device' },
      ])
    )
  })
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 40_000)
  await save()
  expect(sent).toMatchObject([
    { project_id: 'p', asset_id: photo, edits: { base: { exposure: { exposure: 1 } } } },
  ])
  expect(client.getQueryState(versionKey)?.isInvalidated).toBe(true)
  expect(outboxState().waiting).toBe(0)
  await waitFor(async () =>
    expect(await slider('Exposure')).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^[-−]1/)
    )
  )
})
