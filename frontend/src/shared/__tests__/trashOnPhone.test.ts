import { afterEach, expect, it, vi } from 'vitest'
import { callNative } from '../native'
import { trashOnPhone } from '../phone'

vi.mock('../native', async (original) => ({
  ...(await original<typeof import('../native')>()),
  callNative: vi.fn(),
}))
const native = vi.mocked(callNative)
afterEach(() => void native.mockReset())

const ids = Array.from({ length: 1100 }, (_, n) => `photo ${n}`)
const all = (_plugin: string, _method: string, options?: object) =>
  Promise.resolve({ photos: (options as { photos: string[] }).photos, kept: 0, cancelled: false })

it('asks Android about 500 at a time', async () => {
  native.mockImplementation(all as never)
  expect(await trashOnPhone(ids)).toEqual({ photos: ids, kept: 0, cancelled: false })
  expect(native).toHaveBeenCalledTimes(3)
})

it('names only those that went if the user then says no', async () => {
  native.mockImplementationOnce(all as never)
  native.mockResolvedValueOnce({ photos: [], kept: 0, cancelled: true })
  expect(await trashOnPhone(ids)).toEqual({
    photos: ids.slice(0, 500),
    kept: 0,
    cancelled: true,
  })
  expect(native).toHaveBeenCalledTimes(2)
})

it('also names them if the next question fails, and says how many stay', async () => {
  native.mockImplementationOnce(all as never)
  native.mockRejectedValueOnce(new Error('Broken'))
  expect(await trashOnPhone(ids)).toMatchObject({ photos: ids.slice(0, 500), kept: 600 })
  native.mockRejectedValueOnce(new Error('Broken'))
  await expect(trashOnPhone(ids)).rejects.toThrow('Broken')
})
