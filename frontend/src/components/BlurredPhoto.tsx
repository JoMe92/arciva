import { CloudIcon } from '../shared/icons/CloudIcon'
import { t } from '../shared/i18n'
import { thumbHashSrc } from '../shared/thumbHash'

/**
 * A photo of the server whose picture is not on this phone, and may not be loaded at the moment.
 * Its colors keep the shape of the list, and the cloud says that nothing is broken.
 */
export default function BlurredPhoto({
  placeholder,
  className = '',
  signed = true,
}: {
  placeholder: string | null | undefined
  className?: string
  /** Without the cloud, for the moment in which nobody knows whether the picture is here. */
  signed?: boolean
}) {
  const src = thumbHashSrc(placeholder)
  return (
    <span className={`relative block overflow-hidden bg-surface-subtle ${className}`}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : null}
      {signed ? (
        <span
          title={t('Not on this phone')}
          className="absolute inset-0 m-auto flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white"
        >
          <CloudIcon className="h-5 w-5" />
        </span>
      ) : null}
    </span>
  )
}
