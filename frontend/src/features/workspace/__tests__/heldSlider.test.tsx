import { act, configure, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as Outbox from '../../../shared/saving/outbox'
import { queueEdits } from '../../../shared/saving/outbox'
import { roundSliders, tellAgain } from './roundedSliders'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

vi.mock('../../../shared/saving/outbox', async (original) => {
  const real = await original<typeof Outbox>()
  return { ...real, queueEdits: vi.fn(real.queueEdits) }
})

// The whole page takes its time on a busy computer.
configure({ asyncUtilTimeout: 10_000 })
vi.setConfig({ testTimeout: 60_000 })
afterEach(() => {
  vi.mocked(queueEdits).mockClear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const key = (name: string, init = {}) =>
  act(async () => void fireEvent.keyDown(document.body, { key: name, ...init }))

let opened = 0
/** Opens three photos, and the part of the edits with this slider. */
async function sliderOf(name: string, tab = 'Light') {
  // Edits that no server has taken wait for the next visit, so each test has photos of its own.
  opened += 1
  await openSmallProject(['a', 'b', 'c'].map((photo) => file(photo + opened)))
  await key('q')
  fireEvent.click(await screen.findByRole('tab', { name: tab }))
  if (!screen.queryByRole('slider', { name }))
    for (const closed of screen.queryAllByRole('button', { expanded: false }))
      if (!closed.getAttribute('aria-haspopup')) fireEvent.click(closed)
  return () => screen.getByRole<HTMLInputElement>('slider', { name })
}
const move = (slider: Element, value: number) =>
  act(async () => void fireEvent.change(slider, { target: { value: String(value) } }))

describe('a slider that is held while another photo comes', () => {
  const ways: [string, () => Promise<unknown>][] = [
    ['an arrow key', () => key('ArrowRight')],
    [
      'the film strip',
      () => act(async () => void fireEvent.click(screen.getByRole('button', { name: /^View b/ }))),
    ],
    ['a key that marks and goes on', () => key('#', { shiftKey: true, code: 'Digit3' })],
  ]
  it.each(ways)('changes only its own photo: %s', async (_, go) => {
    const slider = await sliderOf('Exposure')
    fireEvent.pointerDown(slider(), { pointerId: 1 })
    await move(slider(), 30)
    await go()
    expect(slider()).toHaveValue('0')
    await move(slider(), 60)
    expect(slider()).toHaveValue('0')
    await act(async () => void fireEvent.pointerUp(slider(), { pointerId: 1 }))
    expect(slider()).toHaveValue('0')

    // The next drag counts again.
    fireEvent.pointerDown(slider(), { pointerId: 1 })
    await move(slider(), -20)
    await act(async () => void fireEvent.pointerUp(slider(), { pointerId: 1 }))
    expect(slider()).toHaveValue('-20')
    await key('ArrowLeft')
    expect(slider()).toHaveValue('30')
  })

  it('changes only its own photo: the key for a discard, which hides it', async () => {
    const slider = await sliderOf('Exposure')
    fireEvent.pointerDown(slider(), { pointerId: 1 })
    await move(slider(), 30)
    await key('x')
    expect(slider()).toHaveValue('0')
    await move(slider(), 60)
    await act(async () => void fireEvent.pointerUp(slider(), { pointerId: 1 }))
    expect(slider()).toHaveValue('0')
    expect(queueEdits).toHaveBeenCalledTimes(1)
    expect(vi.mocked(queueEdits).mock.lastCall?.[1]).toEqual({
      [`a${opened}`]: expect.objectContaining({ exposure: expect.anything() }),
    })
  })

  it('saves a key on the slider for its own photo, without a rest', async () => {
    const slider = await sliderOf('Exposure')
    await move(slider(), 30)
    await key('ArrowRight')
    expect(slider()).toHaveValue('0')
    await key('ArrowLeft')
    expect(slider()).toHaveValue('30')
  })
})

it('makes one step to undo of a drag, although a browser rounds the value', async () => {
  roundSliders()
  const slider = await sliderOf('Black point')
  await act(async () => slider().focus())
  fireEvent.pointerDown(slider(), { pointerId: 1 })
  await move(slider(), 24.3137254901961)
  slider().addEventListener('blur', (event) => void tellAgain(event.currentTarget as Element))
  await act(async () => void fireEvent.pointerUp(slider(), { pointerId: 1 }))
  await act(async () => void (await new Promise((done) => setTimeout(done, 400))))
  await key('z', { ctrlKey: true })
  expect(slider()).toHaveValue('0')
  // A second step would change nothing that somebody sees.
  for (const button of screen.queryAllByRole('button', { name: /^Undo/ }))
    expect(button).toBeDisabled()
})
