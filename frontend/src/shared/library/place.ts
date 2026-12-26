import type { Library } from './library'
import { typeOf } from './photos'

/** The photo as the gallery of the phone knows it, see `openInGallery`. Null without a file. */
export async function galleryIdOf(lib: Library, id: string): Promise<string | null> {
  const row = await lib.one<{ mediaId: number; name: string | null; type: string | null }>(
    `SELECT places.mediaId, photos.name, photos.type FROM places
     JOIN photos ON photos.id = places.photo
     WHERE photos.scope = ? AND photos.id = ? AND photos.state = 'here'
     ORDER BY places.volume, places.mediaId LIMIT 1`,
    lib.scope,
    lib.idOf(id)
  )
  return row ? `${typeOf(row) === 'VIDEO' ? 'video' : 'image'}/${row.mediaId}` : null
}
