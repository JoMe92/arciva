import { withBase } from './base'
import { errorFrom } from './request'
import { send } from './send'
import { t } from '../i18n'

export type EditVersion = {
  id: string
  name: string
  /** Same format as the adjustments of a photo. Empty for no edits. */
  adjustments: Record<string, unknown>
}

async function request(
  projectId: string,
  photoId: string,
  path = '',
  init?: RequestInit
): Promise<Response> {
  const url = withBase(`/v1/projects/${projectId}/assets/${photoId}/versions${path}`)!
  const res = await send(url, { credentials: 'include', ...init })
  if (!res.ok) throw await errorFrom(res)
  return res
}

export const fetchVersions = async (projectId: string, photoId: string): Promise<EditVersion[]> =>
  (await request(projectId, photoId)).json()

/** Replaces the version of the same name, if there is one. */
export const saveVersion = async (
  projectId: string,
  photoId: string,
  version: Omit<EditVersion, 'id'>
): Promise<EditVersion> =>
  (
    await request(projectId, photoId, '', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(version),
    })
  ).json()

export async function deleteVersion(projectId: string, photoId: string, id: string): Promise<void> {
  await request(projectId, photoId, `/${id}`, { method: 'DELETE' })
}
