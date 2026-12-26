import { t } from './i18n'
/**
 * PNG files without a canvas, which would lose the colors of transparent pixels. Those are
 * needed at the soft edges of patches.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 }

async function through(data: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const piped = new Blob([data as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(piped as ReadableStream).arrayBuffer())
}

let crcTable: Uint32Array | null = null
function crc(data: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, index) => {
    let value = index
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    return value
  })
  let value = 0xffffffff
  const table = crcTable
  for (let at = 0; at < data.length; at++) value = table[(value ^ data[at]) & 255] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const result = new Uint8Array(12 + data.length)
  const view = new DataView(result.buffer)
  view.setUint32(0, data.length)
  result.set(new TextEncoder().encode(type), 4)
  result.set(data, 8)
  view.setUint32(8 + data.length, crc(result.subarray(4, 8 + data.length)))
  return result
}

/** The color profile of a JPEG, which may be split into several parts. */
export function profileOfJpeg(file: ArrayBuffer): Uint8Array | null {
  const bytes = new Uint8Array(file)
  const view = new DataView(file)
  const parts: Uint8Array[] = []
  for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff;) {
    const marker = bytes[at + 1]
    // The image begins.
    if (marker === 0xda) break
    const length = view.getUint16(at + 2)
    const segment = bytes.subarray(at + 4, at + 2 + length)
    if (marker === 0xe2 && String.fromCharCode(...segment.subarray(0, 12)) === 'ICC_PROFILE\0')
      parts[segment[12]] = segment.subarray(14)
    at += 2 + length
  }
  const found = parts.filter(Boolean)
  if (!found.length) return null
  const profile = new Uint8Array(found.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of found) {
    profile.set(part, at)
    at += part.length
  }
  return profile
}

/** `pixels` has one value (gray) or four values (RGBA) for each pixel. */
export async function encodePng(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  profile: Uint8Array | null = null
): Promise<Blob> {
  const channels = pixels.length / (width * height)
  if (channels !== 1 && channels !== 4) throw new Error(t('Unexpected number of pixels'))
  const stride = width * channels
  const rows = new Uint8Array((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1)
    // The difference to the pixel on the left takes less space.
    rows[row] = 1
    const from = y * stride
    for (let x = 0; x < channels; x++) rows[row + 1 + x] = pixels[from + x]
    for (let x = channels; x < stride; x++)
      rows[row + 1 + x] = pixels[from + x] - pixels[from + x - channels]
  }
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, channels === 1 ? 0 : 6, 0, 0, 0], 8)
  const packed = await through(rows, new CompressionStream('deflate'))
  const parts = [
    new Uint8Array(SIGNATURE),
    chunk('IHDR', header),
    ...(profile ? [chunk('iCCP', await packedProfile(profile))] : []),
    chunk('IDAT', packed),
    chunk('IEND', new Uint8Array()),
  ]
  return new Blob(parts as BlobPart[], { type: 'image/png' })
}

async function packedProfile(profile: Uint8Array): Promise<Uint8Array> {
  const packed = await through(profile, new CompressionStream('deflate'))
  const name = new TextEncoder().encode('photo')
  // Two zeros: the end of the name, and the only way of packing.
  const data = new Uint8Array(name.length + 2 + packed.length)
  data.set(name)
  data.set(packed, name.length + 2)
  return data
}

/** The one of the three neighbours that is closest to `left + up - corner`. */
function paeth(left: number, up: number, corner: number): number {
  const toLeft = Math.abs(up - corner)
  const toUp = Math.abs(left - corner)
  const toCorner = Math.abs(left + up - 2 * corner)
  return toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner
}

/** Turns differences to the pixels on the left and above, `before`, into the pixels. */
function unfilter(filter: number, line: Uint8Array, before: Uint8Array, channels: number) {
  if (filter === 1) {
    for (let x = channels; x < line.length; x++) line[x] += line[x - channels]
  } else if (filter === 2) {
    for (let x = 0; x < line.length; x++) line[x] += before[x]
  } else if (filter === 3) {
    for (let x = 0; x < channels; x++) line[x] += before[x] >> 1
    for (let x = channels; x < line.length; x++) line[x] += (line[x - channels] + before[x]) >> 1
  } else if (filter !== 0) {
    for (let x = 0; x < channels; x++) line[x] += before[x]
    for (let x = channels; x < line.length; x++)
      line[x] += paeth(line[x - channels], before[x], before[x - channels])
  }
}

export type Pixels = { data: Uint8Array; width: number; height: number }

/** RGBA pixels of a PNG with 8 bits per color, as the server stores them. */
export async function decodePng(file: ArrayBuffer): Promise<Pixels> {
  const bytes = new Uint8Array(file)
  const view = new DataView(file)
  if (SIGNATURE.some((byte, index) => bytes[index] !== byte)) throw new Error(t('This is no PNG'))
  let [width, height, channels] = [0, 0, 0]
  const packed: Uint8Array[] = []
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = view.getUint32(at)
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    const data = bytes.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') {
      width = view.getUint32(at + 8)
      height = view.getUint32(at + 12)
      channels = CHANNELS[data[9]] ?? 0
      if (data[8] !== 8 || !channels || data[12]) throw new Error(t('This kind of PNG is unknown'))
    } else if (type === 'IDAT') packed.push(data)
    at += 12 + length
  }
  const joined = new Uint8Array(await new Blob(packed as BlobPart[]).arrayBuffer())
  const rows = await through(joined, new DecompressionStream('deflate'))
  const stride = width * channels
  if (!width || rows.length < (stride + 1) * height) throw new Error(t('This PNG is damaged'))

  const lines = new Uint8Array(stride * height)
  let before = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const from = y * (stride + 1) + 1
    const line = lines.subarray(y * stride, (y + 1) * stride)
    line.set(rows.subarray(from, from + stride))
    unfilter(rows[from - 1], line, before, channels)
    before = line
  }
  if (channels === 4) return { data: lines, width, height }
  const data = new Uint8Array(width * height * 4)
  const gray = channels < 3
  for (let pixel = 0; pixel < width * height; pixel++) {
    const from = pixel * channels
    for (let color = 0; color < 3; color++)
      data[pixel * 4 + color] = lines[from + (gray ? 0 : color)]
    data[pixel * 4 + 3] = channels === 2 ? lines[from + 1] : 255
  }
  return { data, width, height }
}
