import type { QueryClient } from '@tanstack/react-query'
import { completeUpload, initDirectUpload, initUpload, putUpload } from '../../shared/api/uploads'
import { refreshWhenProcessed } from './importStatus'

const PARALLEL_UPLOADS = 3

/** Imports photos into the library, or also into a project. Resolves to the failed ones. */
export async function importPhotos(
  files: File[],
  queryClient: QueryClient,
  {
    projectId,
    onProgress,
  }: { projectId?: string; onProgress?: (done: number, failed: File[]) => void } = {}
): Promise<File[]> {
  const failed: File[] = []
  const waiting = [...files]
  let done = 0

  const uploadNext = async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      const info = {
        filename: file.name,
        sizeBytes: file.size,
        mimeType: file.type || 'application/octet-stream',
      }
      try {
        const init = await (projectId ? initUpload(projectId, info) : initDirectUpload(info))
        await putUpload(init.assetId, file, init.uploadToken)
        await completeUpload(init.assetId, init.uploadToken, {})
        refreshWhenProcessed(init.assetId, queryClient)
      } catch (error) {
        console.error(`Failed to upload ${file.name}:`, error)
        failed.push(file)
      }
      done += 1
      onProgress?.(done, [...failed])
    }
  }

  await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, uploadNext))
  return failed
}
