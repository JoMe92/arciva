import { useEffect, useState } from 'react'
import { formatBytes } from '../../shared/formatBytes'
import { count, t } from '../../shared/i18n'
import {
  changeMobileData,
  loadMissing,
  useMissing,
  useMobileData,
  USUAL_BYTES,
} from '../../shared/mobileData'
import { allowMobileData, type MobileDataStatus } from '../../shared/offline'

function why({ reason }: MobileDataStatus) {
  if (reason === 'month') return t('The mobile data of this month is used up.')
  if (reason === 'saver') return t('The Data Saver of Android is on.')
  return t('Pictures are not loaded with mobile data.')
}

/**
 * Above photos while pictures are held back: how many are missing, and what it costs to load
 * them. Shows nothing on Wi-Fi, in a browser and without a connection.
 */
export default function SavingRow({
  paths,
  project,
  onlyHere,
  onOnlyHere,
  className = '',
}: {
  /** The smallest pictures of the photos that are listed. */
  paths: readonly string[]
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
  if (data?.state !== 'saving') return null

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
        {missing
          ? `${count(
              missing,
              '{n} photo here is only on the server.',
              '{n} photos here are only on the server.'
            )} `
          : ''}
        {why(data)}
        {failed
          ? ` ${count(failed, '{n} picture could not be loaded.', '{n} pictures could not be loaded.')}`
          : ''}
      </p>
      <div className="flex flex-wrap gap-1">
        {missing ? (
          <button
            type="button"
            className="btn btn--secondary btn--compact"
            disabled={loading}
            onClick={() => void load()}
          >
            {loading
              ? t('Loading…')
              : t('Load {n} · about {size}', {
                  n: missing,
                  size: formatBytes(missing * USUAL_BYTES[256]),
                })}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn--plain btn--compact"
          onClick={() => allow(project ? { project } : { minutes: 15 })}
        >
          {project ? t('Allow for this project') : t('Allow for 15 minutes')}
        </button>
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
