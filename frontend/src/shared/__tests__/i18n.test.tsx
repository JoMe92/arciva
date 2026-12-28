import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import de from '../../locales/de'
import { count, fromServer, inSentence, rich, setTexts, t } from '../i18n'
import { languageOfDevice } from '../language'

afterEach(() => setTexts({}))

describe('t', () => {
  it('shows the English text without a translation', () => {
    expect(t('Search {place}', { place: 'Berlin' })).toBe('Search Berlin')
  })

  it('puts values into the translation, also in another order', () => {
    setTexts({ '{done} of {all}': 'Von {all} sind {done} da' })
    expect(t('{done} of {all}', { done: 2, all: 5 })).toBe('Von 5 sind 2 da')
  })

  it('does not look for names in what users wrote', () => {
    expect(t('{title} by {name}', { title: 'A {name}', name: 'B' })).toBe('A {name} by B')
  })

  it('leaves out what is not known, and keeps other braces', () => {
    expect(t('{first}{second} {third}', { first: 'a', second: null })).toBe('a {third}')
  })

  it('tells one word with two meanings apart', () => {
    setTexts({ Open: 'Öffnen', 'Open ¦ state': 'Offen' })
    expect([t('Open'), t('Open', undefined, 'state')]).toEqual(['Öffnen', 'Offen'])
  })
})

describe('count', () => {
  it('chooses between one and many, and writes the number', () => {
    const photos = (n: number) => count(n, '{n} photo', '{n} photos')
    expect([0, 1, 2, 1200].map(photos)).toEqual(['0 photos', '1 photo', '2 photos', '1,200 photos'])
  })
})

describe('rich', () => {
  it('lets a translation move an element', () => {
    setTexts({ 'Look under <0>Settings</0>.': '<0>Einstellungen</0> öffnen.' })
    const { container } = render(<p>{rich('Look under <0>Settings</0>.', [<strong />])}</p>)
    expect(container.innerHTML).toBe('<p><strong>Einstellungen</strong> öffnen.</p>')
  })

  it('takes a name with a tag in it as text', () => {
    const { container } = render(<p>{rich('In <0>{name}</0>', [<b />], { name: '<i>x</i>' })}</p>)
    expect(container.innerHTML).toBe('<p>In <b>&lt;i&gt;x&lt;/i&gt;</b></p>')
  })
})

describe('fromServer', () => {
  const server = {
    'Wrong email or password.': 'E-Mail oder Passwort ist falsch.',
    'You can have {max} albums (of {all}).': 'Es gibt {all}, möglich sind {max}.',
  }

  it('translates a sentence, also with a name or number in it', () => {
    setTexts({}, server)
    expect(fromServer('Wrong email or password.')).toBe('E-Mail oder Passwort ist falsch.')
    expect(fromServer('You can have 50 albums (of 7).')).toBe('Es gibt 7, möglich sind 50.')
  })

  it('also translates numbers of photos, quotes and values in a sentence', async () => {
    localStorage.setItem('arciva-language', 'de')
    vi.resetModules()
    const german = await import('../i18n')
    localStorage.removeItem('arciva-language')
    const { default: de } = await import('../../locales/de')
    german.setTexts(de.texts, de.fromServer)
    const said = {
      'Move 1 photo to the trash?': '1 Foto in den Papierkorb legen?',
      'Remove 1,200 photos from “60 photos”?': '1.200 Fotos aus „60 photos“ entfernen?',
      'You gave 4 stars or more to 1,213 of them yourself.':
        'Davon hast du 1.213 selbst mit mindestens 4 Sternen bewertet.',
      'Only my 1,213': 'Nur meine 1.213',
      'Adjusting 6,128 photos (1,600 of 6,128)': 'Bearbeitet 6.128 Fotos (1.600 von 6.128)',
      'Adjusted 60 photos: exposure +0.3, contrast -1, split toning':
        '60 Fotos bearbeitet: Belichtung +0,3, Kontrast -1, Teiltonung',
      'Prepared “Darken, Lighten” in 1 photo': '„Darken, Lighten“ in 1 Foto vorbereitet',
      'Developed 1 photo as “Ilford Delta 3200”': '1 Foto als „Ilford Delta 3200“ entwickelt',
      '3 photos do not look like scans of film.': '3 Fotos sehen nicht nach Scans von Film aus.',
      'Developed 24 photos: Lab print': '24 Fotos entwickelt: Laborabzug',
      'Marked 2 photos: 1 star, red label': '2 Fotos markiert: 1 Stern, Farbmarkierung Rot',
      'Searched for “sea (1 of 2)” in “Trip”: 3 photos, read 1 to 2':
        '„sea (1 of 2)“ in „Trip“ gesucht: 3 Fotos, gelesen 1 bis 2',
      'Sort 60 photos into 2 projects?': '60 Fotos auf 2 Projekte verteilen?',
      '“Sea, sun” (1,200),': '„Sea, sun“ (1.200),',
      'Looked up: white balance, light': 'Nachgelesen: Weißabgleich, Licht',
      Continue: 'Weiter',
    }
    expect(Object.keys(said).map(german.fromServer)).toEqual(Object.values(said))
  })

  it('writes large numbers as the language does', async () => {
    localStorage.setItem('arciva-language', 'de')
    vi.resetModules()
    const german = await import('../i18n')
    localStorage.removeItem('arciva-language')
    german.setTexts({}, { '{n} photos are left.': '{n} Fotos sind noch offen.' })
    expect(german.fromServer('6,128 photos are left.')).toBe('6.128 Fotos sind noch offen.')
    expect(german.fromServer('1,5 photos are left.')).toBe('1,5 Fotos sind noch offen.')
  })

  it('shows an unknown sentence as it is', () => {
    setTexts({}, server)
    expect(fromServer('Something new.')).toBe('Something new.')
    expect(fromServer('')).toBe('')
  })
})

it('takes the first language of the device that Arciva has', () => {
  expect(languageOfDevice(['fr-FR', 'de-AT', 'en-US'])).toBe('de')
  expect(languageOfDevice(['en-US', 'de-DE'])).toBe('en')
  expect(languageOfDevice(['fr-FR'])).toBe('en')
})

describe('inSentence', () => {
  it('writes a label in lower case, but not an abbreviation', () => {
    expect(['White balance', 'HSL', 'RAW noise'].map(inSentence)).toEqual([
      'white balance',
      'HSL',
      'RAW noise',
    ])
  })
})

describe('German', () => {
  // The interface wins, so another word for the same text of the server would never be seen.
  // If the two mean something else, the one of the interface needs a context.
  it('has one translation for what both the server and the interface say', () => {
    const texts: Record<string, string> = de.texts
    const differs = Object.entries(de.fromServer).filter(
      ([english, german]) => texts[english] && texts[english] !== german
    )
    expect(differs).toEqual([])
  })
})
