import { request } from './request'

export type ProjectCreatePayload = {
  title: string
  client?: string
  note?: string
  tags?: string[]
}

export type ProjectApiResponse = {
  id: string
  title: string
  client: string | null
  note: string | null
  tags?: string[] | null
  archived?: boolean
  asset_count: number
  created_at: string
  updated_at: string
  preview_images: ProjectPreviewImageApi[]
  stack_pairs_enabled?: boolean
  /** Without a connection: only what the phone has of it itself, so `asset_count` is not all. */
  server_missing?: boolean
}

export type ProjectPreviewImageApi = {
  asset_id: string
  thumb_url: string | null
  medium_url?: string | null
  grid_url?: string | null
  order: number
  /** Only this phone has it, so it cannot be chosen as the cover. */
  on_phone?: boolean
  width: number | null
  height: number | null
}

export type ProjectUpdatePayload = {
  title?: string
  client?: string | null
  note?: string | null
  tags?: string[]
  archived?: boolean
  stack_pairs_enabled?: boolean
}

export function listProjects() {
  return request<ProjectApiResponse[]>('/v1/projects')
}

export function createProject(payload: ProjectCreatePayload) {
  return request<ProjectApiResponse>('/v1/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateProject(projectId: string, payload: ProjectUpdatePayload) {
  return request<ProjectApiResponse>(`/v1/projects/${projectId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteProject(
  projectId: string,
  payload: { confirmTitle: string; deleteAssets: boolean }
) {
  return request<void>(`/v1/projects/${projectId}`, {
    method: 'DELETE',
    body: JSON.stringify({
      confirm_title: payload.confirmTitle,
      delete_assets: payload.deleteAssets,
    }),
  })
}

export function getProject(projectId: string) {
  return request<ProjectApiResponse>(`/v1/projects/${projectId}`)
}
