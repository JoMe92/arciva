import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useLargeFiles } from '../hooks/useLargeFiles'
import { requireBase } from '../api/base'
import { openPhotoInGallery } from '../phone'
import { t } from '../i18n'

type VideoPlayerProps = {
  assetId: string
  name: string
  poster?: string | null
  /** No server has it, so the gallery of the phone plays it. */
  onPhone?: boolean
}

/** The app only gives a picture of a film of the phone. */
function PhoneFilm({ id, name, poster }: { id: string; name: string; poster?: string | null }) {
  const open = useMutation({ mutationFn: () => openPhotoInGallery(id) })
  return (
    <div className="relative h-full w-full">
      {poster ? <img src={poster} alt={name} className="h-full w-full object-contain" /> : null}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-16 text-center text-body">
        <button type="button" onClick={() => open.mutate()} className="btn btn--photo">
          {t('Play in the gallery')}
        </button>
        {open.error ? (
          <p role="alert" className="rounded-tile bg-(--photo-control) px-3 py-2">
            {open.error.message}
          </p>
        ) : null}
      </div>
    </div>
  )
}

/** Plays the original of a video, or offers it if the browser does not know its format. */
export default function VideoPlayer({
  assetId,
  name,
  poster,
  onPhone = false,
}: VideoPlayerProps) {
  const [failed, setFailed] = useState(false)
  const src = requireBase(`/v1/assets/${assetId}/video`)
  // The player loads by itself, so with mobile data it waits until somebody wants the film.
  const { held, asking, load, holdAgain } = useLargeFiles(onPhone ? [] : [src])
  return (
    <div className="absolute inset-0 bg-(--photo-backdrop) text-(--on-photo)">
      {onPhone ? (
        <PhoneFilm id={assetId} name={name} poster={poster} />
      ) : held ? (
        <div className="relative h-full w-full">
          {poster ? <img src={poster} alt={name} className="h-full w-full object-contain" /> : null}
          <div className="absolute inset-0 flex items-center justify-center">
            <button
              type="button"
              disabled={asking}
              onClick={() => void load()}
              className="btn btn--photo"
            >
              {t('Load the video')}
            </button>
          </div>
        </div>
      ) : failed ? (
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
          onError={() => holdAgain() || setFailed(true)}
          className="h-full w-full object-contain"
        />
      )}
    </div>
  )
}
