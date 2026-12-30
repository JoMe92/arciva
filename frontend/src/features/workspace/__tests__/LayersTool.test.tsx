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
import { hintOf } from '../layers/hints'
import { useLayerKeys } from '../layers/useLayerKeys'
import { useLocalEdits, type LocalEdits } from '../layers/useLocalEdits'
import {
  createDefaultQuickFixState,
  createLayerLook,
  showInBlackWhite,
  type QuickFixState,
} from '../quickFixState'
import type { Layer } from '../layers/types'
import { NEW_EDITS } from '../../../shared/api/newEdits'
import { askLibraryFirst, type Answer } from '../../../shared/api/send'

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
  renderPlain(page, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    ),
  })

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

function Page({
  layers,
  photo,
  compact,
  working = false,
  onPhone = false,
}: {
  layers: Layer[]
  photo?: Partial<QuickFixState>
  compact?: boolean
  working?: boolean
  onPhone?: boolean
}) {
  const [saved, setSaved] = useState(() => ({ ...createDefaultQuickFixState(), ...photo, layers }))
  const [source] = useState({ url: '/photo', assetId: 'a', onPhone })
  const [onLive] = useState(() => () => undefined)
  const edits = useLocalEdits({
    source,
    state: saved,
    onChange: setSaved,
    onLive,
    onNotice: onDeleted,
  })
  useLayerKeys({ local: edits, active: true, onNotice })
  useEffect(() => void Object.assign(now, { state: saved, local: edits }))
  return (
    <QuickFixPanel
      compact={compact}
      hasSelection
      selectionCount={1}
      cropping={false}
      local={working ? { ...edits, working } : edits}
      versions={{ projectId: 'p', photoId: 'a', onApply: vi.fn() }}
      quickFixState={saved}
      onQuickFixChange={setSaved}
      onQuickFixGroupReset={vi.fn()}
      onQuickFixGlobalReset={vi.fn()}
      previewBusy={false}
    />
  )
}

/** Moves the handles of the tool, as somebody does on the photo. */
const use = () =>
  act(() => {
    const { tool, part } = now.local
    if (tool?.type === 'mask' && part) now.local.changePart(tool.part, part)
  })
const stroke = { points: [0.5, 0.5], radius: 0.1, hardness: 1, opacity: 1, erase: false }
const paint = () => act(() => void now.local.paint(stroke, now.local.erase))
const list = () => screen.getByRole('list', { name: 'Layers' })
const names = () => now.state.layers.map(({ name }) => name)
const tool = (name: string) =>
  within(screen.getByRole('group', { name: 'Mask tools' })).getByRole('button', { name })
const openPart = (name: string | RegExp) => fireEvent.click(screen.getByRole('tab', { name }))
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

const newLayer = (name: RegExp, tab = 'Tools') => {
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  fireEvent.click(screen.getByRole('tab', { name: tab }))
  const choice = screen.getByRole('dialog', { name: 'What do you want to edit?' })
  fireEvent.click(within(choice).getAllByRole('button', { name })[0])
}
const newTemplate = (name: RegExp) => newLayer(name, 'Templates')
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
  // Another tool takes the place of the brush that has painted nothing, once it is used.
  fireEvent.click(tool('Gradient'))
  expect(now.state.layers[0].mask.map(({ type }) => type)).toEqual(['brush'])
  use()
  expect(now.state.layers[0].mask.map(({ type }) => type)).toEqual(['linear'])

  newLayer(/^Whole photo/)
  expect(now.state.layers[1]).toMatchObject({ name: 'Whole photo', mask: [] })
  expect(now.local.tool).toBeNull()
})

it.each([true, false])('reserves versions and reset for the whole photo (compact: %s)', (compact) => {
  render(<Page compact={compact} layers={[]} />)
  if (compact) openPart('Layers')
  const actions = () => screen.queryAllByRole('button', { name: /^(Versions|Reset all)$/ })
  expect(actions()).toHaveLength(2)
  newLayer(/^Brush/)
  if (compact) expect(actions()).toHaveLength(0)
  else {
    expect(actions()).toHaveLength(2)
    for (const button of actions()) {
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('title', 'Only for the whole photo')
    }
  }
  act(() => now.local.selectLayer(null))
  expect(screen.getByRole('button', { name: 'Versions' })).toBeEnabled()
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
  expect(parts()).toEqual(['Develop', 'Light', 'Color', 'Crop', 'Detail', 'Looks', 'Retouch'])
})

