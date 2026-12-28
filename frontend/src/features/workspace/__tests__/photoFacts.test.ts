import type { AssetDetail } from '../../../shared/api/assets'
import { buildMetadataRows, buildPhotoFacts, describeWarnings, typeLabel } from '../photoFacts'
import { formatDateTime } from '../../../shared/format'

const photo = { name: 'a.jpg', type: 'JPEG', importedAt: '2026-01-02T10:00:00Z' }
const facts = (metadata: Record<string, unknown> | null, taken_at?: string) =>
  Object.fromEntries(
    buildPhotoFacts(
      {
        metadata,
        taken_at,
        original_filename: 'a.jpg',
        size_bytes: 2048,
        width: 30,
        height: 20,
      } as unknown as AssetDetail,
      photo
    ).map((fact) => [fact.label, fact.value.replace(/\u00a0/g, ' ')])
  )

it('keeps the rows of what every photo has while the details are on their way', () => {
  const waiting = buildPhotoFacts(undefined, photo, true).filter(({ value }) => value === '…')
  expect(waiting.map(({ label }) => label)).toEqual([
    'Place',
    'Camera',
    'Lens',
    'Exposure',
    'Dimensions',
    'File size',
  ])
  expect(buildPhotoFacts(undefined, photo).some(({ value }) => value === '…')).toBe(false)
})

it('names the format of the file', () => {
  const type = (name: string, kind: string) =>
    buildPhotoFacts(undefined, { name, type: kind }).find((fact) => fact.label === 'File type')
      ?.value
  expect(type('a.jpg', 'JPEG')).toBe('JPEG')
  expect(type('IMG_1.HEIC', 'JPEG')).toBe('HEIC')
  expect(type('a.dng', 'RAW')).toBe('RAW')
  expect(type('scan', 'JPEG')).toBe('JPEG')
})

it('starts with the capture data', () => {
  const exif = {
    'EXIF:Model': 'X-T5',
    'EXIF:LensModel': 'XF 35mm',
    'EXIF:FNumber': 2.8,
    'EXIF:ExposureTime': 0.004,
    'EXIF:ISO': 160,
    'EXIF:FocalLength': 35,
    'EXIF:DateTimeOriginal': '2024:05:01 12:30:00',
    'MakerNotes:ISOSetting': 9,
  }
  const values = facts(exif, '2024-05-01T12:30:00Z')
  expect(values).toMatchObject({
    Camera: 'X-T5',
    Lens: 'XF 35mm',
    Exposure: 'f/2.8 · 1/250 s · ISO 160 · 35 mm',
    Dimensions: '30 × 20',
    'File size': '2 KB',
  })
  expect(values['Capture date']).toBe(formatDateTime('2024-05-01T12:30:00'))
  expect(Object.keys(values)[0]).toBe('Capture date')
  // A corrected date counts more than the one in the file.
  expect(facts(exif, '1998-07-12T10:00:00Z')['Capture date']).toBe(
    formatDateTime('1998-07-12T10:00:00')
  )
})

it('keeps the rows of the camera for files without its data, so that nothing jumps', () => {
  const values = facts({ 'File:ColorModel': 'x' })
  expect(values['Capture date']).toBe('Unknown')
  expect(values).toMatchObject({ Camera: 'Unknown', Lens: 'Unknown', Exposure: 'Unknown' })
  expect(values).not.toHaveProperty('Title')
})

it('reads long exposures and values of RAW files', () => {
  expect(facts({ exposure_time: '1/60' }).Exposure).toBe('1/60 s')
  expect(facts({ 'EXIF:ExposureTime': 2.5 }).Exposure).toBe('2.5 s')
})

it('hides technical data and codes', () => {
  expect(
    buildMetadataRows({
      'File:FileSize': 3,
      'File:Comment': 'Hello',
      'ExifTool:ExifToolVersion': 13,
      'EXIF:WhiteBalance': 0,
      'EXIF:ThumbnailImage': '(Binary data 100 bytes)',
    })
  ).toEqual([
    { label: 'Comment', value: 'Hello' },
    { label: 'White Balance', value: '0' },
  ])
  expect(describeWarnings(['EXIF_UNAVAILABLE'])).toEqual([])
  expect(describeWarnings(['RAW_NO_THUMBNAIL', 'RAW_PREVIEW_ERROR:x'])).toHaveLength(1)
})

it('knows more about film than the scanner', () => {
  const film = {
    camera: 'Nikon FM2',
    stock: 'Tri-X',
    format: '35 mm',
    iso: 800,
    shutter: '1/125',
    roll: '7',
    frame: 0,
  }
  const detail = {
    metadata: { 'EXIF:Model': 'V600', 'EXIF:LensModel': 'Macro', 'EXIF:FNumber': 8 },
    film,
    size_bytes: 1,
  } as unknown as AssetDetail
  const values = Object.fromEntries(
    buildPhotoFacts(detail, photo).map(({ label, value }) => [label, value.replace(/\u00a0/g, ' ')])
  )
  expect(values).toMatchObject({
    Camera: 'Nikon FM2',
    Exposure: '1/125 s · ISO 800',
    Film: 'Tri-X · 35 mm',
    Roll: 'Roll 7 · Frame 0',
  })
  // Not the one of the scanner.
  expect(values.Lens).toBe('Unknown')
})

describe('typeLabel', () => {
  it('tells exports and videos from originals', () => {
    expect(typeLabel({ type: 'JPEG' })).toBe('JPEG')
    expect(typeLabel({ type: 'JPEG', name: 'a.JPG' })).toBe('JPEG')
    expect(typeLabel({ type: 'JPEG', name: 'a.png' })).toBe('PNG')
    expect(typeLabel({ type: 'JPEG', name: 'a.tif' })).toBe('TIFF')
    expect(typeLabel({ type: 'JPEG', name: 'a.webp' })).toBe('WebP')
    expect(typeLabel({ type: 'RAW', name: 'a.tif' })).toBe('RAW')
    expect(typeLabel({ type: 'JPEG', exported: true })).toBe('Export')
    expect(typeLabel({ type: 'VIDEO' })).toBe('Video')
    expect(typeLabel({ type: 'RAW', displayType: 'JPEG + RAW' })).toBe('JPEG + RAW')
  })
})
