import { requireBase } from './base'
import type { ProjectApiResponse } from './projects'
import { errorFrom } from './request'
import { t } from '../i18n'
import { withPermission } from '../mobileData'

export const backupUrl = (projectId: string) => requireBase(`/v1/projects/${projectId}/backup.zip`)

/** Sends a backup and returns the project that was made of it. */
export function restoreBackup(
  file: File,
  { signal, onProgress }: { signal: AbortSignal; onProgress: (sent: number) => void }
): Promise<ProjectApiResponse> {
  const send = () =>
    new Promise<ProjectApiResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', requireBase('/v1/projects/backups'))
      xhr.withCredentials = true
      xhr.setRequestHeader('Content-Type', 'application/zip')
      xhr.upload.onprogress = (event) => onProgress(event.total ? event.loaded / event.total : 0)
      xhr.onerror = () => reject(new Error(t('The connection to the server broke.')))
      xhr.onabort = () => reject(new DOMException(t('Cancelled'), 'AbortError'))
      xhr.onload = async () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText))
        else reject(await errorFrom(new Response(xhr.responseText, { status: xhr.status })))
      }
      signal.addEventListener('abort', () => xhr.abort())
      xhr.send(file)
    })
  return withPermission(file.size, '/v1/projects/backups', send)
}
