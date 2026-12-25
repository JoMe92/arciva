import { describe, expect, it } from 'vitest'
import type { Texts } from '../../shared/i18n'
import { SOURCES, forgottenIn, textsOf } from './sources'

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
/** Areas that are not translated yet. */
const LATER = [
  'pages/',
  'features/hub/',
  'features/projects/',
  'features/workspace/',
  'features/devices/',
  'features/creations/',
  'features/color/',
  'features/ai/',
  'features/agent/',
  'features/things/',
  'features/moving/',
  'features/galleries/',
]
const paths = Object.keys(SOURCES).filter(
  (path) => !LATER.some((folder) => path.startsWith(folder))
)
const used = new Set(paths.flatMap(textsOf))

/** What a sentence is filled with, and the elements in it. */
const holes = (text: string) =>
  [...text.matchAll(/\{\w+\}|<\/?\d+\/?>/g)].map(([hole]) => hole).sort()

describe.each(languages)('texts in %s', (language) => {
  const areas = Object.entries(FILES).filter(
    ([path]) => path.startsWith(`../${language}/`) && !path.endsWith('/index.ts')
  )
  const texts = Object.assign({}, ...areas.map(([, area]) => area.default)) as Texts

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
  const forgotten = paths.flatMap((path) =>
    forgottenIn(path)
      .filter((text) => !NAMES.has(text))
      .map((text) => `${path}: ${text}`)
  )
  expect(forgotten).toEqual([])
})