it('ends the mask tool when leaving its controls, keeping the layer and its gradient', () => {
  render(<Page layers={[]} />)
  newLayer(/^Gradient/)
  expect(tool('Gradient')).toHaveAttribute('aria-pressed', 'true')
  openPart('Light')
  expect(now.local.tool).toBeNull()
  expect(now.local.layer?.mask[0].type).toBe('linear')
  openPart('Mask')
  expect(tool('Gradient')).toHaveAttribute('aria-pressed', 'false')
})

it('waits for a tap before there is a layer for an object', () => {
  render(<Page layers={[]} />)
  newLayer(/^Background/)
  expect(now.state.layers).toEqual([])
  expect(now.local.tool).toMatchObject({ type: 'object', background: true })
  // Only the photo says what to do.
  expect(screen.queryByText(/Everything around it gets edited/)).toBeNull()
  expect(hintOf(now.local)).toMatch(/Everything around it gets edited/)
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(now.local.tool).toBeNull()
})

it.each([true, false])(
  'leaves it to the photo to say that an object is searched (compact: %s)',
  (compact) => {
    const { rerender } = render(<Page compact={compact} layers={[]} />)
    if (compact) openPart('Layers')
    newLayer(/^Object/)
    expect(screen.queryByRole('group', { name: 'Mask tools' })).toBeNull()
    rerender(<Page compact={compact} layers={[]} working />)
    expect(screen.queryByText('Finding the object…')).toBeNull()
    // The tools are there already, so that the panel does not jump when the layer comes.
    expect(tool('Object')).toHaveAttribute('aria-pressed', 'true')
    const mask = screen.getByRole('region', { name: 'Mask' })
    for (const button of within(mask).getAllByRole('button')) expect(button).toBeDisabled()
    for (const slider of within(mask).getAllByRole('slider')) expect(slider).toBeDisabled()
  }
)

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
  use()
  expect(now.state.layers[0].mask).toMatchObject([
    { type: 'linear' },
    { type: 'radial', op: 'subtract' },
  ])
  fireEvent.click(screen.getByRole('button', { name: 'More for the mask' }))
  const areas = screen.getByRole('list', { name: 'Areas of the mask' })
  expect(within(areas).getAllByRole('listitem')).toHaveLength(2)
  const other = screen.getByRole('group', { name: 'Only where another area is as well' })
  fireEvent.click(within(other).getByRole('button', { name: 'Brightness' }))
  expect(now.state.layers[0].mask).toHaveLength(2)
  fireEvent.change(screen.getByRole('slider', { name: 'From' }), { target: { value: '30' } })
  fireEvent.blur(screen.getByRole('slider', { name: 'From' }))
  expect(now.local.part).toMatchObject({ type: 'luma', op: 'intersect' })
})

it('changes nothing when a tool is only tried', () => {
  const sky = layer('Sky', { mask: [{ type: 'linear', from: [0, 0], to: [0, 1] }] })
  render(<Page layers={[sky]} />)
  const before = now.state
  choose('Sky')
  openPart('Mask')
  for (const name of ['Color', 'Circle', 'Brightness', 'Brush', 'Object']) {
    fireEvent.click(tool(name))
    expect(tool(name)).toHaveAttribute('aria-pressed', 'true')
  }
  // The range of a color says nothing before the color is chosen.
  fireEvent.click(tool('Color'))
  fireEvent.change(screen.getByRole('slider', { name: 'Range' }), { target: { value: '30' } })
  fireEvent.click(tool('Color'))
  expect(now.local.tool).toBeNull()
  expect(now.state).toBe(before)
})

