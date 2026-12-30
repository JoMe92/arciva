import { requireBase } from './base'
import { errorFrom } from './request'
import { send } from './send'

/** Keeps an image that the edits of a photo refer to by the returned name. */
export async function storeEditImage(
  assetId: string,
  png: Blob,
  signal?: AbortSignal
): Promise<string> {
  const res = await send(requireBase(`/v1/assets/${assetId}/edit-images`), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'image/png' },
    body: png,
    signal,
  })
  if (!res.ok) throw await errorFrom(res)
  return ((await res.json()) as { name: string }).name
}

/** Its name stands for the content. */
export const editImagePath = (assetId: string, name: string) =>
  `/v1/assets/${assetId}/edit-images/${name}?v=${name}`

export async function fetchEditImage(
  assetId: string,
  name: string,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const url = requireBase(editImagePath(assetId, name))
  const res = await send(url, { credentials: 'include', signal })
  if (!res.ok) throw await errorFrom(res)
  return res.arrayBuffer()
}
