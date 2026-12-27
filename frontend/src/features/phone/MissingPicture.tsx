import { useState } from 'react'
import { formatBytes } from '../../shared/format'
import { t } from '../../shared/i18n'
import {
  loadMissing,
  useHoldsBack,
  useMissing,
  useMobileData,
  USUAL_BYTES,
} from '../../shared/mobileData'
import { thumbHashSrc } from '../../shared/thumbHash'

type Sizes = {
  thumb?: string | null
  /** 1024 px, enough to look at. */
  grid?: string | null
  /** 2048 px, to judge and to edit. */
  preview?: string | null
  placeholder?: string | null
}

/** The largest picture of a photo that is on this phone, while others may not be loaded. */
export function useBestPicture({
  thumb,
  grid,
  preview,
  placeholder,
}: Sizes): string | null | undefined {
  const holdsBack = useHoldsBack()
  const lacksPreview = useMissing(preview ? [preview] : []) > 0
  const lacksGrid = useMissing(grid ? [grid] : []) > 0
  const lacksThumb = useMissing(thumb ? [thumb] : []) > 0
  if (!holdsBack || !lacksPreview) return preview
  if (grid && !lacksGrid) return grid
  return thumb && !lacksThumb ? thumb : (thumbHashSrc(placeholder) ?? thumb)
}

/** Offers to load the picture of an open photo that is not on this phone. */
export default function MissingPicture({
  thumb,
  grid,
  preview,
  className = '',
}: Sizes & { className?: string }) {
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [full, setFull] = useState(false)
  const lacksPreview = useMissing(preview ? [preview] : []) > 0
  const lacksGrid = useMissing(grid ? [grid] : []) > 0
  const connected = useMobileData()?.state !== 'none'
  if (!lacksPreview || !preview) return null

  const load = async (paths: string[]) => {
    setLoading(true)
    try {
      const answer = await loadMissing(paths)
      setFailed(answer.failed > 0)
      setFull(answer.full)
    } catch (error) {
      console.error(error)
      setFailed(true)
    }
    setLoading(false)
  }
  return (
    <div className={`message flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      <p role="status" className="min-w-0 flex-1 basis-56">
        {full
          ? t('This phone has too little space left to keep more pictures.')
          : failed
            ? t('The picture could not be loaded.')
            : lacksGrid && grid
              ? t('This photo is not on this phone.')
              : connected
                ? t('This is a smaller picture. To judge and edit the photo, load the large one.')
                : t('This is a smaller picture. The large one is not on this phone.')}
      </p>
      {connected && lacksGrid && grid ? (
        <button
          type="button"
          className="btn btn--secondary btn--compact"
          disabled={loading}
          onClick={() => void load([grid, ...(thumb ? [thumb] : [])])}
        >
          {t('Load this photo · about {size}', { size: formatBytes(USUAL_BYTES[1024]) })}
        </button>
      ) : null}
      {connected ? (
        <button
          type="button"
          className="btn btn--plain btn--compact"
          disabled={loading}
          onClick={() => void load([preview])}
        >
          {t('Large picture · about {size}', { size: formatBytes(USUAL_BYTES[2048]) })}
        </button>
      ) : null}
    </div>
  )
}
