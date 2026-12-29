import { useEffect, useState } from 'react'
import { count, t } from '../../shared/i18n'
import { needsServer } from '../../shared/native'
import { rawText } from './rawText'

/** What the page shows of a RAW file of the phone, with the size of the picture. */
export function RawNote({ src }: { src?: string | null }) {
  const [picture, setPicture] = useState<{ src: string; width: number; height: number } | null>(
    null
  )
  useEffect(() => {
    if (!src) return
    // The page has loaded it already.
    const image = new Image()
    image.onload = () => setPicture({ src, width: image.naturalWidth, height: image.naturalHeight })
    image.src = src
    return () => {
      image.onload = null
    }
  }, [src])
  return <>{rawText(picture?.src === src ? picture : null)}</>
}

/** For what a server makes of several photos: how many of them it does not have. */
export function LeftOutNote({ number }: { number: number }) {
  if (!number) return null
  return (
    <p className="message">
      {count(
        number,
        '{n} photo is left out, because only this phone has it so far.',
        '{n} photos are left out, because only this phone has them so far.'
      )}
    </p>
  )
}

/** Above the tools for a photo of the phone. */
export function PhoneEditNote({ photo }: { photo: { type: string; previewSrc?: string | null } }) {
  return (
    <p className="message">
      {photo.type === 'RAW' ? (
        <RawNote src={photo.previewSrc} />
      ) : needsServer() ? (
        t('Auto, turning and object recognition need a server.')
      ) : (
        t(
          'Only this phone has it so far. Auto, turning and object recognition follow when your server has it.'
        )
      )}
    </p>
  )
}
