import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import SegmentedChoice from '../../../components/SegmentedChoice'
import { addLayerPreset } from '../../../shared/api/layerPresets'
import { t } from '../../../shared/i18n'
import { isDrawnPart, plainName } from '../layers/layerState'
import { templateToSave } from '../layers/templates'
import type { Layer } from '../layers/types'
import type { LocalEdits } from '../layers/useLocalEdits'
import { OverlayDialog } from './Common'
import { TEMPLATES_KEY } from './LayerTemplates'

/** Saves a layer, or all of the photo together, to begin with them in other photos. */
export function SaveTemplate({
  layer,
  layers,
  brushOf,
  onSaved,
  onClose,
}: {
  layer: Layer
  /** All of the photo. */
  layers: Layer[]
  brushOf: LocalEdits['brushOf']
  onSaved: (name: string) => void
  onClose: () => void
}) {
  const id = useId()
  const queryClient = useQueryClient()
  const [name, setName] = useState(plainName(layer.name))
  const [which, setWhich] = useState<'one' | 'all'>('one')
  const save = useMutation({
    mutationFn: addLayerPreset,
    onSuccess: ({ name }) => {
      void queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY })
      onSaved(name)
      onClose()
    },
  })
  const chosen = which === 'all' ? layers : [layer]
  const kinds = new Set(chosen.flatMap(({ mask }) => mask.filter(isDrawnPart)).map((p) => p.type))
  const trimmed = name.trim()
  return (
    <OverlayDialog title={t('Save as a template')} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (trimmed && !save.isPending) save.mutate(templateToSave(trimmed, chosen, brushOf))
        }}
      >
        <label className="block" htmlFor={id}>
          <span className="field-label mb-1 block">{t('Name')}</span>
          <input
            id={id}
            autoFocus
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              save.reset()
            }}
            maxLength={60}
            enterKeyHint="done"
            autoComplete="off"
            className="field"
          />
        </label>
        {layers.length > 1 ? (
          <SegmentedChoice
            labelled
            label={t('What to save')}
            name="template-layers"
            options={[
              { value: 'one', label: t('This layer') },
              { value: 'all', label: t('All {length} layers', { length: layers.length }) },
            ]}
            value={which}
            onChange={setWhich}
          />
        ) : null}
        <div className="space-y-1 text-footnote text-text-muted">
          <p>{t('Saved are the edits, the opacity, the kind of the mask and the brush.')}</p>
          {kinds.size ? (
            <p className="font-semibold text-text">
              {kinds.size > 1
                ? t(
                    'What you painted and the found objects belong to this photo and are not saved.'
                  )
                : kinds.has('brush')
                  ? t('What you painted belongs to this photo and is not saved.')
                  : t('The found object belongs to this photo and is not saved.')}
            </p>
          ) : null}
        </div>
        {save.error ? (
          <p role="alert" className="message message--danger">
            {save.error.message}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn--secondary btn--compact">
            {t('Cancel')}
          </button>
          <button
            type="submit"
            disabled={!trimmed || save.isPending}
            className="btn btn--primary btn--compact"
          >
            {t('Save the template')}
          </button>
        </div>
      </form>
    </OverlayDialog>
  )
}
