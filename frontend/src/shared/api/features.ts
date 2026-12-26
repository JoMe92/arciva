import { errorFrom } from './request'
import { read } from './early'

/** What a server can do that older ones cannot, see `backend/app/features.py`. */
export type ServerFeature = 'photo-source' | 'library-order' | (string & {})

/** The app can be newer than the server. One that does not know the question can do none of it. */
export async function fetchFeatures(): Promise<ServerFeature[]> {
  const res = await read('/v1/features')
  if (res.status === 404) return []
  if (!res.ok) throw await errorFrom(res)
  const { features } = (await res.json()) as { features?: ServerFeature[] }
  return features ?? []
}
