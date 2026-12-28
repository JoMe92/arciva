import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { QuickFixPanel } from '../components/QuickFixPanel'
import { useLayerKeys } from '../layers/useLayerKeys'
import { useLocalEdits, type LocalEdits } from '../layers/useLocalEdits'
import { createDefaultQuickFixState, createLayerLook, type QuickFixState } from '../quickFixState'
import type { Layer } from '../layers/types'

vi.mock('../worker/client', () => ({
  renderLayerMask: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }),
}))
vi.mock('../components/LooksTool', () => ({ LooksTool: () => null }))

const layer = (name: string, change: Partial<Layer> = {}): Layer => ({
  id: name,
  name,
  enabled: true,
  opacity: 1,
  look: createLayerLook(),
  mask: [],
  ...change,
})

const onDeleted = vi.fn()
const onNotice = vi.fn()
/** What the page has now. */
const now = {} as { state: QuickFixState; local: LocalEdits }

function Page({ layers, photo }: { layers: Layer[]; photo?: Partial<QuickFixState> }) {
  const [saved, setSaved] = useState(() => ({
    ...createDefaultQuickFixState(),
    ...photo,
    layers,
  }))
  const [source] = useState({ url: '/photo', assetId: 'a' })
  const [onLive] = useState(() => () => undefined)
  const edits = useLocalEdits({ source, state: saved, onChange: setSaved, onLive, onDeleted })
  useLayerKeys({ local: edits, active: true, onNotice })
  useEffect(() => void Object.assign(now, { state: saved, local: edits }))
  return (
    <QuickFixPanel
      hasSelection
      selectionCount={1}
      cropping={false}
      local={edits}
      quickFixState={saved}
      onQuickFixChange={setSaved}
      onQuickFixGroupReset={vi.fn()}
      onQuickFixGlobalReset={vi.fn()}
      previewBusy={false}
    />
  )
}

const list = () => screen.getByRole('list', { name: 'Layers' })
const names = () => now.state.layers.map(({ name }) => name)
const tool = (name: string) =>
  within(screen.getByRole('group', { name: 'Mask tools' })).getByRole('button', { name })
const press = (key: string, target: Element = document.body) => fireEvent.keyDown(target, { key })
const choose = (name: string) =>
  fireEvent.click(within(list()).getByRole('button', { name: new RegExp(`^${name}`) }))
const fromMenu = (name: string, entry: string) => {
  fireEvent.click(screen.getByRole('button', { name: `Actions for ${name}` }))
  fireEvent.click(screen.getByRole('menuitem', { name: entry }))
}

beforeEach(() => {
  window.localStorage.clear()
  onDeleted.mockReset()
  onNotice.mockReset()
})

it('makes an empty layer at once, and the brush is ready', () => {
  render(<Page layers={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'New layer with the brush' }))
  expect(now.state.layers).toMatchObject([{ mask: [{ type: 'brush', strokes: [] }] }])
  expect(tool('Brush')).toHaveAttribute('aria-pressed', 'true')
  // Another tool takes the place of the brush that has painted nothing.
  fireEvent.click(tool('Linear gradient'))
  expect(now.state.layers[0].mask.map(({ type }) => type)).toEqual(['linear'])
})

it('keeps a layer chosen until the photo is', () => {
  render(<Page layers={[layer('Sky'), layer('Sea')]} />)
  choose('Sky')
  choose('Sky')
  expect(now.local.layer?.name).toBe('Sky')
  // The tools of the photo stay in their place, and say why they do nothing.
  fireEvent.click(screen.getByRole('tab', { name: 'Detail' }))
  const vignette = screen.getByRole('region', { name: 'Vignette' })
  expect(vignette).toHaveTextContent('Only for the whole photo')
  expect(within(vignette).queryByRole('button')).not.toBeInTheDocument()
  choose('Photo')
  expect(now.local.layer).toBeNull()
  expect(screen.getByRole('button', { name: 'Vignette' })).toBeInTheDocument()
})

