import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { exportOnDevice } from '../deviceExport'
import type { Photo } from '../types'

vi.mock('../worker/client', () => ({ renderPhoto: vi.fn() }))

const drawImage = vi.fn()
const photos = ['hill.jpg', 'hill.RAF', 'lake.jpg'].map(
  (name, index) => ({ id: `p${index}`, name, previewSrc: `/p${index}` }) as Photo
)
let missing: string

beforeEach(() => {
  missing = '/p2'
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: url !== missing,
      status: 503,
      blob: async () => new Blob(),
    }))
  )
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 2048, height: 1024, close: vi.fn() }))
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as null)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
    done(new Blob(['x'], { type: 'image/jpeg' }))
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const run = (sizeMode: 'original' | 'resize') => {
  const onSkipped = vi.fn()
  const files = exportOnDevice(
    photos,
    {},
    { sizeMode, longEdge: 1000, jpegQuality: 90 },
    { signal: new AbortController().signal, onProgress: vi.fn(), onSkipped }
  )
  return { files, onSkipped }
}

it('exports what is on the device, and names the rest', async () => {
  const { files, onSkipped } = run('resize')
  expect((await files).map(({ name }) => name)).toEqual(['hill.jpg', 'hill-2.jpg'])
  expect(onSkipped).toHaveBeenCalledWith(['lake.jpg'])
  expect(drawImage.mock.lastCall!.slice(1)).toEqual([0, 0, 1000, 500])
})

it('does not enlarge the previews', async () => {
  await run('original').files
  expect(drawImage.mock.lastCall!.slice(1)).toEqual([0, 0, 2048, 1024])
})

it('says that nothing is there', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false, status: 503 }))
  )
  await expect(run('original').files).rejects.toThrow('These photos are not on this phone.')
})
