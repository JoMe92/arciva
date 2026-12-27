import { FilmTool } from '../../film/FilmTool'
import { useEditPanel, useToolProps } from '../editContext'
import { QuickFixCurves } from '../QuickFixCurves'
import { LevelsTool } from '../ToneTools'
import { ExposureGroup } from '../tools/ExposureGroup'

/** What the part "Light" of the edit panel offers, in this order. */
export function LightPart() {
  const { hasFilm, local, cropping } = useEditPanel()
  const levels = useToolProps('levels')
  const curves = useToolProps('curves')
  const dropper = cropping ? undefined : local
  return (
    <>
      {hasFilm ? <FilmTool /> : null}
      <ExposureGroup />
      <LevelsTool {...levels} local={dropper} />
      <QuickFixCurves {...curves} local={dropper} />
    </>
  )
}
