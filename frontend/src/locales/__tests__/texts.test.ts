// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { Texts } from '../../shared/i18n'
import { SOURCES, checkTexts } from './sources'

/** Names and examples, which are the same in every language. */
const NAMES = new Set([
  'Arciva',
  'ORGANIZE ONCE',
  'HSL',
  'ABCD-EFGH',
  'photos.example.com',
  'http://192.168.1.5:8000',
])

const FILES = import.meta.glob<{ default: Texts }>(['../*/*.ts', '!../__tests__/**'], {
  eager: true,
})
const languages = [...new Set(Object.keys(FILES).map((path) => path.split('/')[1]))]
const checked = Object.keys(SOURCES).map(checkTexts)
const used = new Set(checked.flatMap((file) => file.used))

/** What a sentence is filled with, and the elements in it. */
const holes = (text: string) =>
  [...text.matchAll(/\{\w+\}|<\/?\d+\/?>/g)].map(([hole]) => hole).sort()

describe.each(languages)('texts in %s', (language) => {
  const areas = Object.entries(FILES).filter(
    ([path]) => path.startsWith(`../${language}/`) && !path.endsWith('/index.ts')
  )
  const texts = Object.assign({}, ...areas.map(([, area]) => area.default)) as Texts

  it('keeps the short label as a separate word in the action name (KEY-10)', () => {
    for (const [label, action] of [
      ['Assistant', 'Set up the assistant'],
      ['New', 'New collage, book or film'],
      ['Auto', 'Auto corrections'],
    ]) {
      expect(texts[action].split(/[^\p{L}]+/u)).toContain(texts[label])
    }
  })

  it('are all there', () => {
    expect([...used].filter((text) => !(text in texts))).toEqual([])
  })

  it('are all in use', () => {
    // Those of the server are not in these sources.
    const own = areas.filter(([path]) => !path.endsWith('/server.ts'))
    const known = own.flatMap(([, area]) => Object.keys(area.default))
    expect(known.filter((text) => !used.has(text))).toEqual([])
    expect(known.filter((text, index) => known.indexOf(text) !== index)).toEqual([])
  })

  it('have the same values and elements', () => {
    const wrong = areas.flatMap(([path, area]) =>
      Object.entries(area.default).filter(([text, other]) => {
        const [asked, given] = [holes(text.split(' ¦ ')[0]), holes(other)]
        // Lists of ids in what the server says are for developers.
        if (path.endsWith('/server.ts')) return given.some((hole) => !asked.includes(hole))
        return asked.join() !== given.join()
      })
    )
    expect(wrong).toEqual([])
  })

  it('are not empty and have no spaces around', () => {
    expect(Object.entries(texts).filter(([, other]) => !other || other !== other.trim())).toEqual(
      []
    )
  })
})

it('no text is written without a way to translate it', () => {
  const forgotten = checked.flatMap(({ path, forgotten }) =>
    forgotten.filter((text) => !NAMES.has(text)).map((text) => `${path}: ${text}`)
  )
  expect(forgotten).toEqual([])
})
