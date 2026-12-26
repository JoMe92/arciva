import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { matchPath, useLocation } from 'react-router-dom'
import { PageNotice } from '../../../components/PageNotices'
import { useHomeWaiting } from '../../../shared/hooks/useHomeWaiting'
import { t } from '../../../shared/i18n'
import { LOCALE } from '../../../shared/language'
import { useDamagedPhotos } from '../damagedPhotos'
import { resumeImport, retryImport, useImport, type Halt } from '../importPhotos'
import { haltText, namesOf, showQueue } from '../importProgress'
import { countLabel } from '../utils'

/** Says when the memory card is not needed any more. */
function HomeNews({ done, onClose }: { done: number; onClose: () => void }) {
  const { ids, connected, there, updatedAt, refetch } = useHomeWaiting({ soon: true })
  // An answer from before the import knows nothing about its photos.
  const [since] = useState(Date.now)
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    let left = false
    void refetch({ cancelRefetch: true }).then(({ isSuccess, isRefetchError }) => {
      if (!left && isSuccess && !isRefetchError) setAsked(true)
    })
    return () => {
      left = true
    }
  }, [refetch])
  if (!connected || !(asked || updatedAt > since)) return null
  return (
    <PageNotice title={t('{value} imported', { value: countLabel(done) })} onClose={onClose}>
      {!ids.size
        ? t('All photos are at home. You can erase the card.')
        : there
          ? t('{value} on the way home. Keep the memory card until then.', {
              value: countLabel(ids.size),
            })
          : t(
              '{value} on the way home. Keep the memory card until then. The storage at home is not connected at the moment.',
              { value: countLabel(ids.size) }
            )}
    </PageNotice>
  )
}

const PAGES = ['/', '/library', '/projects/:id']

/**
 * What somebody has to know or do about an import, above the page. Closing it only closes the
 * news: the ring of `ImportStatus` in the header still has it.
 */
export default function ImportNotice() {
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const state = useImport()
  const { photos: damaged, waiting } = useDamagedPhotos()
  const { running = false, halt = null, failed = [], done = 0, total = 0, round = 0 } = state ?? {}

  /** What asks for the user. A halt without an answer of the server ends by itself. */
  const problem: Halt | 'failed' | null = running
    ? halt?.by === 'server'
      ? halt
      : null
    : failed.length
      ? 'failed'
      : null
  const [closed, setClosed] = useState<Halt | 'failed' | null>(null)
  // The next one is news again.
  if (closed && closed !== problem) setClosed(null)

  const [arrived, setArrived] = useState<{ round: number; done: number } | null>(null)
  const [seenRound, setSeenRound] = useState(0)
  if (running && arrived) setArrived(null)
  else if (state && !running && !failed.length && done && round !== seenRound) {
    setSeenRound(round)
    setArrived({ round, done })
  }

  if (!PAGES.some((page) => matchPath(page, pathname))) return null
  if (problem && problem !== closed)
    return (
      <PageNotice
        urgent
        title={
          problem === 'failed'
            ? t('{value} not imported', { value: countLabel(failed.length) })
            : t('Import paused, {left} left', {
                left: (total - done - failed.length).toLocaleString(LOCALE),
              })
        }
        onClose={() => setClosed(problem)}
        actions={
          <>
            <button
              type="button"
              onClick={problem === 'failed' ? () => retryImport(queryClient) : resumeImport}
              className="btn btn--secondary btn--compact"
            >
              {problem === 'failed' ? t('Try again') : t('Go on')}
            </button>
            <button
              type="button"
              onClick={() => showQueue(true)}
              className="btn btn--plain btn--compact"
            >
              {t('Show queue')}
            </button>
          </>
        }
      >
        <span className="break-words">
          {problem === 'failed' ? `${namesOf(failed)}. ${failed[0].reason}` : haltText(problem)}
        </span>
      </PageNotice>
    )
  // Damaged photos have a message of their own, which must not say the opposite.
  if (!arrived || problem || waiting || damaged.length) return null
  return <HomeNews key={arrived.round} done={arrived.done} onClose={() => setArrived(null)} />
}