it('paints and takes away as often as one likes, and never the opposite', () => {
  const sky = layer('Sky', { mask: [{ type: 'linear', from: [0, 0], to: [0, 1] }] })
  render(<Page layers={[sky]} />)
  choose('Sky')
  openPart('Mask')
  fireEvent.click(tool('Brush'))
  for (let turn = 0; turn < 6; turn++) {
    fireEvent.click(screen.getByRole('button', { name: turn % 2 ? 'Add' : 'Remove' }))
    paint()
  }
  expect(now.state.layers[0].mask).toHaveLength(3)
  const [, takes, adds] = now.state.layers[0].mask
  expect(takes).toMatchObject({ op: 'subtract' })
  expect(adds).toMatchObject({ op: 'add' })
})

it('lets a tap decide for objects, so there is nothing to add or to remove', () => {
  render(<Page layers={[layer('Sky')]} />)
  choose('Sky')
  openPart('Mask')
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  fireEvent.click(tool('Object'))
  expect(now.local.tool).toEqual({ type: 'object', op: 'add' })
  expect(screen.queryByRole('group', { name: 'What the tools do' })).toBeNull()
  fireEvent.click(tool('Brush'))
  expect(screen.getByRole('button', { name: 'Add' })).toHaveAttribute('aria-pressed', 'true')
})

it('has the mask as the first part on a phone too, and one press leads to it and back', () => {
  render(<Page compact layers={[layer('Sky')]} />)
  const parts = () =>
    screen.getAllByRole('tab').map((tab) => tab.textContent?.replace(' changed', '').trim())
  expect(parts()).not.toContain('Mask')
  expect(parts().at(-1)).toBe('Layers')
  openPart(/^Layers/)
  const tools = screen.getByRole('group', { name: 'Tools' })
  fireEvent.click(within(tools).getByRole('button', { name: /^Layers/ }))
  expect(screen.queryByRole('group', { name: 'Mask tools' })).toBeNull()
  choose('Sky')
  expect(parts()).toEqual(['Mask', 'Light', 'Color', 'Detail', 'Layers'])
  expect(screen.queryByRole('list', { name: 'Layers' })).toBeNull()
  expect(tool('Brush')).toBeInTheDocument()
  expect(screen.getByText(/^Editing/)).toHaveTextContent('Editing Sky')
  openPart(/^Layers/)
  expect(now.local.layer?.name).toBe('Sky')
  expect(screen.queryByRole('group', { name: 'Mask tools' })).toBeNull()
  // Without a mask, there are only its sliders.
  newLayer(/^Whole photo/)
  expect(screen.getByRole('tab', { name: 'Light' })).toHaveAttribute('aria-selected', 'true')
  openPart(/^Layers/)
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
    within(screen.getByRole('list', { name: 'Copy mask from' })).getByRole('button', {
      name: 'Sea',
    })
  )
  expect(now.state.layers[0].mask).toEqual([])
})

it.each([false, true])('resets only the values of one layer (compact: %s)', (compact) => {
  const sky = layer('Sky', {
    enabled: false,
    opacity: 0.4,
    mask: [{ type: 'brush', op: 'add', strokes: [stroke] }],
  })
  sky.look.exposure.exposure = 1
  sky.look.color.saturation = 0.6
  sky.look = showInBlackWhite(sky.look, true)
  sky.look.blackWhite.red = 0.3
  const sea = layer('Sea')
  const photo = createDefaultQuickFixState()
  photo.exposure.exposure = -1
  render(<Page compact={compact} layers={[sky, sea]} photo={photo} />)
  if (compact) openPart(/^Layers/)
  const reset = within(list()).getByRole('button', { name: 'Reset values of layer “Sky”' })
  expect(reset).toHaveAttribute('title', 'Reset values of layer “Sky”')
  fireEvent.click(reset)
  const look = createLayerLook()
  look.blackWhite.enabled = true
  look.blackWhite.aside = sky.look.blackWhite.aside
  expect(now.state).toEqual({ ...photo, layers: [{ ...sky, opacity: 1, look }, sea] })
  expect(onDeleted).toHaveBeenCalledWith('Values of layer “Sky” reset.', undefined)
  expect(within(list()).queryByRole('button', { name: /^Reset values/ })).toBeNull()
})

