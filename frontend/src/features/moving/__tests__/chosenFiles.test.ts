import { describe, expect, it } from 'vitest'
import { albumOf, planMove, sidecarFinder, sortFiles } from '../chosenFiles'

function file(path: string, content = 'x') {
  const made = new File([content], path.split('/').pop()!, {
    type: /\.jpg$/i.test(path) ? 'image/jpeg' : '',
  })
  Object.defineProperty(made, 'webkitRelativePath', { value: path })
  // jsdom has no File.text().
  made.text = async () => content
  return made
}

const names = (files: File[]) => files.map(({ name }) => name)

describe('files of another app', () => {
  it('are told apart', () => {
    const chosen = sortFiles(
      ['a/b.CR3', 'a/b.xmp', 'a/._b.jpg', 'a/Photos.lrcat', 'a/notes.txt', 'a/c.jpg.json'].map(
        (path) => file(path)
      )
    )
    expect(names(chosen.photos)).toEqual(['b.CR3'])
    expect(names(chosen.catalogs)).toEqual(['Photos.lrcat'])
    expect(names(chosen.sidecars.get('a')!)).toEqual(['b.xmp', 'c.jpg.json'])
  })

  it.each([
    ['a/b.CR3', 'a/b.xmp', true],
    ['a/b.CR3', 'a/b.CR3.xmp', true],
    ['a/b.CR3', 'c/b.xmp', false],
    ['a/b.jpg', 'a/B.XMP', true],
    ['a/b.jpg', 'a/b.jpg.json', true],
    ['a/b.jpg', 'a/b.jpg.supplemental-metadata.json', true],
    ['a/b.jpg', 'a/b.jpg.supplemental-me.json', true],
    ['a/b(1).jpg', 'a/b.jpg.supplemental-metadata(1).json', true],
    ['a/b(1).jpg', 'a/b.jpg(1).json', true],
    ['a/b.jpg', 'a/b.jpg.supplemental-metadata(1).json', false],
    ['a/b-edited.jpg', 'a/b.jpg.json', true],
    ['a/b.jpg', 'a/bc.jpg.json', false],
    [`a/${'n'.repeat(50)}.jpg`, `a/${'n'.repeat(46)}.json`, true],
  ])('%s belongs to %s: %s', (photo, sidecar, belongs) => {
    const chosen = sortFiles([file(photo), file(sidecar)])
    expect(sidecarFinder(chosen)(chosen.photos[0])).toHaveLength(belongs ? 1 : 0)
  })

  it('gives the XMP file of a RAW and JPEG pair to the RAW file', () => {
    const chosen = sortFiles([file('a/b.CR3'), file('a/b.JPG'), file('a/b.xmp')])
    const find = sidecarFinder(chosen)
    expect(chosen.photos.map((photo) => find(photo).length)).toEqual([1, 0])
  })

  it('makes projects of folders, but not of the years of Google', () => {
    expect(albumOf(file('Photos/2023/Norway/a.jpg'), 'lightroom')).toBe('Photos/2023/Norway')
    expect(albumOf(file('a.jpg'), 'lightroom')).toBeUndefined()
    const google = (folder: string) =>
      albumOf(file(`Takeout/Google Photos/${folder}/a.jpg`), 'google-photos')
    expect(google('Norway 2023')).toBe('Norway 2023')
    expect(google('Photos from 2023')).toBeUndefined()
    expect(google('Fotos von 2023')).toBeUndefined()
  })
})

describe('plan', () => {
  const chosen = sortFiles(['a/1.jpg', 'a/2.jpg', 'a/3.jpg', 'a/4.jpg'].map((path) => file(path)))
  const matches = [
    { photo_id: 'p1', unclear: false, arrived: false },
    { photo_id: 'p2', unclear: false, arrived: true },
    { photo_id: null, unclear: true, arrived: false },
    { photo_id: null, unclear: false, arrived: false },
  ]

  it('leaves out what has arrived, and what the catalog lacks on request', async () => {
    const all = planMove(chosen, 'lightroom', { matches, folders: true, others: true })
    expect(all).toMatchObject({ known: 2, arrived: 1, unclear: 1, unknown: 1 })
    expect(names(all.photos.map((photo) => photo.file))).toEqual(['1.jpg', '3.jpg', '4.jpg'])
    expect(await all.photos[0].about()).toEqual({ app: 'lightroom', photo_id: 'p1' })
    // Next to the albums of the catalog, folders are no projects.
    expect((await all.photos[1].about()).folder).toBeUndefined()
    const known = planMove(chosen, 'lightroom', { matches, folders: true, others: false })
    expect(known.photos).toHaveLength(1)
  })

  it('sends the files next to a photo along', async () => {
    const files = sortFiles([file('a/1.jpg'), file('a/1.xmp', '<x/>')])
    const { photos } = planMove(files, 'dxo', { folders: true, others: true })
    expect(await photos[0].about()).toEqual({
      app: 'dxo',
      folder: 'a',
      sidecars: [{ name: '1.xmp', text: '<x/>' }],
    })
  })
})
