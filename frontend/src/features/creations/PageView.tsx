import { useEffect, useState } from 'react'
import {
  creationFontUrl,
  type CreationPage,
  type CreationPhoto,
  type CreationPlace,
  type CreationSize,
} from '../../shared/api/creations'
import { LINE_HEIGHT } from './document'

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
      className={`absolute max-w-none ${
        part ? '' : `inset-0 h-full w-full ${photo.fill ? 'object-cover' : 'object-contain'}`
      }`}
      style={
        part
          ? {
              width: percent(part.width),
              height: percent(part.height),
              left: percent(part.left),
              top: percent(part.top),
            }
          : undefined
      }
    />
  )
}

/** A page as it is exported. It takes the width it gets. */
export default function PageView({
  size,
  page,
  pictures,
  missing = [],
}: {
  size: CreationSize
  page: CreationPage
  /** The address of the picture of each photo. */
  pictures: Record<string, string | null | undefined>
  missing?: string[]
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
            {src ? (
              <PhotoView photo={item} src={src} />
            ) : (
              <div className="flex h-full w-full items-center justify-center border border-dashed border-border-strong bg-surface-muted text-center text-caption text-text-muted">
                {missing.includes(item.asset_id) ? 'Photo missing' : null}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
