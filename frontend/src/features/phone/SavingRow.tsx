import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { formatBytes } from '../../shared/formatBytes'
import { count, t } from '../../shared/i18n'
import {
  changeMobileData,
  loadMissing,
  useMissing,
  useMobileData,
  USUAL_BYTES,
} from '../../shared/mobileData'
import { allowMobileData } from '../../shared/offline'
import { PHOTOS_HERE_KEY } from './usePhotosHere'
import { whyHeldBack } from './whyHeldBack'

/**
 * Above photos while pictures are held back: how many are missing, and what it costs to load
 * them. Without a connection, it only says what is missing. Shows nothing on Wi-Fi and in a
 * browser.
 */
export default function SavingRow({
  paths,
  onlyOnServer,
  project,
  onlyHere,
  onOnlyHere,
  className = '',
}: {
  /** The smallest pictures of the photos that are listed. */
  paths: readonly string[]
  /** How many photos of the whole list have none, if `paths` is only a part of it. */
  onlyOnServer?: number
  /** For the choice to load everything of it for now. */
  project?: string
  onlyHere: boolean
  onOnlyHere: (onlyHere: boolean) => void
  className?: string
}) {
  const data = useMobileData()
  const missing = useMissing(paths)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(0)
  const allowed = data?.allowed?.project
  // It counts for this project only, so it ends when somebody leaves it.
  useEffect(() => {
    if (!project || allowed !== project) return
    return () => void changeMobileData(allowMobileData({})).catch(console.error)
  }, [allowed, project])
  const queryClient = useQueryClient()
  const lacking = onlyOnServer ?? missing
  const connected = data?.state === 'saving'
  if (!data || data.state === 'full' || (!connected && !lacking && !onlyHere)) return null

  const load = async () => {
    setLoading(true)
    setFailed(0)
    try {
      setFailed(await loadMissing(paths))
    } catch (error) {
      console.error(error)
      setFailed(missing)
    }
    setLoading(false)
    void queryClient.invalidateQueries({ queryKey: PHOTOS_HERE_KEY })
  }
  const allow = (allowance: { minutes?: number; project?: string }) =>
    void changeMobileData(allowMobileData(allowance)).catch(console.error)
  return (
    <div
      role="group"
      aria-label={t('Pictures that are not on this phone')}
      className={`message flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}
    >
      <p role="status" className="min-w-0 flex-1 basis-64">
        {lacking
          ? `${count(
              lacking,
              '{n} photo here is only on the server.',
              '{n} photos here are only on the server.'
            )} `
          : ''}
        {connected ? whyHeldBack(data.reason) : ''}
        {failed
          ? ` ${count(failed, '{n} picture could not be loaded.', '{n} pictures could not be loaded.')}`
          : ''}
      </p>
      <div className="flex flex-wrap gap-1">
        {connected && missing ? (
          <button
            type="button"
            className="btn btn--secondary btn--compact"
            disabled={loading}
            onClick={() => void load()}
          >
            {loading
              ? t('Loading…')
              : t('Load these {n} · about {size}', {
                  n: missing,
                  size: formatBytes(missing * USUAL_BYTES[256]),
                })}
          </button>
        ) : null}
        {connected ? (
          <button
            type="button"
            className="btn btn--plain btn--compact"
            onClick={() => allow(project ? { project } : { minutes: 15 })}
          >
            {project ? t('Allow for this project') : t('Allow for 15 minutes')}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn--plain btn--compact"
          aria-pressed={onlyHere}
          onClick={() => onOnlyHere(!onlyHere)}
        >
          {onlyHere ? t('Show all photos') : t('Only on this phone')}
        </button>
      </div>
    </div>
  )
}
