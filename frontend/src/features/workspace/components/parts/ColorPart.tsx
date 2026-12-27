import { t } from '../../../../shared/i18n'
import { focusLayer, unfocusLayer } from '../../quickFixState'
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
  const { local, cropping, saved, change } = useEditPanel()
  const hsl = useToolProps('hsl')
  const pointColors = useToolProps('pointColors')
  const blackWhite = useToolProps('blackWhite')
  const colorGrading = useToolProps('colorGrading')
  const splitToning = useToolProps('splitToning')
  const withoutColors = useWithoutColors()
  const layer = local?.layer?.id ?? null
  const { enabled } = focusLayer(saved, layer).blackWhite
  const isWithout = withoutColors !== null
  return (
    <>
      <ColorOrGray />
      <ColorGroup />
      <BlackWhiteTool
        {...blackWhite}
        disabled={blackWhite.disabled || isWithout}
        onFilter={(mix) =>
          change((prev) => {
            const focused = focusLayer(prev, layer)
            const next = { ...focused, blackWhite: { ...focused.blackWhite, ...mix } }
            return unfocusLayer(prev, layer, next)
          }, t('Color filter'))
        }
      >
        <WhiteBalance />
        {isWithout ? null : (
          <p className="field-hint">{t('Changes which colors there are to mix.')}</p>
        )}
      </BlackWhiteTool>
      <ProfileGroup />
      <QuickFixHSL {...hsl} disabled={hsl.disabled || isWithout} />
      <PointColorTool
        {...pointColors}
        disabled={pointColors.disabled || isWithout}
        local={cropping ? undefined : local}
      />
      <ColorGradingTool {...colorGrading} title={enabled ? t('Toning') : undefined} />
      <QuickFixSplitToning {...splitToning} />
    </>
  )
}
