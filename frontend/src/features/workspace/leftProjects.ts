import type { QueryClient } from '@tanstack/react-query'
import { forgetServerPhotos, projectsWithChanges } from '../../shared/saving/outbox'
import type { PhotoOrder } from '../../shared/api/assets'
import type { Photo } from './types'
import type { ProjectEdits } from './edits/projectEdits'

interface LeftProject {
  photos: { readonly current: Photo[] }
  edits: { readonly current: ProjectEdits }
  order: { readonly current: PhotoOrder }
}

const KEY = ['left-projects']
const MOST = 5
// Keep the way back to the last project even when a single list exceeds this budget.
const MAX_FILES = 100_000

/** A list that stopped at the first page cannot be used to work offline. */
export function releasePartialList(client: QueryClient, id: string) {
  if (!client.getQueryData<Map<string, LeftProject>>(KEY)?.has(id)) forgetServerPhotos(id)
}

/**
 * Remembers the list of an open project, for the way back without a connection.
 *
 * It takes the refs and not their content, so that nothing is written when the project is left: a
 * logout empties the query client first, and closes the project only then.
 */
export function keepProjectList(client: QueryClient, id: string, project: LeftProject) {
  const kept = new Map(client.getQueryData<Map<string, LeftProject>>(KEY))
  kept.delete(id)
  const waiting = projectsWithChanges()
  const previous = [...kept.keys()].at(-1)
  kept.set(id, project)
  let files = 0
  for (const item of kept.values()) files += item.photos.current.length
  for (const [other, item] of kept) {
    if (kept.size <= MOST && files <= MAX_FILES) break
    // Keep an offline project editable while its changes are waiting or being sent.
    if (other === id || other === previous || waiting.has(other)) continue
    files -= item.photos.current.length
    kept.delete(other)
    forgetServerPhotos(other)
  }
  client.setQueryDefaults(KEY, { gcTime: Infinity })
  client.setQueryData(KEY, kept)
}

/** The photos of a project as it was left, or nothing if it was not open before. */
export function leftProjectList(client: QueryClient, id: string) {
  const left = client.getQueryData<Map<string, LeftProject>>(KEY)?.get(id)
  return left?.photos.current.length
    ? { photos: left.photos.current, edits: left.edits.current, order: left.order.current }
    : null
}
