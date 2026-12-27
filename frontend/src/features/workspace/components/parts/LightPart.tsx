import { useToolProps } from '../editContext'
import { QuickFixCurves } from '../QuickFixCurves'
import { LevelsTool } from '../ToneTools'
import { ExposureGroup } from '../tools/ExposureGroup'

/** What the part "Light" of the edit panel offers, in this order. */
export function LightPart() {
  const levels = useToolProps('levels')
  const curves = useToolProps('curves')
  return (
    <>
      <ExposureGroup />
      <LevelsTool {...levels} />
      <QuickFixCurves {...curves} />
    </>
  )
}
