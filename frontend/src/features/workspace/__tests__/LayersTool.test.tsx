import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render as renderPlain,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import React, { useEffect, useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { QuickFixPanel } from '../components/QuickFixPanel'
import { useLayerKeys } from '../layers/useLayerKeys'
import { useLocalEdits, type LocalEdits } from '../layers/useLocalEdits'
import { createDefaultQuickFixState, createLayerLook, type QuickFixState } from '../quickFixState'
import type { Layer } from '../layers/types'

const api = vi.hoisted(() => ({
  fetchLayerPresets: vi.fn(),
  addLayerPreset: vi.fn(),
  updateLayerPreset: vi.fn(),
  deleteLayerPreset: vi.fn(),
}))
vi.mock('../../../shared/api/layerPresets', () => api)
vi.mock('../worker/client', () => ({
  renderLayerMask: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }),
}))
vi.mock('../components/LookPreview', () => ({ LookPreview: () => null }))
vi.mock('../components/LooksTool', () => ({ LooksTool: () => null }))

const render = (page: React.ReactElement) =>
  renderPlain(<QueryClientProvider client={new QueryClient()}>{page}</QueryClientProvider>)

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

function Page({ layers, compact }: { layers: Layer[]; compact?: boolean }) {
  const [saved, setSaved] = useState(() => ({ ...createDefaultQuickFixState(), layers }))
  const [source] = useState({ url: '/photo', assetId: 'a' })
  const [onLive] = useState(() => () => undefined)
  const edits = useLocalEdits({ source, state: saved, onChange: setSaved, onLive, onDeleted })
  useLayerKeys({ local: edits, active: true, onNotice })
  useEffect(() => void Object.assign(now, { state: saved, local: edits }))
  return (
    <QuickFixPanel
      compact={compact}
      hasSelection
      selectionCount={1}
      onStartCrop={vi.fn()}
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
const openPart = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))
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
  for (const mock of Object.values(api)) mock.mockReset().mockResolvedValue(undefined)
  api.fetchLayerPresets.mockResolvedValue([])
  onNotice.mockReset()
})

const newLayer = (name: RegExp) => {
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  const choice = screen.getByRole('dialog', { name: 'What do you want to edit?' })
  fireEvent.click(within(choice).getAllByRole('button', { name })[0])
}
const photo = () => screen.getByTestId('photo-foundation')