it('marks only the parts that the layer has changed', () => {
  const bright = { ...createLayerLook(), exposure: { ...createLayerLook().exposure, exposure: 1 } }
  const photo: Partial<QuickFixState> = { grain: { amount: 0.4, size: 'fine' } }
  render(<Page layers={[layer('Sky'), layer('Sea', { look: bright })]} photo={photo} />)
  const marked = () =>
    screen.queryAllByRole('tab', { name: /changed$/ }).map((tab) => tab.textContent?.trim())
  expect(marked()).toEqual(['Detail'])
  choose('Sky')
  expect(marked()).toEqual([])
  choose('Sea')
  expect(marked()).toEqual(['Light'])
})

it('names, sorts and marks layers', () => {
  const look = { ...createLayerLook(), exposure: { ...createLayerLook().exposure, exposure: 1 } }
  render(<Page layers={[layer('Sky', { look }), layer('Sea')]} />)
  expect(within(list()).getAllByRole('img', { name: 'changed' })).toHaveLength(1)

  fireEvent.doubleClick(within(list()).getByRole('button', { name: /^Sky/ }))
  const field = screen.getByRole('textbox', { name: 'Name of the layer' })
  fireEvent.change(field, { target: { value: 'Clouds' } })
  press('Enter', field)
  expect(names()).toEqual(['Clouds', 'Sea'])

  // The layer on top is the first of the list.
  press('ArrowUp', screen.getByRole('button', { name: 'Move Clouds' }))
  expect(names()).toEqual(['Sea', 'Clouds'])
  const handle = screen.getByRole('button', { name: 'Move Clouds' })
  fireEvent.pointerDown(handle, { button: 0, clientY: 0, pointerId: 1 })
  fireEvent.pointerMove(handle, { clientY: 50, pointerId: 1 })
  fireEvent.pointerUp(handle, { clientY: 50, pointerId: 1 })
  expect(names()).toEqual(['Clouds', 'Sea'])
})

it('changes the whole mask in the menu of a layer', () => {
  const sky = layer('Sky', {
    mask: [
      { type: 'linear', from: [0, 0], to: [0, 1] },
      { type: 'brush', strokes: [], op: 'subtract' },
    ],
  })
  render(<Page layers={[sky, layer('Sea')]} />)
  fromMenu('Sky', 'Invert mask')
  expect(now.state.layers[0].mask).toMatchObject([{ invert: true }, { op: 'add' }])
  fromMenu('Sky', 'Clear mask')
  expect(now.state.layers[0].mask).toMatchObject([{ type: 'brush', strokes: [] }])
  fromMenu('Sky', 'Copy mask from…')
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Copy mask from' })).getByRole('button', {
      name: 'Sea',
    })
  )
  expect(now.state.layers[0].mask).toEqual([])
})

it('says that a layer is gone, so that it can come back', () => {
  render(<Page layers={[layer('Sky')]} />)
  const bin = () => within(list().parentElement!).getByRole('button', { name: 'Delete layer' })
  expect(bin()).toBeDisabled()
  choose('Sky')
  fireEvent.click(bin())
  expect(now.state.layers).toEqual([])
  expect(onDeleted).toHaveBeenCalledWith('Layer deleted.', undefined)
})

it('has keys for the mask only while a layer is chosen', () => {
  const page = vi.fn()
  window.addEventListener('keydown', page)
  render(<Page layers={[layer('Sky')]} />)
  press('b')
  expect(page).toHaveBeenCalledTimes(1)
  expect(now.state.layers[0].mask).toEqual([])

  choose('Sky')
  press('e')
  // On a filled layer, the eraser makes a hole.
  expect(now.state.layers[0].mask).toMatchObject([{ type: 'brush', op: 'subtract' }])
  expect(tool('Eraser')).toHaveAttribute('aria-pressed', 'true')
  press('Alt')
  expect(tool('Brush')).toHaveAttribute('aria-pressed', 'true')
  act(() => void fireEvent.keyUp(document.body, { key: 'Alt' }))
  expect(tool('Eraser')).toHaveAttribute('aria-pressed', 'true')

  const size = now.local.brush.size
  press(']')
  expect(now.local.brush.size).toBeGreaterThan(size)
  expect(now.local.showMask).toBe(true)
  press('m')
  expect(onNotice).toHaveBeenLastCalledWith('The mask is not shown.')
  expect(now.local.showMask).toBe(false)
  expect(page).toHaveBeenCalledTimes(1)
  window.removeEventListener('keydown', page)
})
