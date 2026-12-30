import type { ProjectEdits } from '../edits/projectEdits'
import type { Photo } from '../types'
import type { FilmKind } from './types'

/** One roll per visible list or selection and snapshot of the edits. */
export function filmRoll(photos: readonly Photo[], edits: Pick<ProjectEdits, 'filmKind'>) {
  let totals: Record<FilmKind, number> | undefined
  return {
    // Browsing with the tool closed needs no scan. With it open, switching
    // between different kinds of film can reuse the same three counts.
    count(kind: FilmKind) {
      if (!totals) {
        totals = { color: 0, bw: 0, slide: 0 }
        for (const { id } of photos) {
          const film = edits.filmKind(id)
          if (film) totals[film]++
        }
      }
      return totals[kind]
    },
    // The full set of targets is only needed when the user applies the edit.
    *others(kind: FilmKind, current: string) {
      for (const { id } of photos) {
        if (id !== current && edits.filmKind(id) === kind) yield id
      }
    },
  }
}
