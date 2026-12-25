import { request } from './request'
import { t } from '../i18n'

/** Photos of a project that lie on each other. */
export type PhotoStack = {
  /** The one on top. */
  cover_id: string
  asset_ids: string[]
}

const send = (projectId: string, method: string, action: string, body: object) =>
  request<PhotoStack[]>(`/v1/projects/${projectId}/stacks${action}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

export const fetchStacks = (projectId: string) =>
  request<PhotoStack[]>(`/v1/projects/${projectId}/stacks`)

/** Also puts another photo of a stack on top. Returns all stacks of the project. */
export const makeStack = (projectId: string, stack: PhotoStack) => send(projectId, 'PUT', '', stack)

/** Dissolves the stacks that have any of the photos. Returns those that are left. */
export const dissolveStacks = (projectId: string, photoIds: string[]) =>
  send(projectId, 'POST', ':dissolve', { asset_ids: photoIds })
