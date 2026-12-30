import { expect, test, vi } from 'vitest'
import { typeOf } from '../library/photos'
import {
  extensionOf,
  mediaTypeFromName,
  RAW,
  VIDEOS,
  isMediaFile,
  isPhotoFile,
  isRawFile,
  mediaLabel,
  photoFiles,
} from '../photoFiles'

test('knows the RAW files of all common cameras', () => {
  for (const name of ['a.CR3', 'a.nef', 'a.arw', 'a.PEF', 'a.srw', 'a.rwl', 'a.iiq']) {
    expect(isRawFile(name)).toBe(true)
    // Browsers have no type for them.
    expect(isPhotoFile(new File([], name))).toBe(true)
  }
  expect(isRawFile('a.jpg')).toBe(false)
  expect(isRawFile('raw')).toBe(false)
  expect(isPhotoFile(new File([], 'notes.txt', { type: 'text/plain' }))).toBe(false)
})

test('imports videos, but not what macOS puts next to files', () => {
  expect(isMediaFile(new File([], 'clip.MOV'))).toBe(true)
  expect(isMediaFile(new File([], '._clip.MOV'))).toBe(false)
  expect(isPhotoFile(new File([], 'clip.mov'))).toBe(false)
  expect(mediaLabel(['a.mp4'])).toBe('1 video')
  expect(mediaLabel(['a.jpg', 'b.cr3', 'c.mts'])).toBe('2 photos and 1 video')
})

test('classifies by the last extension even with dots in the name', () => {
  for (const suffix of RAW)
    expect(mediaTypeFromName('film.mov.' + suffix.toUpperCase())).toBe('RAW')
  for (const suffix of VIDEOS)
    expect(mediaTypeFromName('image.dng.' + suffix.toUpperCase())).toBe('VIDEO')
  for (const name of ['', 'raw', 'clip.MOV.', 'IMG.CR3.jpg', 'a.nef.xmp', 'album.heic']) {
    expect(mediaTypeFromName(name)).toBe('JPEG')
  }
  expect(extensionOf('photo.ÄÖÜ')).toBe('äöü')
  expect(extensionOf('folder.name/.NeF')).toBe('nef')
  expect(extensionOf('mov')).toBe('')
})

test('keeps file acceptance separate from the fallback picture type', () => {
  expect(isMediaFile(new File([], 'notes.txt'))).toBe(false)
  expect(isMediaFile(new File([], 'clip.mov.tmp'))).toBe(false)
  expect(isMediaFile(new File([], 'photo', { type: 'image/jpeg' }))).toBe(true)
  expect(isMediaFile(new File([], '._hidden.jpg', { type: 'image/jpeg' }))).toBe(false)
  for (const name of ['picture.HeIf', 'frame.CR2', 'picture.AVIF']) {
    const file = new File([], name)
    expect(isPhotoFile(file)).toBe(true)
    expect(isMediaFile(file)).toBe(true)
  }
})

test('keeps the video MIME type of a phone file even without a video extension', () => {
  expect(typeOf({ name: 'file.NEF', type: 'video/mp4' })).toBe('VIDEO')
  expect(typeOf({ name: 'file.Cr3', type: null })).toBe('RAW')
  expect(typeOf({ name: 'file.Mp4', type: null })).toBe('VIDEO')
  expect(typeOf({ name: null, type: null })).toBe('JPEG')
})

test('offers extra extensions on desktop and keeps the mobile gallery filter', () => {
  let touch = false
  vi.stubGlobal('matchMedia', () => ({ matches: touch }))
  try {
    expect(photoFiles().split(',')).toEqual([
      'image/*',
      'video/*',
      ...['heic', 'heif', 'hif', 'avif', ...RAW, ...VIDEOS].map((suffix) => '.' + suffix),
    ])
    touch = true
    expect(photoFiles()).toBe('image/*,video/*')
  } finally {
    vi.unstubAllGlobals()
  }
})