it('says that a layer is gone, so that it can come back', () => {
  render(<Page layers={[layer('Sky')]} />)
  fromMenu('Sky', 'Delete layer')
  expect(now.state.layers).toEqual([])
  expect(onDeleted).toHaveBeenCalledWith('Layer “Sky” deleted.', undefined)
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
  paint()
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

it.each([true, false])('changes the soft edge while painting (compact: %s)', (compact) => {
  render(<Page compact={compact} layers={[layer('Sky')]} />)
  if (compact) openPart(/^Layers/)
  choose('Sky')
  press('b')
  const brush = now.local.brush
  const light = screen.getByRole('tab', { name: 'Light' })
  fireEvent.click(light)
  light.focus()
  expect(press('.', light)).toBe(false)
  expect(now.local.brush).toEqual({ ...brush, softness: 0.55 })
  expect(now.local.paints).toBe(true)
  expect(light).toHaveFocus()
  expect(light).toHaveAttribute('aria-selected', 'true')
  expect(now.state.layers[0].mask).toEqual([])

  openPart('Mask')
  const edge = screen.getByRole('slider', { name: 'Soft edge' })
  expect(edge).toHaveAttribute('aria-valuetext', '55')
  expect(edge).toHaveAttribute('aria-keyshortcuts', ', .')
  expect(edge).toHaveAttribute('title', 'Soft edge (, / .)')
  press(',')
  expect(edge).toHaveAttribute('aria-valuetext', '50')
})

it('keeps the edge in range and leaves decimal marks to the number field', () => {
  render(<Page layers={[layer('Sky')]} />)
  choose('Sky')
  expect(press(',')).toBe(true)
  press('e')
  const edge = screen.getByRole('slider', { name: 'Soft edge' })
  fireEvent.change(edge, { target: { value: '2' } })
  press(',')
  expect(now.local.brush.softness).toBe(0)
  fireEvent.change(edge, { target: { value: '99' } })
  press('.')
  expect(now.local.brush.softness).toBe(1)
  expect(now.local.erase).toBe(true)

  fireEvent.click(screen.getByRole('button', { name: 'Soft edge 100, enter a number' }))
  const field = screen.getByRole('textbox', { name: 'Soft edge value' })
  expect(press(',', field)).toBe(true)
  expect(now.local.brush.softness).toBe(1)
})

it('begins Dodge & Burn with one press, and changes between both halves', () => {
  render(<Page layers={[layer('Sky')]} />)
  newTemplate(/^Dodge & Burn/)
  expect(names()).toEqual(['Sky', 'Darken', 'Lighten'])
  expect(now.local).toMatchObject({ layer: { name: 'Lighten' }, tool: { type: 'mask', part: 0 } })
  expect(now.local.brush.opacity).toBe(0.15)
  // The photo says what to do, and the panel does not repeat it.
  expect(hintOf(now.local)).toBe('Paint softly. Every stroke adds a little.')
  expect(screen.queryByText(/Paint softly/)).toBeNull()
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
  newTemplate(/^Dodge & Burn/)
  expect(names()).toHaveLength(3)
  fromMenu('Darken', 'Delete layer')
  press('o')
  expect(names()).toEqual(['Sky', 'Darken', 'Lighten'])
  expect(now.state.layers[1].mask).toHaveLength(2)

  // A press on the row of the other half goes on with the brush.
  choose('Lighten')
  expect(now.local).toMatchObject({ layer: { name: 'Lighten' }, tool: { type: 'mask', part: 0 } })
  // Also later, when another layer was chosen meanwhile, or the tool was put away.
  choose('Sky')
  expect(now.local.tool).toBeNull()
  choose('Darken')
  expect(now.local.tool).toEqual({ type: 'mask', part: 0 })
  act(() => now.local.leave())
  choose('Darken')
  expect(now.local.tool).toEqual({ type: 'mask', part: 0 })
  // Another layer has its own brush.
  choose('Sky')
  expect(now.local).toMatchObject({ tool: null, brush: { opacity: 1 } })
})

it.each([true, false])('has the strength of Dodge & Burn at one place (compact: %s)', (compact) => {
  render(<Page compact={compact} layers={[]} />)
  if (compact) openPart('Layers')
  newTemplate(/^Dodge & Burn/)
  const mask = screen.getByRole('region', { name: 'Mask' })
  const names = within(mask)
    .getAllByRole('slider')
    .map((slider) => slider.getAttribute('aria-label'))
  expect(names).toEqual(['Strength', 'Size', 'Soft edge', 'Opacity of the layer'])
  const strength = within(mask).getByRole('slider', { name: 'Strength' })
  const lighten = within(mask).getByRole('button', { name: 'Lighten' })
  expect(lighten.compareDocumentPosition(strength)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  expect(strength.compareDocumentPosition(tool('Brush'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
})

it('begins with the brush of the template, and takes away with a strength of its own', () => {
  render(<Page layers={[]} />)
  newTemplate(/^Dodge & Burn/)
  const reset = () => screen.queryAllByRole('button', { name: /^Reset (Size|Strength|Soft edge)/ })
  expect(reset()).toHaveLength(0)
  act(() => now.local.setBrush({ ...now.local.brush, opacity: 0.4 }))
  expect(reset()).toHaveLength(1)
  fireEvent.click(reset()[0])
  expect(now.local.brush.opacity).toBe(0.15)

  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  expect(now.local.brush.opacity).toBe(1)
  expect(reset()).toHaveLength(0)
  act(() => now.local.setBrush({ ...now.local.brush, opacity: 0.7 }))
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(now.local.brush.opacity).toBe(0.15)
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  expect(now.local.brush.opacity).toBe(0.7)
})

it('waits with a template until its place is drawn', () => {
  render(<Page layers={[]} />)
  newTemplate(/^Darken the sky/)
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
  await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('“Both” is under “New layer” now.'))
  expect(api.addLayerPreset.mock.lastCall![0]).toMatchObject({
    name: 'Both',
    group: [{ name: 'Sea' }, { name: 'Sky', start: 'brush' }],
  })
})

it('uses, renames, sorts and deletes own templates where a layer begins', async () => {
  api.fetchLayerPresets.mockResolvedValue([preset('1', 'Lamp'), preset('2', 'Window')])
  render(<Page layers={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  fireEvent.click(screen.getByRole('tab', { name: 'Templates' }))
  const own = await screen.findByRole('list', { name: 'Your templates' })
  const menu = (name: string, entry: string) => {
    fireEvent.click(within(own).getByRole('button', { name: `Actions for ${name}` }))
    fireEvent.click(screen.getByRole('menuitem', { name: entry }))
  }
  // They come before those of Arciva.
  const lists = within(screen.getByRole('tabpanel')).getAllByRole('list')
  expect(lists.map((list) => list.getAttribute('aria-label'))).toEqual([
    'Your templates',
    'From Arciva',
  ])

  // A name that is taken: the field stays, and says so until something is typed.
  api.updateLayerPreset.mockRejectedValueOnce(new Error('There is a template with this name.'))
  menu('Lamp', 'Rename')
  const refused = screen.getByRole('textbox', { name: 'Name of the template' })
  fireEvent.change(refused, { target: { value: 'window' } })
  press('Enter', refused)
  expect(await screen.findByRole('alert')).toHaveTextContent('There is a template with this name.')
  expect(refused).toHaveValue('window')
  expect(refused).toHaveAccessibleDescription('There is a template with this name.')
  fireEvent.blur(refused)
  expect(api.updateLayerPreset).toHaveBeenCalledTimes(1)
  fireEvent.change(refused, { target: { value: 'windows' } })
  expect(screen.queryByRole('alert')).toBeNull()
  press('Escape', refused)
  expect(within(own).getByRole('button', { name: 'Actions for Lamp' })).toHaveFocus()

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

it('never moves the lines of a tool sideways, also with the focus on a number', () => {
  const [css] = Object.values(
    import.meta.glob<string>('/src/design-system/components.css', {
      query: '?raw',
      import: 'default',
      eager: true,
    })
  )
  const rule = (selector: string) => css.split(`\n  ${selector} {`)[1].split('}')[0]
  // What is only hidden can be scrolled by the focus.
  expect(rule('.layer-controls')).toContain('overflow: clip')
  expect(rule('.slider-line button:last-child')).toContain('margin-right: 0')
})

it('finds portrait areas only on request and keeps the selected areas as editable layers', async ({
  onTestFinished,
}) => {
  const sendRequest = vi.fn<Answer>()
  const server: Answer = async (url, init) =>
    url.endsWith('/features') ? Response.json({ features: [NEW_EDITS] }) : sendRequest(url, init)
  askLibraryFirst(Promise.resolve(server))
  onTestFinished(() => askLibraryFirst(null))
  sendRequest.mockResolvedValueOnce(
    Response.json({
      people: [
        {
          box: [0.1, 0.3, 0.2, 0.4],
          parts: [
            { kind: 'eyes', png: btoa('eyes') },
            { kind: 'lips', png: btoa('lips') },
            { kind: 'hair', png: btoa('hair') },
          ],
        },
      ],
    })
  )
  sendRequest.mockResolvedValueOnce(Response.json({ name: 'mask-1' }))
  sendRequest.mockResolvedValueOnce(Response.json({ name: 'mask-2' }))
  render(<Page layers={[layer('Eyes')]} />)
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  expect(sendRequest).not.toHaveBeenCalled()
  openPart('Portrait')
  const picker = within(screen.getByRole('dialog'))
  fireEvent.click(await picker.findByRole('button', { name: 'Eyes' }))
  fireEvent.click(picker.getByRole('button', { name: 'Lips' }))
  expect(names()).toEqual(['Eyes'])
  expect(sendRequest).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/\/v1\/assets\/a\/portrait-masks$/),
    expect.objectContaining({ method: 'POST', signal: expect.any(AbortSignal) })
  )
  fireEvent.click(picker.getByRole('button', { name: 'Create 2 layers' }))
  await waitFor(() => expect(names()).toEqual(['Eyes', 'Eyes 2', 'Lips']))
  expect(sendRequest).toHaveBeenCalledTimes(3)
  for (const [url, init] of sendRequest.mock.calls.slice(1)) {
    expect(url).toMatch(/\/v1\/assets\/a\/edit-images$/)
    expect(init?.body).toMatchObject({ type: 'image/png', size: 4 })
  }
  expect(now.local.layer?.name).toBe('Lips')
  expect(now.local.showMask).toBe(true)
  expect(now.local.part).toMatchObject({ type: 'image', image: 'mask-2' })
  expect(now.state.layers[1].mask).toMatchObject([{ type: 'image', image: 'mask-1' }])
  expect(now.state.layers[1].look).toEqual(createLayerLook())
  fireEvent.click(tool('Brush'))
  paint()
  expect(now.local.layer?.mask.map(({ type }) => type)).toEqual(['image', 'brush'])
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  expect(screen.getByRole('tab', { name: 'Portrait' })).toHaveAttribute('aria-selected', 'false')
  expect(sendRequest).toHaveBeenCalledTimes(3)
})

it('paints on a phone photo without asking for server templates or external masks', () => {
  render(<Page layers={[]} onPhone />)
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  const choice = screen.getByRole('dialog', { name: 'What do you want to edit?' })
  expect(within(choice).queryByRole('button', { name: /^Object/ })).toBeNull()
  expect(within(choice).queryByRole('tab', { name: 'Portrait' })).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: 'Templates' }))
  expect(within(choice).queryByText('Mute the background')).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: 'Tools' }))
  fireEvent.click(within(choice).getByRole('button', { name: /^Brush/ }))
  paint()
  expect(now.state.layers[0].mask[0]).toMatchObject({ type: 'brush', strokes: [stroke] })
  expect(
    within(screen.getByRole('group', { name: 'Mask tools' })).queryByRole('button', {
      name: 'Object',
    })
  ).toBeNull()
  expect(api.fetchLayerPresets).not.toHaveBeenCalled()
  act(() => now.local.selectLayer(null))
  openPart('Retouch')
  const repairs = within(screen.getByRole('group', { name: 'Retouch tools' }))
  expect(repairs.getByRole('button', { name: 'Heal' })).toBeInTheDocument()
  expect(repairs.getByRole('button', { name: 'Clone' })).toBeInTheDocument()
  expect(repairs.queryByRole('button', { name: 'Remove' })).toBeNull()
  expect(repairs.queryByRole('button', { name: 'Dust' })).toBeNull()
})

it('waits for New layer before loading templates and shares one request across visits', async () => {
  render(<Page layers={[]} />)
  expect(api.fetchLayerPresets).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  await waitFor(() => expect(api.fetchLayerPresets).toHaveBeenCalledOnce())
  openPart('Templates')
  openPart('Tools')
  openPart('Templates')
  expect(api.fetchLayerPresets).toHaveBeenCalledOnce()
})

it.each([true, false])(
  'opens the sliders of a whole-photo template (compact: %s)',
  async (compact) => {
    api.fetchLayerPresets.mockResolvedValue([{ ...preset('1', 'Haze'), start: 'whole' }])
    render(<Page compact={compact} layers={[]} />)
    if (compact) openPart('Layers')
    fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
    openPart('Templates')
    fireEvent.click(await screen.findByRole('button', { name: /^Haze/ }))
    expect(screen.getByRole('tab', { name: /^Light/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('slider', { name: 'Opacity of the layer' })).toHaveValue('50')
  }
)

it('keeps photo effects optional, adjustable and separate from the layers already on the photo', () => {
  render(<Page layers={[layer('Sky')]} />)
  const open = () => {
    fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
    openPart('Templates')
  }
  const enabled = () => screen.getByRole('switch', { name: 'Photo effects' })
  const orton = () =>
    within(screen.getByRole('dialog')).queryByRole('button', { name: /^Orton glow/ })
  open()
  expect(enabled()).not.toBeChecked()
  expect(orton()).toBeNull()
  fireEvent.click(enabled())
  fireEvent.click(screen.getByText('Choose visible effects'))
  fireEvent.click(screen.getByRole('switch', { name: 'Golden hour' }))
  fireEvent.click(screen.getByText('Choose visible effects'))
  expect(screen.queryByRole('button', { name: /^Golden hour/ })).toBeNull()
  expect(names()).toEqual(['Sky'])
  fireEvent.click(orton()!)
  expect(names()).toEqual(['Sky', 'Orton glow'])
  expect(now.local.layer).toMatchObject({ preset: 'orton', mask: [], enabled: true, opacity: 0.3 })
  expect(now.local.showMask).toBe(false)
  expect(now.local.tool).toBeNull()
  const opacity = screen.getByRole('slider', { name: 'Opacity of the layer' })
  fireEvent.change(opacity, { target: { value: '47' } })
  fireEvent.blur(opacity)
  expect(now.local.layer?.opacity).toBe(0.47)
  expect(now.state.layers[0]).toEqual(layer('Sky'))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show Orton glow' }))
  expect(now.local.layer?.enabled).toBe(false)
  open()
  expect(enabled()).toBeChecked()
  expect(orton()).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Golden hour/ })).toBeNull()
  fireEvent.click(enabled())
  expect(orton()).toBeNull()
  expect(now.local.layer).toMatchObject({ enabled: false, opacity: 0.47 })
})

it('applies an effect on a phone photo without a request for account templates', () => {
  render(<Page compact onPhone layers={[]} />)
  openPart('Layers')
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  openPart('Templates')
  fireEvent.click(screen.getByRole('switch', { name: 'Photo effects' }))
  fireEvent.click(screen.getByRole('button', { name: /^Matte film/ }))
  expect(now.local.layer?.name).toBe('Matte film')
  expect(screen.getByRole('slider', { name: 'Opacity of the layer' })).toHaveValue('65')
  expect(api.fetchLayerPresets).not.toHaveBeenCalled()
})
