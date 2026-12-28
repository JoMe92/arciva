import { contentOf } from '../windowFolder'
import { requireBase } from './base'
import { errorFrom, request } from './request'
import { t } from '../i18n'
import { withPermission } from '../mobileData'

export type CatalogSummary = {
  photos: number
  albums: number
  rated: number
  labelled: number
  flagged: number
  with_keywords: number
  edited: number
  copies: number
  folders: { path: string; photos: number }[]
  left: Record<string, number>
}

/** A catalog of another app on the server. */
export type Catalog = {
  id: string
  name: string
  app: string | null
  state: 'reading' | 'ready' | 'failed'
  problem: string | null
  summary: CatalogSummary | null
  arrived: number
  created_at: string
}

export type CatalogMatch = { photo_id: string | null; unclear: boolean; arrived: boolean }

/** What another app knows about a photo that is being uploaded. */
export type AboutPhoto = {
  app: string
  photo_id?: string
  folder?: string
  sidecars?: { name: string; text: string }[]
}

const PATHS_AT_ONCE = 1000

export const listCatalogs = () => request<Catalog[]>('/v1/moves')

export const getCatalog = (id: string) => request<Catalog>(`/v1/moves/${id}`)

/** Catalogs can have several GB, so the progress is reported, from 0 to 1. */
export async function sendCatalog(
  file: File,
  onProgress: (part: number) => void
): Promise<Catalog> {
  const content = await contentOf(file)
  const send = () =>
    new Promise<Catalog>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', requireBase(`/v1/moves/catalogs?name=${encodeURIComponent(file.name)}`))
      xhr.withCredentials = true
      xhr.setRequestHeader('Content-Type', 'application/octet-stream')
      xhr.upload.onprogress = ({ loaded }) => onProgress(file.size ? loaded / file.size : 1)
      xhr.onerror = () =>
        reject(new Error(t('The catalog could not be sent. Is the server reachable?')))
      xhr.onload = async () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText) as Catalog)
          return
        }
        reject(await errorFrom(new Response(xhr.responseText, { status: xhr.status })))
      }
      xhr.send(content)
    })
  return withPermission(file.size, '/v1/moves/catalogs', send)
}

/** For each path the photo in the catalog, if it has one. */
export async function matchPhotos(id: string, paths: string[]): Promise<CatalogMatch[]> {
  const matches: CatalogMatch[] = []
  for (let start = 0; start < paths.length; start += PATHS_AT_ONCE) {
    const part = await request<CatalogMatch[]>(`/v1/moves/${id}/match`, {
      method: 'POST',
      body: JSON.stringify({ paths: paths.slice(start, start + PATHS_AT_ONCE) }),
    })
    matches.push(...part)
  }
  return matches
}

export const describeUpload = (assetId: string, about: AboutPhoto) =>
  request<void>(`/v1/moves/uploads/${assetId}`, { method: 'PUT', body: JSON.stringify(about) })
