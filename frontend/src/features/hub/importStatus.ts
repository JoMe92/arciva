import type { QueryClient } from '@tanstack/react-query'
import { getAsset } from '../../shared/api/assets'

const FIRST_CHECK_MS = 1500
const SLOWEST_CHECK_MS = 15000
/** Status requests per check. The worker takes photos in this order. */
const CHECK_COUNT = 10
const UNFINISHED = new Set(['UPLOADING', 'QUEUED', 'PROCESSING'])

// Kept outside of the page, so that leaving the library does not end the checks.
let waiting: string[] = []
let running = false

/** The photo is ready, failed, or was merged with an existing one. */
async function isProcessed(assetId: string): Promise<boolean> {
  try {
    return !UNFINISHED.has((await getAsset(assetId)).status)
  } catch (error) {
    const { status } = error as { status?: number }
    // Signed out. The library is loaded again after the next sign-in.
    if (status === 401) waiting = []
    // Merged photos are gone. Any other failure says nothing about the photo.
    return status === 404
  }
}

async function checkUntilProcessed(queryClient: QueryClient) {
  let delay = FIRST_CHECK_MS
  while (waiting.length) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const ids = waiting.slice(0, CHECK_COUNT)
    const results = await Promise.all(ids.map(isProcessed))
    const finished = new Set(ids.filter((_, index) => results[index]))
    if (finished.size) {
      waiting = waiting.filter((id) => !finished.has(id))
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) => String(queryKey[0]).startsWith('imagehub-'),
      })
    }
    delay = finished.size ? FIRST_CHECK_MS : Math.min(SLOWEST_CHECK_MS, delay * 1.5)
  }
}

/** Refreshes the library once the server has processed an imported photo. */
export function refreshWhenProcessed(assetId: string, queryClient: QueryClient) {
  waiting.push(assetId)
  if (running) return
  running = true
  void checkUntilProcessed(queryClient).finally(() => {
    running = false
  })
}
