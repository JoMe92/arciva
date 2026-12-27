import { requireBase } from './base'
import { errorFrom, request } from './request'
import { send } from './send'
import { withPermission } from '../mobileData'

/** A table that gives each color another one, for the finished picture. */
export type LookupTable = {
  id: string
  name: string
  /** The name of its content, which edits refer to. */
  content: string
  /** Where it comes from: an imported file, edits, or the profile of a film. */
  source: 'file' | 'edits' | 'film'
  created_at: string
}

const PATH = '/v1/lookup-tables'

export const fetchLookupTables = () => request<LookupTable[]>(PATH)

export const importLookupTable = (file: Blob, name: string) =>
  withPermission(file.size, PATH, () =>
    request<LookupTable>(`${PATH}?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    })
  )

/** Makes a table of the tones and colors of edits. */
export const lookupTableOfEdits = (name: string, adjustments: Record<string, unknown>) =>
  request<LookupTable>(`${PATH}/of-edits`, {
    method: 'POST',
    body: JSON.stringify({ name, adjustments }),
  })

export const renameLookupTable = (id: string, name: string) =>
  request<LookupTable>(`${PATH}/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) })

export const deleteLookupTable = (id: string) =>
  request<void>(`${PATH}/${id}`, { method: 'DELETE' })

export const lookupTableFile = (id: string) => requireBase(`${PATH}/${id}/file`)

export const tableContentPath = (content: string) => `${PATH}/content/${content}`

/** The numbers of a table, as 32 bit floats with red changing fastest. */
export async function fetchTableContent(
  content: string,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const res = await send(requireBase(tableContentPath(content)), {
    credentials: 'include',
    signal,
  })
  if (!res.ok) throw await errorFrom(res)
  return res.arrayBuffer()
}
