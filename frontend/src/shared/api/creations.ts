import { requireBase, withBase } from './base'
import { followExport, type ExportedFile, type ExportPhotosOptions } from './exports'
import { request } from './request'

/** In the unit of the page. Parts of it can lie outside of the page. */
export type CreationPlace = { x: number; y: number; width: number; height: number }

export type CreationPhoto = CreationPlace & {
  type: 'photo'
  asset_id: string
  /** The place is filled and the photo cut off, instead of shown as a whole. */
  fill: boolean
  /** Which part is shown if the place is filled, from 0 (left, top) to 1. */
  focus_x: number
  focus_y: number
  zoom: number
  /** Only for a video in a film: the second it begins with, and how loud it is. */
  start?: number
  volume?: number
}

export type CreationText = CreationPlace & {
  type: 'text'
  /** Lines only break where the user breaks them. */
  text: string
  size: number
  color: string
  align: 'left' | 'center' | 'right'
}

export type CreationItem = CreationPhoto | CreationText
/** The last item is on top. */
export type CreationPage = {
  background: string
  items: CreationItem[]
  /** In a film. Without it, the page is shown as long as the others. */
  seconds?: number | null
}
/** How the pages follow each other in a film. */
export type CreationFilm = {
  seconds: number
  transition: 'none' | 'fade'
  /** The pages become slowly larger or smaller. */
  motion: boolean
  /** Is played again if the film is longer. */
  music?: CreationMusic | null
}
export type CreationMusic = { sound_id: string; start: number; volume: number }
export type CreationSize = { width: number; height: number; unit: 'mm' | 'px' }
export type CreationDocument = {
  version: 1
  size: CreationSize
  pages: CreationPage[]
  /** Set if the draft is a film. */
  film?: CreationFilm | null
}
export type CreationKind = 'collage' | 'post' | 'film' | 'book'
export type CreationFormat = 'JPEG' | 'PNG' | 'PDF' | 'MP4'

type CreationInfo = {
  id: string
  kind: CreationKind
  title: string
  project_id: string | null
  /** The name of that project, if it still exists. */
  project_title: string | null
  revision: number
  created_at: string
  updated_at: string
}

export type CreationSummary = CreationInfo & {
  size: CreationSize
  page_count: number
  photo_count: number
  first_page: CreationPage
  thumbs: Record<string, string | null>
}

/** A photo with the edits that it has in the draft. */
export type CreationAsset = {
  id: string
  name: string
  raw: boolean
  video?: boolean
  width: number | null
  height: number | null
  thumb_url: string | null
  medium_url: string | null
  grid_url: string | null
  preview_url: string | null
  edits: { quick_fix?: unknown } | null
}

export type Creation = CreationInfo & {
  document: CreationDocument
  photos: CreationAsset[]
  /** Photos that are in the trash or deleted. */
  missing: string[]
}

const PATH = '/v1/creations'

/** The font of the texts, the same as in the finished files. */
export const creationFontUrl = () => requireBase(`${PATH}/font.ttf`)

const withUrls = (creation: Creation): Creation => ({
  ...creation,
  // An older server does not name the project.
  project_title: creation.project_title ?? null,
  photos: creation.photos.map((photo) => ({
    ...photo,
    thumb_url: withBase(photo.thumb_url),
    medium_url: withBase(photo.medium_url),
    grid_url: withBase(photo.grid_url),
    preview_url: withBase(photo.preview_url),
  })),
})

/** All drafts, or those that were started in a project. */
export async function fetchCreations(projectId?: string): Promise<CreationSummary[]> {
  const creations = await request<CreationSummary[]>(
    projectId ? `${PATH}?project_id=${encodeURIComponent(projectId)}` : PATH
  )
  return creations.map((creation) => ({
    ...creation,
    // An older server does not name the project, and lists all drafts everywhere.
    project_title: creation.project_title ?? null,
    thumbs: Object.fromEntries(
      Object.entries(creation.thumbs).map(([id, url]) => [id, withBase(url)])
    ),
  }))
}

export const fetchCreation = async (id: string) =>
  withUrls(await request<Creation>(`${PATH}/${id}`))

export const createCreation = async (
  creation: Pick<Creation, 'kind' | 'title' | 'project_id' | 'document'>
) => withUrls(await request<Creation>(PATH, { method: 'POST', body: JSON.stringify(creation) }))

/** Fails with status 409 if another device changed the draft since `revision`. */
export const saveCreation = async (
  id: string,
  change: Pick<Creation, 'revision' | 'title' | 'document'>
) =>
  withUrls(
    await request<Creation>(`${PATH}/${id}`, { method: 'PUT', body: JSON.stringify(change) })
  )

export const trashCreation = (id: string) => request<void>(`${PATH}/${id}`, { method: 'DELETE' })

export const restoreCreation = (id: string) =>
  request<void>(`${PATH}/${id}/restore`, { method: 'POST' })

/** Makes the finished file. Several images come as an archive, unless `page` names one. */
export async function exportCreation(
  id: string,
  /** `bleed` is more paper on each side in millimetres, which the printer cuts off. */
  body: { format: CreationFormat; page?: number; bleed?: number },
  options: ExportPhotosOptions = {}
): Promise<ExportedFile> {
  const { job_id } = await request<{ job_id: string }>(`${PATH}/${id}/exports`, {
    method: 'POST',
    body: JSON.stringify(body),
    signal: options.signal,
  })
  return followExport(job_id, options)
}
