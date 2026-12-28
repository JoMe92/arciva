import type { QueryClient } from '@tanstack/react-query'
import type { PhotoOrder } from '../../shared/api/assets'
import type { Photo } from './types'
import type { QuickFixState } from './quickFixState'

interface LeftProject {
  photos: { readonly current: Photo[] }
  edits: { readonly current: Record<string, QuickFixState> }
  order: { readonly current: PhotoOrder }
}

const KEY = ['left-projects']
const MOST = 5

/**
 * Remembers the list of an open project, for the way back without a connection.
 *
 * It takes the refs and not their content, so that nothing is written when the project is left: a
 * logout empties the query client first, and closes the project only then.
 */
export function keepProjectList(client: QueryClient, id: string, project: LeftProject) {
  const others = [...(client.getQueryData<Map<string, LeftProject>>(KEY) ?? [])].filter(
    ([other]) => other !== id
  )
  client.setQueryDefaults(KEY, { gcTime: Infinity })
  client.setQueryData(KEY, new Map([...others.slice(1 - MOST), [id, project]]))
}

/** The photos of a project as it was left, or nothing if it was not open before. */
export function leftProjectList(client: QueryClient, id: string) {
  const left = client.getQueryData<Map<string, LeftProject>>(KEY)?.get(id)
  return left?.photos.current.length
    ? { photos: left.photos.current, edits: left.edits.current, order: left.order.current }
    : null
}
