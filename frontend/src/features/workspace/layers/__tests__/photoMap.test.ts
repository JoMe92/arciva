// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import {
  ProcessOptions,
  type QuickFixRenderer,
} from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import type { Corners } from '../../perspective/geometry'
import { knowsCorners, startRenderer } from '../../perspective/__tests__/renderer'
import { createDefaultQuickFixState, renderedPayload } from '../../quickFixState'
import { createPhotoMap } from '../photoMap'

const WIDTH = 240
const HEIGHT = 160
const RATIO = WIDTH / HEIGHT

function framed(change: {
  crop?: Partial<ReturnType<typeof createDefaultQuickFixState>['crop']>
  geometry?: Partial<ReturnType<typeof createDefaultQuickFixState>['geometry']>
}) {
  const state = createDefaultQuickFixState()
  Object.assign(state.crop, change.crop)
  Object.assign(state.geometry, change.geometry)
  return state
}

const FRAMINGS = {
  nothing: framed({}),
  crop: framed({ crop: { rect: { x: 0.1, y: 0.25, width: 0.5, height: 0.6 } } }),
  ratio: framed({ crop: { aspectRatio: 1 } }),
  angle: framed({ crop: { rotation: 7, rect: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 } } }),
  perspective: framed({ geometry: { vertical: -0.5, horizontal: 0.3 } }),
  flip: framed({ geometry: { flipHorizontal: true } }),
  lens: framed({ geometry: { distortionK1: -0.3, distortionK2: 0.1 } }),
  everything: framed({
    crop: { rotation: -4, rect: { x: 0.25, y: 0.2, width: 0.5, height: 0.55 } },
    geometry: { vertical: 0.4, horizontal: -0.2, flipVertical: true, distortionK1: -0.2 },
  }),
}

const CORNERS: Corners = [
  [0.08, -0.02],
  [0.95, 0.03],
  [1.06, 1.02],
  [-0.05, 0.97],
]
const LINED = {
  corners: framed({ geometry: { corners: CORNERS } }),
  'corners, and all others': framed({
    crop: { rotation: 5, rect: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 } },
    geometry: {
      corners: CORNERS,
      vertical: 0.3,
      horizontal: -0.2,
      flipHorizontal: true,
      distortionK1: -0.2,
    },
  }),
}

describe('createPhotoMap', () => {
  let renderer: QuickFixRenderer
  beforeAll(async () => {
    renderer = await startRenderer()
  })

  it.each(Object.entries(knowsCorners ? { ...FRAMINGS, ...LINED } : FRAMINGS))(
    'finds places as the renderer does: %s',
    async (_, state) => {
      // Red and green say where a pixel comes from.
      const photo = new Uint8Array(WIDTH * HEIGHT * 4)
      for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
          photo.set([x, y, 0, 255], (y * WIDTH + x) * 4)
        }
      }
      const options = new ProcessOptions()
      options.returnImageBitmap = false
      const payload = renderedPayload(state) ?? {}
      const frame = await renderer.process_frame(photo, WIDTH, HEIGHT, payload, options)
      const { width, height, data } = frame
      const map = createPhotoMap(state.crop, state.geometry, RATIO)
      let compared = 0
      for (let y = 8; y < height; y += 16) {
        for (let x = 8; x < width; x += 16) {
          const [u, v] = map.toPhoto((x + 0.5) / width, (y + 0.5) / height)
          // Outside of the photo there is nothing to compare.
          if (u < 0.03 || u > 0.97 || v < 0.03 || v > 0.97) continue
          const at = (y * width + x) * 4
          expect(Math.abs(u * WIDTH - 0.5 - data[at])).toBeLessThan(1.6)
          expect(Math.abs(v * HEIGHT - 0.5 - data[at + 1])).toBeLessThan(1.6)
          const [backX, backY] = map.toFrame(u, v)
          expect(backX * width).toBeCloseTo(x + 0.5, 2)
          expect(backY * height).toBeCloseTo(y + 0.5, 2)
          compared++
        }
      }
      expect(compared).toBeGreaterThan(20)
    }
  )

  it('knows the long edge of the whole photo', () => {
    const { crop, geometry } = framed({
      crop: { rect: { x: 0, y: 0, width: 0.5, height: 0.5 } },
    })
    expect(createPhotoMap(crop, geometry, 1.5).longEdge(300)).toBeCloseTo(600)
    expect(createPhotoMap(crop, geometry, 0.5).longEdge(300)).toBeCloseTo(1200)
  })
})
