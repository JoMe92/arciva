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
      ok: !url.endsWith(missing),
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

it('uses the originals of the phone for a large export', async () => {
  Object.assign(window, { Capacitor: { isNativePlatform: () => true, nativePromise: vi.fn() } })
  missing = '/_phone/original/p2?pixels=24000000'
  photos[1].type = 'RAW'
  try {
    await run('original').files
    const asked = () =>
      vi.mocked(fetch).mock.calls.map(([url]) => String(url).replace(/^http:..[^/]+/, ''))
    expect(asked()).toEqual(['/_phone/original/p0?pixels=24000000', '/p1', missing, '/p2'])
    vi.mocked(fetch).mockClear()
    await run('resize').files
    expect(asked()).toEqual(['/p0', '/p1', '/p2'])
    // The file on the phone is not turned.
    vi.mocked(fetch).mockClear()
    photos[0].turn = 1
    await run('original').files
    expect(asked()).toEqual(['/p0', '/p1', missing, '/p2'])
  } finally {
    delete (window as Window & { Capacitor?: unknown }).Capacitor
    delete (photos[1] as Partial<Photo>).type
    delete photos[0].turn
  }
})

it('takes the whole photo of the phone, and no poster of a video', async () => {
  const onSkipped = vi.fn()
  await exportOnDevice(
    [
      { id: 'here', name: 'beach.dng', type: 'RAW', onPhone: true } as Photo,
      { id: 'film', name: 'walk.mp4', type: 'VIDEO', onPhone: true } as Photo,
    ],
    {},
    { sizeMode: 'original', longEdge: 1000, jpegQuality: 90 },
    { signal: new AbortController().signal, onProgress: vi.fn(), onSkipped }
  )
  expect(String(vi.mocked(fetch).mock.calls[0][0])).toMatch(
    /\/_phone\/library\/here\?pixels=24000000$/
  )
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(onSkipped).toHaveBeenCalledWith(['walk.mp4'])
})