it('asks what to edit, and the tool for it is ready', () => {
  render(<Page layers={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  const choice = screen.getByRole('dialog', { name: 'What do you want to edit?' })
  expect(
    within(within(choice).getByRole('list', { name: 'What do you want to edit?' }))
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent)
  ).toEqual([
    expect.stringMatching(/^Object/),
    expect.stringMatching(/^Background/),
    expect.stringMatching(/^Brush/),
    expect.stringMatching(/^Gradient/),
    expect.stringMatching(/^Circle/),
    expect.stringMatching(/^Brightness/),
    expect.stringMatching(/^Color/),
    expect.stringMatching(/^Whole photo/),
  ])
  fireEvent.click(within(choice).getByRole('button', { name: /^Brush/ }))
  expect(now.state.layers).toMatchObject([{ mask: [{ type: 'brush', strokes: [] }] }])
  expect(tool('Brush')).toHaveAttribute('aria-pressed', 'true')
  // Another tool takes the place of the brush that has painted nothing.
  fireEvent.click(tool('Gradient'))
  expect(now.state.layers[0].mask.map(({ type }) => type)).toEqual(['linear'])

  newLayer(/^Whole photo/)
  expect(now.state.layers[1]).toMatchObject({ name: 'Whole photo', mask: [] })
  expect(now.local.tool).toBeNull()
})

it('leaves the room below the list to the mask or to the sliders of the layer', () => {
  render(<Page layers={[]} />)
  const parts = () => screen.getAllByRole('tab').map(({ textContent }) => textContent?.trim())
  const mask = () => screen.queryByRole('region', { name: 'Mask' })
  expect(parts()).not.toContain('Mask')
  newLayer(/^Brush/)
  // What only the whole photo can have is not offered.
  expect(parts()).toEqual(['Mask', 'Light', 'Color', 'Detail'])
  expect(mask()).toBeInTheDocument()

  // The brush goes on while the exposure of the layer changes.
  openPart('Light')
  expect(screen.queryByRole('group', { name: 'Mask tools' })).toBeNull()
  expect(screen.getByTestId('quickfix-exposure-slider')).toBeInTheDocument()
  expect(now.local.tool).toMatchObject({ type: 'mask', part: 0 })

  // A key for the mask shows what its tool can.
  press('b')
  expect(tool('Brush')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByTestId('quickfix-exposure-slider')).toBeNull()

  // It stays with the next layer. One for the whole photo has no mask to begin with.
  newLayer(/^Whole photo/)
  expect(screen.getByRole('tab', { name: 'Light' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.click(photo())
  expect(parts()).toEqual(['Light', 'Color', 'Crop', 'Detail', 'Looks', 'Retouch'])
})

it('waits for a tap before there is a layer for an object', () => {
  render(<Page layers={[]} />)
  newLayer(/^Background/)
  expect(now.state.layers).toEqual([])
  expect(now.local.tool).toMatchObject({ type: 'object', background: true })
  expect(screen.getByText(/Everything around it gets edited/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(now.local.tool).toBeNull()
})

it('has the photo below the layers, which cannot be moved, hidden or deleted', () => {
  render(<Page layers={[layer('Sky')]} />)
  expect(within(list()).getAllByRole('listitem')).toHaveLength(1)
  expect(list().compareDocumentPosition(photo())).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  expect(photo()).toHaveTextContent('Photo')
  expect(photo()).toHaveTextContent('No changes')
  expect(screen.queryByRole('button', { name: /^(Actions for|Move) Photo/ })).toBeNull()
  expect(photo()).toHaveAttribute('aria-pressed', 'true')
  choose('Sky')
  expect(photo()).toHaveAttribute('aria-pressed', 'false')
})

it('takes away with any tool, and has no list of areas in the way', () => {
  const sky = layer('Sky', { mask: [{ type: 'linear', from: [0, 0], to: [0, 1] }] })
  render(<Page layers={[sky]} />)
  choose('Sky')
  openPart('Mask')
  expect(screen.queryByRole('list', { name: 'Areas of the mask' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  expect(screen.getByText('Choose the tool that takes away.')).toBeInTheDocument()
  fireEvent.click(tool('Circle'))
  expect(now.state.layers[0].mask).toMatchObject([
    { type: 'linear' },
    { type: 'radial', op: 'subtract' },
  ])
  fireEvent.click(screen.getByRole('button', { name: 'More for the mask' }))
  const areas = screen.getByRole('list', { name: 'Areas of the mask' })
  expect(within(areas).getAllByRole('listitem')).toHaveLength(2)
  const other = screen.getByRole('group', { name: 'Only where another area is as well' })
  fireEvent.click(within(other).getByRole('button', { name: 'Brightness' }))
  expect(now.state.layers[0].mask[2]).toMatchObject({ type: 'luma', op: 'intersect' })
})

it('shows the list or the tools of a layer on a phone, which has no room for both', () => {
  render(<Page compact layers={[layer('Sky')]} />)
  fireEvent.click(screen.getByRole('tab', { name: /^Local/ }))
  const tools = screen.getByRole('group', { name: 'Tools' })
  fireEvent.click(within(tools).getByRole('button', { name: /^Layers/ }))
  expect(screen.queryByRole('group', { name: 'Mask tools' })).toBeNull()
  choose('Sky')
  expect(screen.queryByRole('list', { name: 'Layers' })).toBeNull()
  expect(tool('Brush')).toBeInTheDocument()
  // The layer is named above its tools already.
  expect(screen.queryByText(/^Editing/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Back to the layers' }))
  expect(now.local.layer?.name).toBe('Sky')
  choose('Sky')
  expect(tool('Brush')).toBeInTheDocument()

  // Only the panel moves, or the photo would be gone.
  const page = vi.fn()
  Element.prototype.scrollIntoView = page
  fireEvent.click(screen.getByRole('button', { name: 'More' }))
  expect(screen.getByText('When to show the mask')).toBeInTheDocument()
  expect(page).not.toHaveBeenCalled()
})

it('shows and hides the mask with a button in words', () => {
  render(<Page layers={[layer('Sky', { mask: [{ type: 'brush', strokes: [] }] })]} />)
  choose('Sky')
  openPart('Mask')
  const button = screen.getByRole('button', { name: 'Show mask' })
  expect(button).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(button)
  expect(now.local.showMask).toBe(true)
  // It stays hidden while painting, until it is wanted again.
  fireEvent.click(button)
  act(() => now.local.changePart(0, { type: 'brush', strokes: [] }))
  expect(now.local.showMask).toBe(false)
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
  fireEvent.click(photo())
  expect(now.local.layer).toBeNull()
  expect(screen.getByRole('button', { name: 'Vignette' })).toBeInTheDocument()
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
    within(screen.getByRole('list', { name: 'Copy mask from' })).getByRole('button', {
      name: 'Sea',
    })
  )
  expect(now.state.layers[0].mask).toEqual([])
})

it('says that a layer is gone, so that it can come back', () => {
  render(<Page layers={[layer('Sky')]} />)
  fromMenu('Sky', 'Delete layer')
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
  const removes = () => screen.getByRole('button', { name: 'Remove' })
  expect(tool('Brush')).toHaveAttribute('aria-pressed', 'true')
  expect(removes()).toHaveAttribute('aria-pressed', 'true')
  press('Alt')
  expect(removes()).toHaveAttribute('aria-pressed', 'false')
  act(() => void fireEvent.keyUp(document.body, { key: 'Alt' }))
  expect(removes()).toHaveAttribute('aria-pressed', 'true')

  const size = now.local.brush.size
  press(']')
  expect(now.local.brush.size).toBeGreaterThan(size)
  expect(now.local.showMask).toBe(true)
  press('m')
  expect(onNotice).toHaveBeenLastCalledWith('The mask is hidden.')
  expect(now.local.showMask).toBe(false)
  expect(page).toHaveBeenCalledTimes(1)
  window.removeEventListener('keydown', page)
})

it('begins Dodge & Burn with one press, and changes between both halves', () => {
  render(<Page layers={[layer('Sky')]} />)
  newLayer(/^Dodge & Burn/)
  expect(names()).toEqual(['Sky', 'Darken', 'Lighten'])
  expect(now.local).toMatchObject({ layer: { name: 'Lighten' }, tool: { type: 'mask', part: 0 } })
  expect(now.local.brush.opacity).toBe(0.15)
  expect(screen.getByText('Paint softly. Every stroke adds a little.')).toBeInTheDocument()
  // The color of the mask would hide the light, until somebody asks for it.
  expect(now.local.showMask).toBe(false)
  press('m')
  expect(now.local.showMask).toBe(true)

  act(() => now.local.setBrush({ ...now.local.brush, opacity: 0.3 }))
  press('o')
  expect(now.local.layer?.name).toBe('Darken')
  expect(now.local.brush.opacity).toBe(0.3)
  fireEvent.click(screen.getByRole('button', { name: 'Shadows' }))
  expect(now.state.layers.map(({ mask }) => mask.length)).toEqual([0, 2, 2])
  fireEvent.click(screen.getByRole('button', { name: 'Lighten' }))
  expect(now.local.layer?.name).toBe('Lighten')

  // There is one pair, and a half that was deleted comes back.
  newLayer(/^Dodge & Burn/)
  expect(names()).toHaveLength(3)
  fromMenu('Darken', 'Delete layer')
  press('o')
  expect(names()).toEqual(['Sky', 'Darken', 'Lighten'])
  expect(now.state.layers[1].mask).toHaveLength(2)

  // Another layer has its own brush.
  choose('Sky')
  expect(now.local.brush.opacity).toBe(1)
})

it('waits with a template until its place is drawn', () => {
  render(<Page layers={[]} />)
  newLayer(/^Darken the sky/)
  expect(now.local.tool).toEqual({ type: 'place', shape: 'linear' })
  expect(now.state.layers).toMatchObject([
    { name: 'Darken the sky', preset: 'sky', mask: [{ type: 'brush', strokes: [] }] },
  ])
  const part = {
    type: 'linear' as const,
    from: [0.5, 0] as [number, number],
    to: [0.5, 1] as [number, number],
  }
  act(() => now.local.placePart(part, true))
  expect(now.state.layers[0].mask).toEqual([part])
  expect(now.local.tool).toEqual({ type: 'mask', part: 0 })
})

const preset = (id: string, name: string) => ({
  ...{ id, name, position: 0, opacity: 0.5, start: 'brush', mask: [] },
  adjustments: { exposure: { exposure: 1 } },
})

it('saves a layer as a template, and says before what stays behind', async () => {
  render(<Page layers={[layer('Sea'), layer('Sky', { mask: [{ type: 'brush', strokes: [] }] })]} />)
  fromMenu('Sky', 'Save as a template…')
  const dialog = screen.getByRole('dialog', { name: 'Save as a template' })
  expect(dialog).toHaveTextContent('What you painted belongs to this photo and is not saved.')
  const name = within(dialog).getByRole('textbox', { name: 'Name' })
  expect(name).toHaveValue('Sky')

  api.addLayerPreset.mockRejectedValueOnce(new Error('There is a template with this name already.'))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save the template' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('with this name already')
  api.addLayerPreset.mockResolvedValueOnce(preset('1', 'Both'))
  fireEvent.change(name, { target: { value: 'Both' } })
  fireEvent.click(within(dialog).getByRole('radio', { name: 'All 2 layers' }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save the template' }))
  expect(await screen.findByText('“Both” is under “New layer” now.')).toBeInTheDocument()
  expect(api.addLayerPreset.mock.lastCall![0]).toMatchObject({
    name: 'Both',
    group: [{ name: 'Sea' }, { name: 'Sky', start: 'brush' }],
  })
})

it('uses, renames, sorts and deletes own templates where a layer begins', async () => {
  api.fetchLayerPresets.mockResolvedValue([preset('1', 'Lamp'), preset('2', 'Window')])
  render(<Page layers={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  const own = await screen.findByRole('list', { name: 'Your templates' })
  const menu = (name: string, entry: string) => {
    fireEvent.click(within(own).getByRole('button', { name: `Actions for ${name}` }))
    fireEvent.click(screen.getByRole('menuitem', { name: entry }))
  }
  menu('Lamp', 'Rename')
  const field = screen.getByRole('textbox', { name: 'Name of the template' })
  fireEvent.change(field, { target: { value: 'Lantern' } })
  press('Enter', field)
  await waitFor(() => expect(api.updateLayerPreset).toHaveBeenCalledWith('1', { name: 'Lantern' }))
  await waitFor(() =>
    expect(within(own).getByRole('button', { name: 'Actions for Window' })).toBeEnabled()
  )
  menu('Window', 'Move forward')
  await waitFor(() => expect(api.updateLayerPreset).toHaveBeenLastCalledWith('2', { position: 0 }))
  await waitFor(() =>
    expect(within(own).getByRole('button', { name: 'Actions for Window' })).toBeEnabled()
  )
  menu('Window', 'Delete')
  expect(api.deleteLayerPreset).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Delete the template' }))
  await waitFor(() => expect(api.deleteLayerPreset.mock.lastCall?.[0]).toBe('2'))

  fireEvent.click(within(own).getByRole('button', { name: /^Lamp/ }))
  expect(now.state.layers).toMatchObject([
    { name: 'Lamp', preset: '1', opacity: 0.5, look: { exposure: { exposure: 1 } } },
  ])
  expect(now.local.tool).toEqual({ type: 'mask', part: 0 })
})
