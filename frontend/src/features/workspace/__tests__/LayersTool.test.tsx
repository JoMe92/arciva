import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { QuickFixPanel } from '../components/QuickFixPanel'
import { hintOf } from '../layers/hints'
import { useLayerKeys } from '../layers/useLayerKeys'
import { useLocalEdits, type LocalEdits } from '../layers/useLocalEdits'
import { createDefaultQuickFixState, createLayerLook, type QuickFixState } from '../quickFixState'
import type { Layer } from '../layers/types'

vi.mock('../worker/client', () => ({
  renderLayerMask: async () => ({ width: 1, height: 1, data: new Uint8Array(1) }),
}))
vi.mock('../components/LookPreview', () => ({ LookPreview: () => null }))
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

function Page({
  layers,
  compact,
  working = false,
}: {
  layers: Layer[]
  compact?: boolean
  working?: boolean
}) {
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
      local={working ? { ...edits, working } : edits}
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
  onNotice.mockReset()
})

const newLayer = (name: RegExp) => {
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  const choice = screen.getByRole('dialog', { name: 'What do you want to edit?' })
  fireEvent.click(within(choice).getByRole('button', { name }))
}
const photo = () => screen.getByTestId('photo-foundation')

it('asks what to edit, and the tool for it is ready', () => {
  render(<Page layers={[]} />)
  fireEvent.click(screen.getByRole('button', { name: 'New layer' }))
  const choice = screen.getByRole('dialog', { name: 'What do you want to edit?' })
  expect(
    within(choice)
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
