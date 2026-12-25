import { useEffect, useRef, useState } from 'react'
import {
  creationFontUrl,
  type CreationPage,
  type CreationPhoto,
  type CreationPlace,
  type CreationSize,
} from '../../shared/api/creations'
import { LINE_HEIGHT } from './document'
import { videoUrl } from './videoLength'
import { t } from '../../shared/i18n'

const FONT = 'Arciva page'
let fontAdded = false

/** The letters of the finished file, so that the page looks the same. */
function addFont() {
  if (fontAdded || typeof FontFace === 'undefined') return
  fontAdded = true
  const face = new FontFace(FONT, `url(${JSON.stringify(creationFontUrl())})`, { display: 'swap' })
  document.fonts.add(face)
  // Until it is there, and without it, another font takes its place.
  face.load().catch(() => {
    document.fonts.delete(face)
    fontAdded = false
  })
}

const percent = (value: number) => `${value * 100}%`

export const placeStyle = (place: CreationPlace, size: CreationSize) => ({
  left: percent(place.x / size.width),
  top: percent(place.y / size.height),
  width: percent(place.width / size.width),
  height: percent(place.height / size.height),
})

/** How large a photo is and where it begins, in parts of the place that it fills. */
export function filledPart(photo: CreationPhoto, ratio: number) {
  const wanted = photo.width / photo.height
  const width = Math.max(1, ratio / wanted) * photo.zoom
  const height = Math.max(1, wanted / ratio) * photo.zoom
  return { width, height, left: (1 - width) * photo.focus_x, top: (1 - height) * photo.focus_y }
}

const partStyle = (part: ReturnType<typeof filledPart> | null) =>
  part
    ? {
        width: percent(part.width),
        height: percent(part.height),
        left: percent(part.left),
        top: percent(part.top),
      }
    : undefined

const partClass = (photo: CreationPhoto, part: unknown) =>
  `absolute max-w-none ${
    part ? '' : `inset-0 h-full w-full ${photo.fill ? 'object-cover' : 'object-contain'}`
  }`

/** Plays from the chosen second on. After its end, the last picture stays. */
function VideoView({
  photo,
  playing,
  showing,
}: {
  photo: CreationPhoto
  playing: boolean
  showing?: number
}) {
  const [ratio, setRatio] = useState<number | null>(null)
  const ref = useRef<HTMLVideoElement>(null)
  const { start = 0, volume = 1 } = photo
  useEffect(() => {
    if (ref.current && showing !== undefined) ref.current.currentTime = start
  }, [showing, start])
  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.volume = volume
    if (!playing) return video.pause()
    // Some browsers only play without sound until the page was touched.
    video.play().catch((error: DOMException) => {
      if (error.name !== 'NotAllowedError') return
      video.muted = true
      video.play().catch(() => {})
    })
  }, [playing, volume])
  const part = photo.fill && ratio ? filledPart(photo, ratio) : null
  return (
    <video
      ref={ref}
      src={videoUrl(photo.asset_id)}
      playsInline
      muted={volume === 0}
      preload="auto"
      onLoadedMetadata={({ currentTarget: video }) => {
        if (start) video.currentTime = start
        if (video.videoWidth && video.videoHeight) setRatio(video.videoWidth / video.videoHeight)
      }}
      className={partClass(photo, part)}
      style={partStyle(part)}
    />
  )
}

function PhotoView({ photo, src }: { photo: CreationPhoto; src: string }) {
  const [ratio, setRatio] = useState<number | null>(null)
  const part = photo.fill && ratio ? filledPart(photo, ratio) : null
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
        if (naturalWidth && naturalHeight) setRatio(naturalWidth / naturalHeight)
      }}
      className={partClass(photo, part)}
      style={partStyle(part)}
    />
  )
}

/** A page as it is exported. It takes the width it gets. */
export default function PageView({
  size,
  page,
  pictures,
  missing = [],
  videos,
  playing = false,
  showing,
}: {
  size: CreationSize
  page: CreationPage
  /** The address of the picture of each photo. */
  pictures: Record<string, string | null | undefined>
  missing?: string[]
  /** Videos that are played. Without it, a picture stands for them. */
  videos?: ReadonlySet<string>
  playing?: boolean
  /** Videos begin again when it changes, but not while the page only disappears. */
  showing?: number
}) {
  useEffect(addFont, [])
  return (
    <div
      className="relative w-full overflow-hidden"
      style={{
        aspectRatio: `${size.width} / ${size.height}`,
        backgroundColor: page.background,
        containerType: 'inline-size',
      }}
    >
      {page.items.map((item, index) => {
        const style = placeStyle(item, size)
        if (item.type === 'text')
          return (
            <div
              key={index}
              className="absolute whitespace-pre"
              style={{
                ...style,
                color: item.color,
                fontFamily: `'${FONT}', 'DejaVu Sans', Verdana, sans-serif`,
                fontSize: `${(item.size / size.width) * 100}cqw`,
                lineHeight: LINE_HEIGHT,
              }}
            >
              {item.text.split('\n').map((line, number) => (
                // Lines that are too long go beyond both sides if they are in the middle.
                <div
                  key={number}
                  className="flex"
                  style={{
                    height: `${LINE_HEIGHT}em`,
                    justifyContent: { left: 'start', center: 'center', right: 'end' }[item.align],
                  }}
                >
                  <span className="flex-none">{line}</span>
                </div>
              ))}
            </div>
          )
        const src = pictures[item.asset_id]
        return (
          <div key={index} className="absolute overflow-hidden" style={style}>
            {videos?.has(item.asset_id) ? (
              <VideoView photo={item} playing={playing} showing={showing} />
            ) : src ? (
              <PhotoView photo={item} src={src} />
            ) : (
              <div className="flex h-full w-full items-center justify-center border border-dashed border-border-strong bg-surface-muted text-center text-caption text-text-muted">
                {missing.includes(item.asset_id) ? t('Photo missing') : null}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
