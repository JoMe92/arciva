import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import ActionList from '../../../components/ActionList'
import Tabs from '../../../components/Tabs'
import { fetchLayerPresets } from '../../../shared/api/layerPresets'
import { useRemembered } from '../../../shared/hooks/useRemembered'
import { MAX_LAYERS, START_NAMES, type LayerStart } from '../layers/layerState'
import type { LayerTemplate } from '../layers/templates'
import { OverlayDialog } from './Common'
import { LayerTemplates, TEMPLATES_KEY } from './LayerTemplates'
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

const PARTS = [
  { value: 'tools', label: t('Tools') },
  { value: 'templates', label: t('Templates') },
] as const
const PANEL = 'new-layer-choices'

/** The button for a new layer. It asks what is to be edited, and not which tool to take. */
export function NewLayer({
  onPhone,
  disabled,
  free,
  onChoose,
  onTemplate,
}: {
  onPhone?: boolean
  disabled: boolean
  /** How many layers the photo can still have. */
  free: number
  onChoose: (start: LayerStart) => void
  /** Ready layers instead of an empty one. */
  onTemplate: (template: LayerTemplate) => void
}) {
  const full = free <= 0
  const [button, setButton] = useState<DOMRect | null>(null)
  const [part, setPart] = useRemembered(
    'workspace-new-layer',
    PARTS.map(({ value }) => value),
    'tools'
  )
  // Known before the question is asked, so that own templates do not push the others down.
  useQuery({
    queryKey: TEMPLATES_KEY,
    queryFn: fetchLayerPresets,
    staleTime: 60_000,
    enabled: !onPhone,
  })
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
          steady
          onClose={() => setButton(null)}
        >
          <Tabs
            label={t('What do you want to edit?')}
            tabs={[...PARTS]}
            value={part}
            onChange={setPart}
            panelId={PANEL}
          />
          <div id={PANEL} role="tabpanel" aria-labelledby={`tab-${part}`} className="mt-4">
            {part === 'tools' ? (
              <ActionList
                tiles
                label={t('What do you want to edit?')}
                actions={CHOICES.filter(
                  ({ start }) => !onPhone || (start !== 'object' && start !== 'background')
                ).map(({ start, hint }) => ({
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
            ) : (
              <LayerTemplates
                onPhone={onPhone}
                free={free}
                onChoose={(template) => {
                  setButton(null)
                  onTemplate(template)
                }}
              />
            )}
          </div>
        </OverlayDialog>
      ) : null}
    </>
  )
}
