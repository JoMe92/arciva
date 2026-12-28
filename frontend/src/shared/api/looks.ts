import { t } from '../i18n'
import { withBase } from './base'
import { errorFrom } from './request'
import { send } from './send'

export type Look = {
  id: string
  name: string
  /** The group it is shown in, or an empty text. */
  category: string
  /** Same format as the adjustments of a photo, without crop, geometry and another look. */
  adjustments: Record<string, unknown>
  /** What of it was in the sliders of its photo, if that had a look as well. */
  own?: Record<string, unknown> | null
}

export type NewLook = Pick<Look, 'name' | 'adjustments'> & {
  /** Without it, a look that is replaced keeps its own. */
  category?: string
  /** The look that the photo has over these adjustments. The server makes a single one of both. */
  over?: { id: string; name: string; strength: number; adjustments: Record<string, unknown> }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const res = await send(withBase(`/v1/looks${path}`)!, { credentials: 'include', ...init })
  if (!res.ok) throw await errorFrom(res)
  return res
}

const withJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

type LookOfServer = Omit<Look, 'category'> & { category?: string | null }

/** The interface of the app can be newer than the server, which then has no categories. */
const known = (look: LookOfServer): Look => ({ ...look, category: look.category ?? '' })

export const fetchLooks = async (): Promise<Look[]> =>
  ((await (await request('')).json()) as LookOfServer[]).map(known)

/** Replaces the look of the same name, if there is one. */
export const saveLook = async (look: NewLook): Promise<Look> =>
  known(await (await request('', withJson('PUT', look))).json())

/** Renames a look, moves it to another group or gives it other values. */
export async function updateLook(id: string, changes: Partial<NewLook>): Promise<Look> {
  try {
    return known(await (await request(`/${id}`, withJson('PATCH', changes))).json())
  } catch (error) {
    if ((error as { status?: number }).status === 405)
      throw new Error(t('Update Arciva on the server to change saved looks.'))
    throw error
  }
}

export async function deleteLook(id: string): Promise<void> {
  await request(`/${id}`, { method: 'DELETE' })
}
