import { expect, test } from 'vitest'
import { isPhotoFile, isRawFile } from '../photoFiles'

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
