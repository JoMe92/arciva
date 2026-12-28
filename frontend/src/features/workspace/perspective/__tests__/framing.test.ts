// @vitest-environment node
import {
  ProcessOptions,
  type QuickFixRenderer,
} from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  createCropDraft,
  cropFromDraft,
  fitFrame,
  FULL_FRAME,
  moveFrame,
  resizeFrame,
  turnFrame,
  visibleFrame,
} from '../../cropUtils'
import { createPhotoMap } from '../../layers/photoMap'
import type { Position } from '../../layers/types'
import {
  createDefaultQuickFixState,
  geometryEqual,
  mirrorEdits,
  quickFixStateFromApi,
  quickFixStateToPayload,
  renderedPayload,
  type QuickFixState,
} from '../../quickFixState'
import { fitCrop, framingForPhoto, withGeometry, withGuides, withoutGroup } from '../framing'
import type { GuideLine, Guides } from '../geometry'
import { knowsCorners, startRenderer } from './renderer'

const RATIO = 1.5
const LEANING: GuideLine[] = [
  { from: [0.3, 0.2], to: [0.24, 0.85], direction: 'vertical' },
  { from: [0.72, 0.15], to: [0.8, 0.9], direction: 'vertical' },
]
const LEVEL: GuideLine[] = [
  { from: [0.2, 0.3], to: [0.8, 0.34], direction: 'horizontal' },
  { from: [0.2, 0.75], to: [0.8, 0.72], direction: 'horizontal' },
]
const guides = (change: Partial<Guides> = {}): Guides => ({
  mode: 'both',
  lines: LEANING,
  strength: 1,
  aspect: 0,
  ...change,
})
const start = createDefaultQuickFixState

