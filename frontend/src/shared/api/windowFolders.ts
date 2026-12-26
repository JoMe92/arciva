import { requireBase } from './base'
import { errorFrom, request } from './request'
import { send } from './send'

/** A folder of this computer that was chosen in the window of the desktop application. */
export type WindowFolder = { id: string; name: string }

export type FolderContent = {
  files: {
    name: string
    /** Null if it cannot be read. */
    size: number | null
    modified: number
  }[]
  folders: string[]
}

/** Opens the dialog of the system. Null if it was closed without a folder. */
export async function chooseFolderInWindow(key: string): Promise<WindowFolder | null> {
  const { id, name } = await request<{ id: string | null; name: string | null }>(
    '/v1/window-folders',
    { method: 'POST', headers: { 'X-Arciva-Window': key } }
  )
  return id ? { id, name: name ?? '' } : null
}

/** What is directly in it. The path begins below the chosen folder. */
export const folderContent = (folder: string, path: string, signal?: AbortSignal) =>
  request<FolderContent>('/v1/window-folders/content', {
    method: 'POST',
    body: JSON.stringify({ folder, path }),
    signal,
  })

export const checksumInFolder = async (folder: string, path: string) =>
  (
    await request<{ sha256: string }>('/v1/window-folders/checksum', {
      method: 'POST',
      body: JSON.stringify({ folder, path }),
    })
  ).sha256

export const urlInFolder = (folder: string, path: string) =>
  requireBase(`/v1/window-folders/download?${new URLSearchParams({ folder, path })}`)

export async function readInFolder(folder: string, path: string): Promise<Blob> {
  const res = await send(urlInFolder(folder, path), { credentials: 'include' })
  if (!res.ok) throw await errorFrom(res)
  return res.blob()
}
