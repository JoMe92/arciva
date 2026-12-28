import * as renderer from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { GRAIN_FILMS } from '../grain/films'
import { placeForGrain } from '../grain/photoPart'

/** Before 0.9, there are no films. These tests wait for it. */
const knowsFilms = 'set_look_lut' in renderer.QuickFixRenderer.prototype
const PACKAGE = 'node_modules/@JoMe92/quickfix-renderer'

type Pixels = { data: Uint8Array; width: number; height: number }
const gradient = (width: number, height: number): Pixels => {
  const data = new Uint8Array(width * height * 4)
  for (let at = 0; at < width * height; at++)
    data.set([40 + ((at % width) * 180) / width, 120, 90, 255], 4 * at)
  return { data, width, height }
}
const cut = ({ data, width }: Pixels, x: number, y: number, w: number, h: number): Pixels => {
  const part = new Uint8Array(w * h * 4)
  for (let row = 0; row < h; row++) {
    const from = 4 * ((y + row) * width + x)
    part.set(data.subarray(from, from + 4 * w), 4 * row * w)
  }
  return { data: part, width: w, height: h }
}

describe.skipIf(!knowsFilms)('the films of the renderer', () => {
  // The types of Node are not part of the web app.
  const { process } = globalThis as unknown as {
    process: {
      cwd: () => string
      getBuiltinModule: (name: string) => {
        readFileSync: (path: string, encoding?: string) => BufferSource & string
      }
    }
  }
  const read = (name: string, encoding?: string) =>
    process
      .getBuiltinModule('node:fs')
      .readFileSync(`${process.cwd()}/${PACKAGE}/${name}`, encoding)
  let engine: renderer.QuickFixRenderer
  const render = async ({ data, width, height }: Pixels, grain: object): Promise<Pixels> => {
    const result = await engine.process_frame(
      data,
      width,
      height,
      { grain } as unknown as renderer.QuickFixAdjustments,
      new renderer.ProcessOptions()
    )
    return { data: result.data, width: result.width, height: result.height }
  }
  beforeAll(async () => {
    renderer.initSync({ module: read('quickfix_renderer_bg.wasm') })
    engine = await renderer.QuickFixRenderer.init(undefined)
  })

  it('are the ones that the tool offers', () => {
    const listed = [
      ...read('grain.js', 'utf8').matchAll(
        /id: '([^']+)', group: '(\w+)', color: ([\d.]+), formats: (\w+)/g
      ),
    ].map(([, id, group, color, formats]) => ({
      id,
      group,
      color: Number(color),
      formats: formats === 'true',
    }))
    expect(
      GRAIN_FILMS.map(({ name: _name, note: _note, amount: _amount, ...film }) => film)
    ).toEqual(listed)
  })

  it('look the same in a sample as in the photo', async () => {
    const photo = gradient(600, 400)
    const grain = { amount: 0.8, size: 'medium', profile: 'neg-lowlight-800', seed: 9 }
    const whole = await render(photo, grain)
    const place = { width: 600, height: 400, x: 210, y: 130 }
    const sample = await render(cut(photo, 210, 130, 160, 120), { ...grain, photo: place })
    expect(sample.data).toEqual(cut(whole, 210, 130, 160, 120).data)
    expect(sample.data).not.toEqual(cut(photo, 210, 130, 160, 120).data)
  }, 60_000)
})

it('shows grain at an even place of middle brightness', () => {
  const [width, height] = [120, 80]
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // White on the left, stripes at the top right, and a quiet gray at the bottom right.
      const value = x < 60 ? 250 : y < 40 ? (x % 4 < 2 ? 0 : 230) : 105 + (x % 5) * 5
      data.set([value, value, value], 4 * (y * width + x))
    }
  const place = placeForGrain({ data, width, height } as ImageData, { width: 0.2, height: 0.2 })
  expect(place.x).toBeGreaterThan(0.55)
  expect(place.y).toBeGreaterThan(0.55)
})

it('prefers a bright sky to leaves, also if these are of middle brightness', () => {
  const [width, height] = [160, 80]
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const value = y < 24 ? 190 : 115 + 45 * Math.sin(x * 2.1) * Math.cos(y * 1.7)
      data.set([value, value, value], 4 * (y * width + x))
    }
  const part = { width: 0.1, height: 0.1 }
  expect(placeForGrain({ data, width, height } as ImageData, part).y).toBeLessThan(0.3)
  // What lies around the part that is seen has to fit into the photo, too.
  const photo = { data, width, height } as ImageData
  expect(placeForGrain(photo, part, { width: 0.4, height: 0.4 }).y).toBeGreaterThan(0.19)
  // A part as large as the photo has only one place.
  expect(placeForGrain({ data, width, height } as ImageData, { width: 1, height: 1 })).toEqual({
    x: 0.5,
    y: 0.5,
  })
})
