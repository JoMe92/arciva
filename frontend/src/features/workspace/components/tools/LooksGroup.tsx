import { t } from '../../../../shared/i18n'
import { useEditPanel, useWholeEdits } from '../editContext'
import { LooksTool } from '../LooksTool'
import { QuickFixGroup } from '../QuickFixGroup'

export function LooksGroup() {
  const { stored, photo, disabled, sliderEvents, slideWhole, onApplyLook } = useEditPanel()
  const whole = useWholeEdits((edits) => edits)
  if (!onApplyLook) return null

  return (
    <QuickFixGroup name="Looks" title={t('Looks')} wholePhotoOnly>
      <LooksTool
        state={stored && whole}
        disabled={disabled}
        photo={photo}
        onApply={onApplyLook}
        onSlide={slideWhole}
        sliderEvents={sliderEvents}
      />
    </QuickFixGroup>
  )
}
