import { expect, it } from 'vitest'
import { FILM_PROFILES, startFilm, type FilmProfile } from '../profiles'
import type { FilmKind } from '../types'

type Known = { first: Record<FilmKind, string>; profiles: FilmProfile[] }

// Not a normal import: the build of the image also checks the types of the tests, and has no
// folder `backend`.
const FILES = Object.values(
  import.meta.glob<Known>('../../../../../../backend/app/knowledge/film_profiles.json', {
    import: 'default',
    eager: true,
  })
)

it('gives the assistant the same films and print styles as the interface', () => {
  expect(FILES).toHaveLength(1)
  const [{ first, profiles }] = FILES
  expect(profiles).toEqual(FILM_PROFILES.map(({ stock: _stock, ...profile }) => profile))
  // The server knows a film by its id.
  expect(profiles.filter(({ id }) => id.startsWith('film-')).map(({ id }) => id)).toEqual(
    FILM_PROFILES.filter(({ stock }) => stock).map(({ id }) => id)
  )
  const none = [0, 0, 0] as [number, number, number]
  for (const kind of ['color', 'bw', 'slide'] as const) {
    const found = { kind, black: none, white: none, brightness: 0, temperature: 0, tint: 0 }
    expect(startFilm(found, null).profile).toBe(first[kind])
  }
})
