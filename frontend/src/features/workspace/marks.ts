import type { ColorTag, InteractionPatch, Photo } from './types'

/** Purple has no key: `0` takes the stars away, as in other programs. */
export const LABEL_KEYS: Record<string, ColorTag> = {
  '6': 'Red',
  '7': 'Yellow',
  '8': 'Green',
  '9': 'Blue',
}

/** Whether a mark is given, and not taken away. */
export const givesMark = ({ rating, tag, picked, rejected }: InteractionPatch) =>
  Boolean(rating || picked || rejected || (tag && tag !== 'None'))

/** What was done, for example "4 stars on DSC_1036.jpg". */
export function describeMarks(patch: InteractionPatch, photos: Pick<Photo, 'name'>[]): string {
  const which = photos.length === 1 ? photos[0].name || '1 photo' : `${photos.length} photos`
  if (patch.rating) return `${patch.rating} star${patch.rating === 1 ? '' : 's'} on ${which}`
  if (patch.rating === 0) return `stars removed from ${which}`
  if (patch.tag) {
    return patch.tag === 'None' ? `label removed from ${which}` : `${patch.tag} label on ${which}`
  }
  if (patch.picked) return `${which} picked`
  if (patch.rejected) return `${which} rejected`
  return `pick or reject removed from ${which}`
}

/** The marks that a change replaces, for each photo that it changes. */
export function marksBefore(
  photos: Photo[],
  ids: ReadonlySet<string>,
  patch: InteractionPatch
): Map<string, InteractionPatch> {
  const before = new Map<string, InteractionPatch>()
  for (const photo of photos) {
    if (!ids.has(photo.id)) continue
    const old: InteractionPatch = {}
    if (patch.rating !== undefined) old.rating = photo.rating
    if (patch.tag !== undefined) old.tag = photo.tag
    // A photo is either picked or rejected, so one can end the other.
    if (patch.picked !== undefined || patch.rejected !== undefined) {
      old.picked = photo.picked
      old.rejected = photo.rejected
    }
    const same = (Object.keys(patch) as (keyof InteractionPatch)[]).every(
      (key) => patch[key] === old[key]
    )
    if (!same) before.set(photo.id, old)
  }
  return before
}

/** Photos that get the same marks go to the server together. */
export function groupMarks(
  marks: ReadonlyMap<string, InteractionPatch>
): { ids: string[]; patch: InteractionPatch }[] {
  const groups = new Map<string, { ids: string[]; patch: InteractionPatch }>()
  for (const [id, patch] of marks) {
    const key = JSON.stringify(patch)
    const group = groups.get(key)
    if (group) group.ids.push(id)
    else groups.set(key, { ids: [id], patch })
  }
  return [...groups.values()]
}
