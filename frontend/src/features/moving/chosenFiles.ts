import type { AboutPhoto, CatalogMatch } from '../../shared/api/moves'
import { pathOf } from '../../shared/droppedFiles'
import { extensionOf, isPhotoFile, isRawFile } from '../../shared/photoFiles'
import type { MovedPhoto } from '../hub/importPhotos'

const CATALOGS = ['lrcat', 'cocatalogdb']
/** The server refuses larger ones. No description of a photo needs that much. */
const MAX_SIDECAR = 4_000_000
/** Google cuts off longer names. */
const GOOGLE_NAME = 45
const GOOGLE_YEARS =
  /^(photos from|fotos von|fotos aus|photos de|fotos de|foto del|foto['’]s uit) \d{4}$/i

export type ChosenFiles = {
  catalogs: File[]
  photos: File[]
  /** Files with the metadata of a photo, by the folder they are in. */
  sidecars: Map<string, File[]>
}

export const nothingChosen = (): ChosenFiles => ({ catalogs: [], photos: [], sidecars: new Map() })

export const folderOf = (file: File) => pathOf(file).split('/').slice(0, -1).join('/')

/** Tells apart what a folder contains. */
export function sortFiles(files: File[]): ChosenFiles {
  const chosen = nothingChosen()
  for (const file of files) {
    // macOS puts such files next to others on disks that are not its own.
    if (file.name.startsWith('._')) continue
    const extension = extensionOf(file.name)
    if (CATALOGS.includes(extension)) chosen.catalogs.push(file)
    else if (extension === 'xmp' || extension === 'json') {
      const folder = folderOf(file)
      chosen.sidecars.set(folder, [...(chosen.sidecars.get(folder) ?? []), file])
    } else if (isPhotoFile(file)) chosen.photos.push(file)
  }
  return chosen
}

const withoutExtension = (name: string) => name.replace(/\.[^.]*$/, '')

/** `photo(1).jpg` belongs to `photo.jpg.supplemental-metadata(1).json`. */
function isOfGoogle(sidecar: string, photo: string): boolean {
  const number = /\(\d+\)(?=\.[^.]*$)/
  const count = (name: string) => number.exec(name)?.[0] ?? ''
  if (count(sidecar) !== count(photo)) return false
  const about = withoutExtension(sidecar.replace(number, ''))
  const name = photo.replace(number, '').replace(/-(edited|bearbeitet)(?=\.)/, '')
  if (about === name || about === withoutExtension(name)) return true
  return about.startsWith(`${name}.`) || (about.length >= GOOGLE_NAME && name.startsWith(about))
}

/** The same for all names that Google makes of one photo. */
const startOf = (name: string) => name.split(/[(.]|-(?:edited|bearbeitet)\b/)[0].slice(0, 20)

/** Finds the metadata of photos in the files next to them. */
export function sidecarFinder({ photos, sidecars }: ChosenFiles): (photo: File) => File[] {
  const raws = new Set(
    photos
      .filter(({ name }) => isRawFile(name))
      .map((file) => withoutExtension(pathOf(file)).toLowerCase())
  )
  const byName = new Map<string, File>()
  const google = new Map<string, File[]>()
  for (const [folder, files] of sidecars) {
    for (const file of files) {
      const name = file.name.toLowerCase()
      byName.set(`${folder}/${name}`, file)
      if (!name.endsWith('.json')) continue
      // Looking through a whole folder for each of its photos takes too long.
      const key = `${folder}/${startOf(name)}`
      google.set(key, [...(google.get(key) ?? []), file])
    }
  }
  return (photo) => {
    const folder = folderOf(photo)
    const name = photo.name.toLowerCase()
    const found = [byName.get(`${folder}/${name}.xmp`)]
    // Of a RAW and a JPEG file with the same name, the RAW file is meant.
    const ofRaw = raws.has(withoutExtension(pathOf(photo)).toLowerCase())
    if (isRawFile(name) || !ofRaw) found.push(byName.get(`${folder}/${withoutExtension(name)}.xmp`))
    found.push(
      (google.get(`${folder}/${startOf(name)}`) ?? []).find((file) =>
        isOfGoogle(file.name.toLowerCase(), name)
      )
    )
    return found.filter((file) => file !== undefined && file.size <= MAX_SIDECAR) as File[]
  }
}

/** The project for the photos of a folder, with the folders around it. */
export function albumOf(file: File, app: string): string | undefined {
  const folders = folderOf(file).split('/').filter(Boolean)
  const last = folders[folders.length - 1]
  if (app !== 'google-photos') return folders.join('/') || undefined
  return !last || GOOGLE_YEARS.test(last) || /^google (photos|fotos|foto)$/i.test(last)
    ? undefined
    : last
}

export type Plan = {
  photos: MovedPhoto[]
  /** Photos that the catalog describes. */
  known: number
  /** In the library since an earlier try. */
  arrived: number
  /** Several photos of the catalog have this name. */
  unclear: number
  /** The catalog does not have them. */
  unknown: number
}

/** What is sent, and what is said about each photo. */
export function planMove(
  chosen: ChosenFiles,
  app: string,
  {
    matches,
    folders,
    others,
  }: {
    /** From the catalog, in the order of the photos. */
    matches?: CatalogMatch[]
    /** Whether folders become projects. */
    folders: boolean
    /** Whether photos come along that the catalog does not have. */
    others: boolean
  }
): Plan {
  const plan: Plan = { photos: [], known: 0, arrived: 0, unclear: 0, unknown: 0 }
  const sidecarsOf = sidecarFinder(chosen)
  chosen.photos.forEach((file, index) => {
    const match = matches?.[index]
    if (match?.photo_id) {
      const photoId = match.photo_id
      plan.known += 1
      if (match.arrived) plan.arrived += 1
      else plan.photos.push({ file, about: async () => ({ app, photo_id: photoId }) })
      return
    }
    if (match) {
      plan[match.unclear ? 'unclear' : 'unknown'] += 1
      if (!others) return
    }
    plan.photos.push({
      file,
      about: async (): Promise<AboutPhoto> => ({
        app,
        // The catalog has albums, which its other photos are not in.
        folder: folders && !match ? albumOf(file, app)?.slice(-400) : undefined,
        sidecars: await Promise.all(
          sidecarsOf(file).map(async (sidecar) => ({
            name: sidecar.name,
            text: await sidecar.text(),
          }))
        ),
      }),
    })
  })
  return plan
}