describe.runIf(knowsCorners)('a photo that is straightened with lines', () => {
  let renderer: QuickFixRenderer
  beforeAll(async () => {
    renderer = await startRenderer()
  })

  async function render(state: QuickFixState, ratio = RATIO) {
    const [width, height] =
      ratio >= 1 ? [360, Math.round(360 / ratio)] : [Math.round(360 * ratio), 360]
    const photo = new Uint8Array(width * height * 4).fill(255)
    const options = new ProcessOptions()
    options.returnImageBitmap = false
    return renderer.process_frame(photo, width, height, renderedPayload(state) ?? {}, options)
  }
  /** Pixels without photo. */
  async function emptyPixels(state: QuickFixState, ratio = RATIO) {
    const { data } = await render(state, ratio)
    let empty = 0
    for (let at = 3; at < data.length; at += 4) if (data[at] < 255) empty++
    return empty
  }

  it.each([
    ['upright', LEANING, 'vertical'],
    ['level', LEVEL, 'horizontal'],
    ['all four', [...LEANING, ...LEVEL], 'both'],
  ] as const)('makes %s lines straight', (_, lines, mode) => {
    const state = withGuides(start(), guides({ lines: [...lines], mode }), RATIO)
    const { toFrame } = createPhotoMap(start().crop, state.geometry, RATIO)
    for (const { from, to, direction } of lines) {
      const [a, b] = [toFrame(...from), toFrame(...to)]
      const axis = direction === 'vertical' ? 0 : 1
      expect(Math.abs(a[axis] - b[axis])).toBeLessThan(1e-3)
    }
  })

  it('replaces the angle and the sliders, and adds what is changed afterwards', () => {
    // As "Auto" of the crop leaves it: an angle, and the largest frame without empty corners.
    const tilted = start()
    tilted.crop = { ...tilted.crop, rotation: -4 }
    tilted.crop = fitCrop(tilted.crop, tilted.geometry, RATIO)
    tilted.crop.rect = fitFrame(FULL_FRAME, 4, RATIO)
    tilted.geometry = { ...tilted.geometry, vertical: -0.3, horizontal: 0.24, distortionK1: 0.1 }
    const lens = withGeometry(start(), { ...start().geometry, distortionK1: 0.1 }, RATIO)

    // One line alone changes nothing yet.
    const one = withGuides(tilted, guides({ lines: [LEANING[0]] }), RATIO)
    expect(one.crop.rotation).toBe(-4)
    const state = withGuides(one, guides(), RATIO)
    expect(state.crop.rotation).toBe(0)
    expect(state.geometry).toMatchObject({ vertical: 0, horizontal: 0, distortionK1: 0.1 })
    // The photo is as if nobody had tilted it before.
    expect(state).toEqual(withGuides(lens, guides(), RATIO))

    const later = { ...state, geometry: { ...state.geometry, vertical: 0.1 } }
    later.crop = { ...later.crop, rotation: 1 }
    const stronger = withGuides(later, guides({ strength: 1.1 }), RATIO)
    expect([stronger.crop.rotation, stronger.geometry.vertical]).toEqual([1, 0.1])
    // Lines that were looked for again start again.
    expect(withGuides(later, guides(), RATIO, true).crop.rotation).toBe(0)
  })

  it('keeps an own frame when the angle goes to 0', () => {
    const own = start()
    own.crop = { ...own.crop, rotation: 3, rect: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 } }
    expect(withGuides(own, guides(), RATIO).crop).toEqual({ ...own.crop, rotation: 0 })
  })

  it('does not tilt a photo with an angle that gets the lines of another one', () => {
    const source = withGuides(start(), guides(), RATIO)
    const own = start()
    own.crop = { ...own.crop, rotation: 5 }
    const take = { crop: false, geometry: true }
    expect(framingForPhoto(own, source, take, RATIO, RATIO).crop.rotation).toBe(0)
    const straight = { ...own, geometry: source.geometry }
    expect(framingForPhoto(straight, source, take, RATIO, RATIO).crop.rotation).toBe(5)
  })

  it.each([
    ['nothing else', (state: QuickFixState) => state],
    ['an angle', (state: QuickFixState) => ({ ...state, crop: { ...state.crop, rotation: 6 } })],
    [
      'a crop at the edge',
      (state: QuickFixState) => ({
        ...state,
        crop: { ...state.crop, rect: { x: 0, y: 0.4, width: 0.7, height: 0.6 } },
      }),
    ],
    ['a square', (state: QuickFixState) => ({ ...state, crop: { ...state.crop, aspectRatio: 1 } })],
    ['a mirrored photo', (state: QuickFixState) => mirrorEdits(state, 'horizontal')],
    [
      'the sliders and the lens',
      (state: QuickFixState) => ({
        ...state,
        geometry: { ...state.geometry, vertical: 0.3, horizontal: -0.2, distortionK1: -0.15 },
      }),
    ],
  ])('leaves no empty corners with %s', async (_, prepare) => {
    for (const ratio of [RATIO, 1 / RATIO]) {
      const state = withGuides(prepare(start()), guides({ lines: [...LEANING, ...LEVEL] }), ratio)
      expect(state.geometry.corners).not.toBeNull()
      expect(await emptyPixels(state, ratio)).toBe(0)
      // Mirrored afterwards, it shows the same part.
      expect(await emptyPixels(mirrorEdits(state, 'vertical'), ratio)).toBe(0)
    }
  })

  it('keeps a crop that fits, and gives back what the perspective took', () => {
    const small = {
      ...start(),
      crop: { ...start().crop, rect: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 } },
    }
    expect(withGuides(small, guides(), RATIO).crop).toEqual(small.crop)

    const edge = {
      ...start(),
      crop: { ...start().crop, rect: { x: 0, y: 0, width: 0.6, height: 1 } },
    }
    const strong = withGuides(edge, guides(), RATIO)
    expect(strong.crop.rect!.height).toBeLessThan(1)
    expect(withGuides(strong, guides({ strength: 0 }), RATIO).crop).toEqual(edge.crop)
    // Also after the page was loaded again, if nobody chose a crop.
    const whole = withGuides(start(), guides(), RATIO)
    const loaded = quickFixStateFromApi(JSON.parse(JSON.stringify(quickFixStateToPayload(whole))))!
    expect(loaded).toEqual(whole)
    expect(withoutGroup(loaded, 'geometry', RATIO)).toEqual(start())
  })

  it('stays as it is with lines that contradict each other', () => {
    const before = withGuides(start(), guides(), RATIO)
    const crossed: GuideLine = { from: [0.4, 0.2], to: [0.7, 0.8], direction: 'vertical' }
    const after = withGuides(before, guides({ lines: [...LEANING, crossed] }), RATIO)
    expect(after.geometry.corners).toEqual(before.geometry.corners)
    expect(after.geometry.guides!.lines).toHaveLength(3)
    // One line alone says nothing about a perspective.
    expect(withGuides(before, guides({ lines: [LEANING[0]] }), RATIO).geometry.corners).toBeNull()
  })

  it('does not touch a saved photo with empty corners until somebody changes it', async () => {
    const old = start()
    old.geometry.vertical = 0.6
    expect(await emptyPixels(old)).toBeGreaterThan(0)
    const draft = createCropDraft('photo', old.crop, RATIO, old.geometry)
    expect(cropFromDraft(draft)).toEqual(old.crop)
    const changed = withGeometry(old, { ...old.geometry, vertical: 0.61 }, RATIO)
    expect(await emptyPixels(changed)).toBe(0)
  })

  it('keeps the frame inside of the photo while it is dragged and turned', async () => {
    const state = withGuides(start(), guides(), RATIO)
    let draft = createCropDraft('photo', state.crop, RATIO, state.geometry)
    expect(visibleFrame(draft).width).toBeCloseTo(state.crop.rect!.width, 4)
    draft = { ...draft, frame: resizeFrame(draft, visibleFrame(draft), 'nw', 0.3, 0.3) }
    draft = { ...draft, frame: moveFrame(draft, visibleFrame(draft), -1, -1) }
    expect(await emptyPixels({ ...state, crop: cropFromDraft(draft) })).toBe(0)
    draft = turnFrame({ ...draft, angle: -9, ratio: 1.5 })
    expect(await emptyPixels({ ...state, crop: cropFromDraft(draft) })).toBe(0)
  })

  it('suits a photo of another shape', async () => {
    const source = withGuides(start(), guides(), RATIO)
    const own = start()
    const copied = framingForPhoto(own, source, { crop: true, geometry: true }, RATIO, 0.75)
    expect(geometryEqual(copied.geometry, source.geometry)).toBe(false)
    expect(copied.geometry.guides).toEqual(source.geometry.guides)
    expect(await emptyPixels({ ...own, ...copied }, 0.75)).toBe(0)
    // Its crop stays, as only the perspective was copied.
    const crop = { ...own.crop, rect: { x: 0.45, y: 0.45, width: 0.1, height: 0.1 } }
    const only = framingForPhoto(
      { ...own, crop },
      source,
      { crop: false, geometry: true },
      RATIO,
      0.75
    )
    expect(only.crop).toEqual(crop)
  })

  it('shows a mask, a repair and a layer at the same place as the picture', async () => {
    const state = withGuides(start(), guides({ lines: [...LEANING, ...LEVEL] }), RATIO)
    state.crop = fitCrop({ ...state.crop, rotation: 3, rect: null }, state.geometry, RATIO)
    const center: Position = [0.42, 0.55]
    const payload: any = renderedPayload(state)
    payload.layers = [
      {
        id: 'a',
        enabled: true,
        opacity: 1,
        adjustments: { exposure: { exposure: -3 } },
        mask: [
          {
            type: 'radial',
            center,
            radius: [0.05, 0.05],
            angle: 0,
            feather: 0,
            op: 'add',
            invert: false,
          },
        ],
      },
    ]
    const [width, height] = [360, 240]
    const options = new ProcessOptions()
    options.returnImageBitmap = false
    const photo = new Uint8Array(width * height * 4)
      .fill(200)
      .map((value, at) => (at % 4 === 3 ? 255 : value))
    const frame = await renderer.process_frame(photo, width, height, payload, options)
    const { data } = frame
    let [x, y, dark] = [0, 0, 0]
    for (let at = 0; at < data.length; at += 4)
      if (data[at] < 150) {
        x += (at / 4) % frame.width
        y += Math.floor(at / 4 / frame.width)
        dark++
      }
    expect(dark).toBeGreaterThan(50)
    const [left, top] = createPhotoMap(state.crop, state.geometry, RATIO).toFrame(...center)
    expect(Math.abs(x / dark + 0.5 - left * frame.width)).toBeLessThan(1.5)
    expect(Math.abs(y / dark + 0.5 - top * frame.height)).toBeLessThan(1.5)
  })
})
