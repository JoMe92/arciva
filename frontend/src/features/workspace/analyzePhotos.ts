import type { Notice } from '../../components/NoticeBar'
import { countPhotos } from '../../shared/countPhotos'
import type { HistoryItem } from '../../shared/hooks/useHistory'
import { t } from '../../shared/i18n'

export type EditNotice = Notice & { step?: HistoryItem<void>; retry?: () => void }

/** A missing result and a request that stopped partway through a selection both need a retry. */
export async function analyzePhotos<T>(
  ids: string[],
  {
    batchSize,
    request,
    progress,
    retry,
  }: {
    batchSize: number
    request: (batch: string[]) => Promise<Record<string, T>>
    progress: (done: number) => void
    retry: (missing: string[]) => void
  }
) {
  const found: Record<string, T> = {}
  let interrupted = false
  try {
    for (let start = 0; start < ids.length; start += batchSize) {
      progress(start)
      Object.assign(found, await request(ids.slice(start, start + batchSize)))
    }
  } catch (error) {
    console.error('Failed to analyse photos', error)
    interrupted = true
  }

  // A photo that needed no correction still has an analysis, even if it is empty.
  const missing = ids.filter((id) => !Object.hasOwn(found, id))
  if (!missing.length) return { found }
  const reason = interrupted
    ? t('Please check your connection and try again.')
    : t('The preview may not be ready yet.')
  const message =
    ids.length === 1
      ? t('The photo could not be analysed.')
      : t('{missed} could not be analysed.', { missed: countPhotos(missing.length) })
  return {
    found,
    failure: { message: `${message} ${reason}`, failed: true, retry: () => retry(missing) },
  }
}
