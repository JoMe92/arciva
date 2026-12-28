import { t } from '../../../../shared/i18n'
import { useEditPanel } from '../editContext'
import { LooksTool } from '../LooksTool'
import { QuickFixGroup } from '../QuickFixGroup'

export function LooksGroup() {
  const { stored, saved, whole, photo, disabled, sliderEvents, slideWhole, onApplyLook } =
    useEditPanel()
  if (!onApplyLook) return null

  return (
    <QuickFixGroup name="Looks" title={t('Looks')} wholePhotoOnly>
      <LooksTool
        state={stored && whole}
        saved={stored && saved}
        disabled={disabled}
        photo={photo}
        onApply={onApplyLook}
        onSlide={slideWhole}
        sliderEvents={sliderEvents}
      />
    </QuickFixGroup>
  )
}
