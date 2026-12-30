import type { Ref } from 'react'
import { ChevronLeftIcon, ChevronRightIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'

/** Beside the position, so neither the picture nor the filmstrip has to make room. */
export default function PhotoSteps({
  index,
  count,
  onChange,
  onPhoto = false,
  resting = false,
  ref,
}: {
  index: number
  /** Number of photos available now, even while the rest of the list loads. */
  count: number
  onChange: (index: number) => void
  onPhoto?: boolean
  /** Keep the bar the same height while a tool takes over the photo. */
  resting?: boolean
  ref?: Ref<HTMLDivElement>
}) {
  if (count < 2) return null
  const button = onPhoto ? 'icon-button icon-button--photo' : 'icon-button'
  return (
    <div
      role="group"
      aria-label={t('Image paginator')}
      ref={ref}
      tabIndex={-1}
      inert={resting}
      aria-hidden={resting}
      className={`flex shrink-0 items-center gap-1 ${resting ? 'invisible' : ''}`}
    >
      <button
        type="button"
        className={button}
        aria-label={t('Previous photo')}
        title={t('Previous photo (←)')}
        disabled={index <= 0}
        onClick={() => onChange(index - 1)}
      >
        <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={button}
        aria-label={t('Next photo')}
        title={t('Next photo (→)')}
        disabled={index >= count - 1}
        onClick={() => onChange(index + 1)}
      >
        <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  )
}
