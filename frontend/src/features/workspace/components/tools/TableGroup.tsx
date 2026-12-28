import { t } from '../../../../shared/i18n'
import { TableTool } from '../../../color/TableTool'
import { useEditPanel, useWholeEdits } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'

export function TableGroup() {
  const { saved, photo, disabled, sliderEvents, change, slideWhole } = useEditPanel()
  const whole = useWholeEdits((edits) => edits)

  return (
    <QuickFixGroup
      name="Lookup Table"
      title={t('Lookup Table')}
      subtitle={saved.lut?.name}
      wholePhotoOnly
    >
      <TableTool
        state={whole}
        photo={photo}
        disabled={disabled}
        onChange={(lut) => change((prev) => ({ ...prev, lut }))}
        onSlide={slideWhole}
        sliderEvents={sliderEvents}
      />
    </QuickFixGroup>
  )
}
