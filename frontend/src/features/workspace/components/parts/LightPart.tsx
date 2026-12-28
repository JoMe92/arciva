import { useEditPanel, useToolProps } from '../editContext'
import { QuickFixCurves } from '../QuickFixCurves'
import { LevelsTool } from '../ToneTools'
import { ExposureGroup } from '../tools/ExposureGroup'

/** What the part "Light" of the edit panel offers, in this order. */
export function LightPart() {
  const { local, cropping } = useEditPanel()
  const levels = useToolProps('levels')
  const curves = useToolProps('curves')
  const dropper = cropping ? undefined : local
  return (
    <>
      <ExposureGroup />
      <LevelsTool {...levels} local={dropper} />
      <QuickFixCurves {...curves} local={dropper} />
    </>
  )
}
