import { useState } from 'react'
import { requireBase } from '../api/base'
import { ChevronLeftIcon, ChevronRightIcon } from '../../features/workspace/components/icons'
import { t } from '../i18n'

type VideoPlayerProps = {
  assetId: string
  name: string
  poster?: string | null
  /** On phones, where a swipe would move the position in the video. */
  onPrevious?: () => void
  onNext?: () => void
}

const step =
  'absolute top-1/2 flex h-control w-control -translate-y-1/2 items-center justify-center rounded-full bg-(--photo-control) text-(--on-photo)'

/** Plays the original of a video, or offers it if the browser does not know its format. */
export default function VideoPlayer({
  assetId,
  name,
  poster,
  onPrevious,
  onNext,
}: VideoPlayerProps) {
  const [failed, setFailed] = useState(false)
  const src = requireBase(`/v1/assets/${assetId}/video`)
  return (
    <div className="absolute inset-0 bg-(--photo-backdrop) text-(--on-photo)">
      {failed ? (
        <div
          role="alert"
          className="flex h-full flex-col items-center justify-center gap-2 px-16 text-center text-body"
        >
          <p>{t('This browser cannot play the format of this video.')}</p>
          <a href={src} download={name} className="btn btn--photo">
            {t('Download the video')}
          </a>
        </div>
      ) : (
        <video
          src={src}
          poster={poster ?? undefined}
          aria-label={name}
          controls
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain"
        />
      )}
      {onPrevious ? (
        <button
          type="button"
          aria-label={t('Previous photo')}
          title={t('Previous photo')}
          onClick={onPrevious}
          className={`${step} left-2`}
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
      {onNext ? (
        <button
          type="button"
          aria-label={t('Next photo')}
          title={t('Next photo')}
          onClick={onNext}
          className={`${step} right-2`}
        >
          <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}
