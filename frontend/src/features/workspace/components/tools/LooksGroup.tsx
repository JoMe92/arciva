import { useRef, useState } from 'react'
import { formatPercent } from '../../../../shared/format'
import { t } from '../../../../shared/i18n'
import { useEditPanel, useWholeEdits } from '../editContext'
import { LooksTool } from '../LooksTool'
import { QuickFixGroup } from '../QuickFixGroup'

export function LooksGroup() {
  const { stored, saved, photo, disabled, sliderEvents, slideWhole, onApplyLook, onNotify } =
    useEditPanel()
  const [isFarAway, setFarAway] = useState(false)
  const toolRef = useRef<HTMLDivElement | null>(null)
  const whole = useWholeEdits((edits) => edits)
  if (!onApplyLook) return null

  const look = whole.look
  const strength = formatPercent(look?.strength ?? 1)
  const showStrength = () => {
    const slider = toolRef.current?.querySelector<HTMLElement>('.panel-bar input')
    slider?.focus({ preventScroll: true })
    slider?.scrollIntoView?.({ block: 'center' })
  }
  return (
    <QuickFixGroup
      name="Looks"
      title={t('Looks')}
      wholePhotoOnly
      action={
        isFarAway ? (
          <button
            type="button"
            onClick={showStrength}
            title={t('Go to the strength')}
            aria-label={t('Strength {value}. Go to the slider', { value: strength })}
            className="btn btn--secondary btn--compact -mx-1 flex-none px-1.5 tabular-nums"
          >
            {strength}
          </button>
        ) : null
      }
    >
      <div ref={toolRef}>
        <LooksTool
          state={stored && whole}
          saved={stored && saved}
          disabled={disabled}
          photo={photo}
          onApply={onApplyLook}
          onNotify={onNotify}
          onSlide={slideWhole}
          onStrengthFarAway={setFarAway}
          sliderEvents={sliderEvents}
        />
      </div>
    </QuickFixGroup>
  )
}
