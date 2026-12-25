import { withBase } from './base'
import { errorFrom } from './request'
import { send } from './send'

export type Look = {
  id: string
  name: string
  /** Same format as the adjustments of a photo, without crop and geometry. */
  adjustments: Record<string, unknown>
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const res = await send(withBase(`/v1/looks${path}`)!, { credentials: 'include', ...init })
  if (!res.ok) throw await errorFrom(res)
  return res
}

export const fetchLooks = async (): Promise<Look[]> => (await request('')).json()

/** Replaces the look of the same name, if there is one. */
export const saveLook = async (look: Omit<Look, 'id'>): Promise<Look> =>
  (
    await request('', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(look),
    })
  ).json()

export async function deleteLook(id: string): Promise<void> {
  await request(`/${id}`, { method: 'DELETE' })
}
