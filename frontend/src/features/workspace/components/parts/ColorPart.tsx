import { useEditPanel, useToolProps } from '../editContext'
import { QuickFixHSL } from '../QuickFixHSL'
import { QuickFixSplitToning } from '../QuickFixSplitToning'
import { BlackWhiteTool, ColorGradingTool, PointColorTool } from '../ToneTools'
import { ColorGroup } from '../tools/ColorGroup'
import { ProfileGroup } from '../tools/ProfileGroup'

/** What the part "Color" of the edit panel offers, in this order. */
export function ColorPart() {
  const { local, cropping } = useEditPanel()
  const hsl = useToolProps('hsl')
  const pointColors = useToolProps('pointColors')
  const blackWhite = useToolProps('blackWhite')
  const colorGrading = useToolProps('colorGrading')
  const splitToning = useToolProps('splitToning')
  return (
    <>
      <ColorGroup />
      <ProfileGroup />
      <QuickFixHSL {...hsl} />
      <PointColorTool {...pointColors} local={cropping ? undefined : local} />
      <BlackWhiteTool {...blackWhite} />
      <ColorGradingTool {...colorGrading} />
      <QuickFixSplitToning {...splitToning} />
    </>
  )
}
