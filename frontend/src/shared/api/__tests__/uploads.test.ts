import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { sendsInParts } from '../../native'
import { putUpload } from '../uploads'

vi.mock('../../native', () => ({ sendsInParts: vi.fn() }))

const MB = 1024 * 1024
let sent: { offset?: string; size: number; finish?: boolean }[]

beforeEach(() => {
  sent = []
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      upload = {}
      status = 200
      responseText = '{"ok": true}'
      offset?: string
      finish?: boolean
      onload = () => {}
      open() {}
      setRequestHeader(name: string, value: string) {
        if (name === 'Upload-Offset') this.offset = value
        if (name === 'Upload-Finish') this.finish = true
      }
      send(body: Blob) {
        sent.push({ offset: this.offset, size: body.size, finish: this.finish })
        this.onload()
      }
    }
  )
})
afterEach(() => vi.unstubAllGlobals())

const file = new File([new Uint8Array(20 * MB)], 'a.raw')

it('sends a file at once in a browser', async () => {
  await putUpload('1', file, 't')
  await putUpload('1', file, 't', undefined, 5 * MB)
  expect(sent).toEqual([
    { offset: undefined, size: 20 * MB },
    { offset: String(5 * MB), size: 15 * MB },
  ])
})

it('sends parts on an iPhone', async () => {
  vi.mocked(sendsInParts).mockReturnValue(true)
  const progress = vi.fn()
  await putUpload('1', file, 't', progress, 2 * MB)
  expect(sent).toEqual([
    { offset: String(2 * MB), size: 8 * MB },
    { offset: String(10 * MB), size: 8 * MB },
    { offset: String(18 * MB), size: 2 * MB },
  ])
  expect(progress.mock.calls).toEqual([[10 * MB], [18 * MB]])

  // The server may only begin when all of the file is there.
  sent = []
  await putUpload('1', file, 't', undefined, 10 * MB, true)
  expect(sent).toEqual([
    { offset: String(10 * MB), size: 8 * MB },
    { offset: String(18 * MB), size: 2 * MB, finish: true },
  ])
})
