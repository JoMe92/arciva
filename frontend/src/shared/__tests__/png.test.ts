// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { decodePng, encodePng } from '../png'

describe('PNG files', () => {
  it('keep the colors of transparent pixels', async () => {
    const pixels = Uint8Array.from({ length: 5 * 3 * 4 }, (_, index) =>
      index % 4 === 3 ? 0 : (index * 37) % 256
    )
    const file = await encodePng(pixels, 5, 3)
    const image = await decodePng(await file.arrayBuffer())
    expect(image).toMatchObject({ width: 5, height: 3 })
    expect(Array.from(image.data)).toEqual(Array.from(pixels))
  })

  it('are gray for masks', async () => {
    const image = await decodePng(
      await (await encodePng(new Uint8Array([0, 128, 255, 9]), 2, 2)).arrayBuffer()
    )
    expect(Array.from(image.data.subarray(4, 8))).toEqual([128, 128, 128, 255])
    expect(image.data[12]).toBe(9)
  })

  it('reads all filters that the server uses', async () => {
    // The rows have the filters None, Sub, Up, Average and Paeth in turn.
    const file = Uint8Array.from(atob(FILTERED), (letter) => letter.charCodeAt(0))
    const image = await decodePng(file.buffer)
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const at = (y * 16 + x) * 4
        expect(Array.from(image.data.subarray(at, at + 3))).toEqual([
          (x * 16 + y * y) % 256,
          (x * y) % 256,
          (x * 7 + y * 13) % 256,
        ])
      }
    }
  })

  it('refuses other files', async () => {
    await expect(decodePng(new Uint8Array(40).buffer)).rejects.toThrow('no PNG')
  })
})

const FILTERED =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAB4UlEQVR42o3RQWgTQRTG8bf7dvftzu63mUDCUCtBaYUoFmwRVAxoQIJS1ApFsKVgJZcgiIqH5laLUCqiFbQiiCjag+JBsRc9WepBvWhFRA+ihSKICBZ6kV5MRkHBgxl+hwdzmPdniIg0yRpKN1F+J63uo47DtOE4dY/S1knacYMq92nvE+p/RYOf6Mh3qjkOQTvSOpcJ7IBdMIM9sA8OwAIOwRFYgWNwAgY4BWcaV7QqdlXMlmf5VmCJFVpRkycEcURcERbx/o/aqLze371N7d+TOXgoN1Rrq9YLRyc6Tl4t1u90jT7qGX++5fz70uUv5Ws/Krei3rtOJ+3TgbTOBQEO4KLZ5QE+EAAChEAEKCAGEjRPCjSii7Rd+6opsMQKrchSVmwlysv++gdXNIv2RPv2aREdio5+y0Z/ZqrS2Ck1cSY3ealw5Xbx+kzP9NPSvTeVh4t9j5cHZr3qs9yxl50jbzePfdh1brF/6qtTpws6lta5hmAcGBeGYTwYHyaAEZgQJoJRMDFMAgOYFKYRPUyDeVH50IosZcVWYsFKz+ZT5bX/E93+d7SymySiAZ1KAy3Q3FLmhVOYz3a9W1v62N37uTzw7UBteXhk5cS4e3oqujitb86YB3OF2dfr5hc2/gSAY2U9YlNRTAAAAABJRU5ErkJggg=='
