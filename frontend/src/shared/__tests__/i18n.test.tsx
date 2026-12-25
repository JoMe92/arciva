import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { count, fromServer, rich, setTexts, t } from '../i18n'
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
