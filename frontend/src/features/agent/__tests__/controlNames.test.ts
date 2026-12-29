import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import german from '../../../locales/de'
import { fromServer, setTexts } from '../../../shared/i18n'
import { readTheGuide, withNames } from '../controlNames'
import { findControl } from '../Pointer'

beforeEach(() => setTexts(german.texts, german.fromServer))
afterEach(() => {
  setTexts({})
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

it('explains with the names that the controls have on a German page', () => {
  expect(withNames('Klick auf “New project”, dann auf „Library“ oder "Trash".')).toBe(
    'Klick auf “Neues Projekt”, dann auf „Mediathek“ oder "Papierkorb".'
  )
  expect(withNames('Dein Projekt “Rom 2024” liegt im Archiv.')).toBe(
    'Dein Projekt “Rom 2024” liegt im Archiv.'
  )
})

it('changes names only after the guide was read', () => {
  expect(readTheGuide([{ label: 'Looked at the guide: import' }])).toBe(true)
  // A layer that the user has to paint, with what to press for it.
  expect(readTheGuide([{ label: 'Prepared “Haut” in 1 photo' }])).toBe(true)
  expect(withNames('Öffne “Edit” und “Layers”, wähle “Haut”, “Mask” und “Brush”.')).toBe(
    'Öffne “Bearbeiten” und “Ebenen”, wähle “Haut”, “Maske” und “Pinsel”.'
  )
  expect(readTheGuide([{ label: 'Shows you: import' }])).toBe(true)
  expect(readTheGuide([{ label: 'Looked at your library' }])).toBe(false)
  expect(fromServer('Looked at the guide: import')).toBe('In der Anleitung nachgesehen')
})

it('finds what to press on a German page, also if it has another word there', () => {
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  document.body.innerHTML =
    '<button>Neues Projekt</button><button>Importieren</button><button>Filter (2)</button>'
  const [create, add, filters] = document.body.children
  expect(findControl(['New project'])).toBe(create)
  expect(findControl(['Import'])).toBe(add)
  expect(findControl(['Filters'])).toBe(filters)
})

it('finds a control whose name has a number in it', () => {
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  const names = [
    'Share gallery…',
    'Share gallery',
    'Share gallery of {n} photos…',
    'Share gallery of {n} photo…',
  ]
  for (const label of ['Galerie teilen', 'Galerie teilen…', 'Galerie mit 1.200 Fotos teilen…']) {
    document.body.innerHTML = `<button>${label}</button>`
    expect(findControl(names)).toBe(document.body.firstElementChild)
  }
  document.body.innerHTML = '<button>Galerie mit vielen Fotos teilen…</button>'
  expect(findControl(names)).toBeUndefined()
})
