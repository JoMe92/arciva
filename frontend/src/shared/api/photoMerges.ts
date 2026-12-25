import { requireBase } from './base'
import { errorFrom, request } from './request'
import { send } from './send'

/** Exposures of one scene, or parts of a panorama. */
export type MergeKind = 'hdr' | 'panorama'
/** How a panorama is laid out. Without one, the server chooses. */
export type PanoramaShape = 'flat' | 'cylinder' | 'sphere'

export type PhotoMerge = {
  kind: MergeKind
  asset_ids: string[]
  shape?: PanoramaShape
}

const post = (merge: object, signal?: AbortSignal): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(merge),
  signal,
})

/** A small picture of the result. Nothing is saved. */
export async function previewMerge(
  projectId: string,
  merge: PhotoMerge,
  signal?: AbortSignal
): Promise<Blob> {
  const res = await send(requireBase(`/v1/projects/${projectId}/merges:preview`), {
    credentials: 'include',
    ...post(merge, signal),
  })
  if (!res.ok) throw await errorFrom(res)
  return res.blob()
}

/** Adds the new photo to the project. Its file is made in the background. */
export const mergePhotos = (projectId: string, merge: PhotoMerge & { stack: boolean }) =>
  request<{ asset_id: string }>(`/v1/projects/${projectId}/merges`, post(merge))
