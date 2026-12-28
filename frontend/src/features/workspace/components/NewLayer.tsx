import { useState } from 'react'
import ActionList from '../../../components/ActionList'
import { MAX_LAYERS, START_NAMES, type LayerStart } from '../layers/layerState'
import type { LayerTemplate } from '../layers/templates'
import { OverlayDialog } from './Common'
import { LayerTemplates } from './LayerTemplates'
import { LineIcon, PATHS, START_PATHS } from './maskIcons'
import { t } from '../../../shared/i18n'

const CHOICES: { start: LayerStart; hint: string }[] = [
  { start: 'object', hint: t('Tap it in the photo') },
  { start: 'background', hint: t('All but the object') },
  { start: 'brush', hint: t('Paint it yourself') },
  { start: 'linear', hint: t('For example the sky') },
  { start: 'radial', hint: t('For example a face') },
  { start: 'luma', hint: t('Bright or dark places') },
  { start: 'color', hint: t('Places of one color') },
  { start: 'whole', hint: t('Without a mask') },
]

/** The button for a new layer. It asks what is to be edited, and not which tool to take. */
export function NewLayer({
  disabled,
  free,
  onChoose,
  onTemplate,
}: {
  disabled: boolean
  /** How many layers the photo can still have. */
  free: number
  onChoose: (start: LayerStart) => void
  /** Ready layers instead of an empty one. */
  onTemplate: (template: LayerTemplate) => void
}) {
  const full = free <= 0
  const [button, setButton] = useState<DOMRect | null>(null)
  return (
    <>
      <button
        type="button"
        disabled={disabled || full}
        aria-haspopup="dialog"
        aria-expanded={button !== null}
        title={full ? t('No more than {MAX_LAYERS} layers', { MAX_LAYERS }) : undefined}
        onClick={(event) => setButton(event.currentTarget.getBoundingClientRect())}
        className="btn btn--secondary btn--compact"
      >
        <LineIcon path={PATHS.plus} className="h-4 w-4" />
        {t('New layer')}
      </button>
      {button ? (
        <OverlayDialog
          title={t('What do you want to edit?')}
          anchorRect={button}
          onClose={() => setButton(null)}
        >
          <ActionList
            tiles
            label={t('What do you want to edit?')}
            actions={CHOICES.map(({ start, hint }) => ({
              key: start,
              icon: <LineIcon path={START_PATHS[start]} />,
              title: START_NAMES[start],
              hint,
            }))}
            onSelect={(start) => {
              setButton(null)
              onChoose(start as LayerStart)
            }}
          />
          <LayerTemplates
            free={free}
            onChoose={(template) => {
              setButton(null)
              onTemplate(template)
            }}
          />
        </OverlayDialog>
      ) : null}
    </>
  )
}
