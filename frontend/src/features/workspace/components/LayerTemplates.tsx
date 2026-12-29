import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import ActionList, { type ListedAction } from '../../../components/ActionList'
import DeleteQuestion from '../../../components/DeleteQuestion'
import LoadFailed from '../../../components/LoadFailed'
import { MoreIcon, OverflowMenu } from '../../../components/OverflowMenu'
import {
  deleteLayerPreset,
  fetchLayerPresets,
  updateLayerPreset,
} from '../../../shared/api/layerPresets'
import { t } from '../../../shared/i18n'
import { MAX_LAYERS } from '../layers/layerState'
import { LAYER_TEMPLATES, templateFrom, type LayerTemplate } from '../layers/templates'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'
import { useEditPanel } from './editContext'
import { LookPreview } from './LookPreview'
import { LineIcon, START_PATHS } from './maskIcons'
import { NameField } from './NameField'

export const TEMPLATES_KEY = ['layer-presets']

/** The looks of a template as edits of a whole photo, for its small picture. */
const looksOf = ({ layers }: LayerTemplate): QuickFixState[] =>
  layers.map(({ look }) => ({ ...createDefaultQuickFixState(), ...look }))
const BUILT_IN_LOOKS = new Map(
  LAYER_TEMPLATES.map((template) => [template, looksOf(template)] as const)
)

/** The open photo with the effect where the template usually applies. */
function TemplatePicture({ template, looks }: { template: LayerTemplate; looks: QuickFixState[] }) {
  const { photo, saved } = useEditPanel()
  const { film, profile, calibration } = saved
  // On the photo as it was developed. The same objects for as long as nothing of it changes.
  const states = useMemo(
    () => looks.map((look) => ({ ...look, film, profile, calibration })),
    [looks, film, profile, calibration]
  )
  if (!photo?.thumbSrc || !template.picture) return null
  const preview = (state: QuickFixState, name: string) => (
    <LookPreview photo={photo} name={`template:${template.key}:${name}`} state={state} />
  )
  if (template.picture === 'halves')
    return (
      <span className="template-picture">
        {states.map((state, at) => (
          <span key={at} className="template-picture__half">
            {preview(state, String(at))}
          </span>
        ))}
      </span>
    )
  return (
    <span className="template-picture" data-where={template.picture}>
      {preview(states[states.length - 1], 'whole')}
    </span>
  )
}

/** Ready layers to begin with: those of the user first, then those of Arciva. */
export function LayerTemplates({
  onPhone,
  free,
  onChoose,
}: {
  /** How many layers the photo can still have. */
  onPhone?: boolean
  free: number
  onChoose: (template: LayerTemplate) => void
}) {
  const queryClient = useQueryClient()
  const { photo } = useEditPanel()
  const [renaming, setRenaming] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const { data, isError, refetch } = useQuery({
    queryKey: TEMPLATES_KEY,
    queryFn: fetchLayerPresets,
    enabled: !onPhone,
  })
  const saved = onPhone ? undefined : data
  const onSettled = () => queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY })
  const change = useMutation({
    mutationFn: ({ id, position }: { id: string; position: number }) =>
      updateLayerPreset(id, { position }),
    onSettled,
  })
  // Its field says itself what went wrong.
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => updateLayerPreset(id, { name }),
    onSettled,
  })
  const remove = useMutation({
    mutationFn: deleteLayerPreset,
    onSettled: () => {
      setDeleting(null)
      return onSettled()
    },
  })
  const own = useMemo(
    () =>
      (saved ?? []).map((preset) => {
        const template = templateFrom(preset)
        return { template, looks: looksOf(template) }
      }),
    [saved]
  )
  const failure = change.error ?? remove.error
  const asked = own.find(({ template }) => template.key === deleting)?.template

  const actionOf = (template: LayerTemplate, looks: QuickFixState[]): ListedAction => {
    const full = template.layers.length > free
    return {
      key: template.key,
      icon: <LineIcon path={START_PATHS[template.layers.at(-1)!.start]} />,
      picture:
        photo?.thumbSrc && template.picture ? (
          <TemplatePicture {...{ template, looks }} />
        ) : undefined,
      title: template.name,
      hint: full ? t('No room for more layers') : template.hint,
      disabled: full,
    }
  }
  const choose = (key: string) => {
    const all = [...LAYER_TEMPLATES, ...own.map(({ template }) => template)]
    onChoose(all.find((template) => template.key === key)!)
  }

  return (
    <>
      {own.length ? (
        <section className="mb-4 space-y-2">
          <h3 className="field-label">{t('Your templates')}</h3>
          <ActionList
            tiles
            label={t('Your templates')}
            actions={own.map(({ template, looks }, at) => ({
              ...actionOf(template, looks),
              instead:
                renaming === template.key ? (
                  <NameField
                    name={template.name}
                    label={t('Name of the template')}
                    onDone={async (name) => {
                      if (name && name !== template.name)
                        await rename.mutateAsync({ id: template.key, name })
                      setRenaming(null)
                    }}
                  />
                ) : undefined,
              beside: (
                <OverflowMenu
                  label={t('Actions for {name}', { name: template.name })}
                  disabled={change.isPending || rename.isPending || remove.isPending}
                  trigger={{
                    content: <MoreIcon className="h-4 w-4" aria-hidden="true" />,
                    className: 'icon-button border-transparent bg-transparent',
                  }}
                  items={[
                    {
                      key: 'rename',
                      label: t('Rename'),
                      onSelect: () => setRenaming(template.key),
                    },
                    ...(at > 0
                      ? [
                          {
                            key: 'up',
                            label: t('Move forward'),
                            onSelect: () => change.mutate({ id: template.key, position: at - 1 }),
                          },
                        ]
                      : []),
                    ...(at < own.length - 1
                      ? [
                          {
                            key: 'down',
                            label: t('Move back'),
                            onSelect: () => change.mutate({ id: template.key, position: at + 1 }),
                          },
                        ]
                      : []),
                    {
                      key: 'delete',
                      label: t('Delete'),
                      separated: true,
                      onSelect: () => setDeleting(template.key),
                    },
                  ]}
                />
              ),
            }))}
            onSelect={choose}
          />
        </section>
      ) : null}
      {asked ? (
        <DeleteQuestion
          deleteLabel={t('Delete the template')}
          busy={remove.isPending}
          onDelete={() => remove.mutate(asked.key)}
          onKeep={() => setDeleting(null)}
          className="mb-4"
        >
          {t('“{name}” will be deleted for good. Layers that were made from it stay.', {
            name: asked.name,
          })}
        </DeleteQuestion>
      ) : null}
      {!onPhone && isError ? (
        <LoadFailed onRetry={refetch}>{t('Your templates could not be loaded.')}</LoadFailed>
      ) : null}
      {failure ? (
        <p role="alert" className="message message--danger mb-4">
          {failure.message}
        </p>
      ) : null}
      <section className="space-y-2">
        {own.length ? <h3 className="field-label">{t('From Arciva')}</h3> : null}
        <ActionList
          tiles
          label={t('From Arciva')}
          actions={LAYER_TEMPLATES.filter(
            (template) =>
              !onPhone ||
              template.layers.every(({ start }) => start !== 'object' && start !== 'background')
          ).map((template) => actionOf(template, BUILT_IN_LOOKS.get(template)!))}
          onSelect={choose}
        />
      </section>
      {own.length || !saved ? null : (
        <p className="mt-3 text-caption text-text-muted">
          {t('You can save a layer as your own template in its menu ⋮.')}
        </p>
      )}
    </>
  )
}
