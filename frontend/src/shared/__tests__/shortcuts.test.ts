import { expect, it } from 'vitest'
import guide from '../../../../docs/user-guide/shortcuts.md?raw'
import { shortcutsOf } from '../shortcuts'

const keysOf = (path: string, film = false) =>
  shortcutsOf(path, { filmOffered: film }).flatMap(({ keys }) => keys.map(([key]) => key))

it('offers N for a new project only on the start page and for film only when available', () => {
  expect(keysOf('/')).toContain('N')
  expect(keysOf('/archive')).toContain('/')
  expect(keysOf('/archive')).not.toContain('N')
  expect(keysOf('/projects/42')).not.toContain('N')
  expect(keysOf('/projects/42', true)).toContain('N')
  expect(keysOf('/library', true)).not.toContain('N')
})

it('only lists panel handles where the panels can be resized', () => {
  const sections = (compact: boolean, assistant: boolean) =>
    shortcutsOf('/projects/42', { compact, assistant }).map(({ title }) => title)
  expect(sections(false, true)).toEqual(
    expect.arrayContaining(['Side panels', 'Assistant divider'])
  )
  expect(sections(false, false)).not.toContain('Assistant')
  expect(sections(true, true)).toContain('Assistant')
  expect(sections(true, true)).not.toContain('Assistant divider')
  expect(sections(true, true)).not.toContain('Side panels')
})

it('lists the keys for the focused line end and mask handle in a project', () => {
  const project = shortcutsOf('/projects/42')
  const keysIn = (title: string) =>
    project.find((section) => section.title === title)?.keys.map(([key]) => key)
  expect(keysIn('Lines in Geometry')).toEqual([
    'Tab',
    'Arrow keys',
    'Shift + arrow keys',
    'Delete',
    'Esc',
  ])
  expect(keysIn('Mask and repair handles')).toEqual([
    'Enter / Space',
    'Tab',
    'Arrow keys',
    'Shift + arrow keys',
    'Esc',
  ])
})

it('lists both ways to discard a photo and how to leave sorting one by one', () => {
  expect(keysOf('/sort-out')).toEqual(expect.arrayContaining(['Down arrow', 'Delete', 'Esc']))
})

const paths = [
  '/',
  '/archive',
  '/library',
  '/trash',
  '/sort-out',
  '/similar',
  '/projects/42',
  '/creations/42',
]

it('matches the keys in each section of the user guide, in both directions', () => {
  const dialog = Object.fromEntries(
    paths.flatMap((path) =>
      shortcutsOf(path, { filmOffered: true, assistant: true }).map(({ title, keys }) => [
        title,
        keys.map(([key]) => key).sort(),
      ])
    )
  )
  const tables = guide.split(/^##+ /m).filter((part) => part.includes('| Key | Effect |'))
  const written = Object.fromEntries(
    tables.map((part) => {
      const [title, ...lines] = part.split('\n')
      const keys = lines
        .filter((line) => line.startsWith('| '))
        .slice(2)
        .map((row) => row.split('|')[1].replaceAll('`', '').trim())
      return [title, keys.sort()]
    })
  )
  expect(written).toEqual(dialog)
})
