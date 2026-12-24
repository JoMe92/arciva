import { expect, test } from 'vitest'
import { isMediaFile, isPhotoFile, isRawFile, mediaLabel } from '../photoFiles'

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
