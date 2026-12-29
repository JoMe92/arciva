import { t } from '../../../../shared/i18n'
import { canDo } from '../../../../shared/library'
import { TableTool } from '../../../color/TableTool'
import { useEditPanel, useWholeEdits } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'

export function TableGroup() {
  const { saved, photo, disabled, sliderEvents, change, slideWhole } = useEditPanel()
  const whole = useWholeEdits((edits) => edits)
  // The tables are on the server. A photo keeps the one that it has.
  if (!canDo('server') && !saved.lut) return null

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
