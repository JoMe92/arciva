import { t } from '../../../../shared/i18n'
import { useEditPanel, useToolProps } from '../editContext'
import { QuickFixHSL } from '../QuickFixHSL'
import { QuickFixSplitToning } from '../QuickFixSplitToning'
import { BlackWhiteTool, ColorGradingTool, PointColorTool } from '../ToneTools'
import { ColorGroup, WhiteBalance } from '../tools/ColorGroup'
import { ColorOrGray, useWithoutColors } from '../tools/ColorOrGray'
import { ProfileGroup } from '../tools/ProfileGroup'

/**
 * What the part "Color" of the edit panel offers, in this order. The tools that do not suit the
 * choice at the top show nothing, see `only` in `editTools.ts`.
 */
export function ColorPart() {
  const { local, cropping, saved } = useEditPanel()
  const hsl = useToolProps('hsl')
  const pointColors = useToolProps('pointColors')
  const blackWhite = useToolProps('blackWhite')
  const colorGrading = useToolProps('colorGrading')
  const splitToning = useToolProps('splitToning')
  const withoutColors = useWithoutColors()
  const layer = local?.layer?.id
  const { enabled } = (saved.layers.find(({ id }) => id === layer)?.look ?? saved).blackWhite
  return (
    <>
      <ColorOrGray />
      <ColorGroup />
      <BlackWhiteTool {...blackWhite} disabled={blackWhite.disabled || withoutColors !== null}>
        <WhiteBalance />
        <p className="field-hint">{t('Changes which colors there are to mix.')}</p>
      </BlackWhiteTool>
      <ProfileGroup />
      <QuickFixHSL {...hsl} />
      <PointColorTool {...pointColors} local={cropping ? undefined : local} />
      <ColorGradingTool {...colorGrading} title={enabled ? t('Toning') : undefined} />
      <QuickFixSplitToning {...splitToning} />
    </>
  )
}
