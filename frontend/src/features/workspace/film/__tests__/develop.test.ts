import { developFilm } from '../develop'
import type { FilmState } from '../types'

type Example = { name: string; film: FilmState; scan: number[][]; photo: number[][] }

declare const process: {
  cwd: () => string
  getBuiltinModule: (name: string) => {
    readFileSync: (path: string, encoding: string) => string
  }
}
const examples: Example[] = JSON.parse(
  process
    .getBuiltinModule('node:fs')
    .readFileSync(`${process.cwd()}/../native/tests/film.json`, 'utf-8')
)

it.each(examples.map((example) => [example.name, example] as const))(
  'develops like the server: %s',
  (_, { film, scan, photo }) => {
    const pixels = Uint8Array.from(scan.flatMap((pixel) => [...pixel, 77]))
    const developed = developFilm(pixels, film)
    photo.forEach((expected, at) => {
      const pixel = [...developed.slice(at * 4, at * 4 + 4)]
      expected.forEach((value, channel) =>
        expect(Math.abs(pixel[channel] - value)).toBeLessThanOrEqual(1)
      )
      expect(pixel[3]).toBe(77)
    })
  }
)
