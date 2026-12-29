import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import ActionList, { type ListedAction } from '../../../components/ActionList'
import DeleteQuestion from '../../../components/DeleteQuestion'
import Disclosure from '../../../components/Disclosure'
import LoadFailed from '../../../components/LoadFailed'
import { MoreIcon, OverflowMenu } from '../../../components/OverflowMenu'
import SwitchRow from '../../../components/SwitchRow'
import {
  deleteLayerPreset,
  fetchLayerPresets,
  updateLayerPreset,
} from '../../../shared/api/layerPresets'
import { useRemembered } from '../../../shared/hooks/useRemembered'
import { t } from '../../../shared/i18n'
import {
  LAYER_TEMPLATES,
  PHOTO_EFFECTS,
  templateFrom,
  templatePreview,
  type LayerTemplate,
  type TemplateLayer,
} from '../layers/templates'
import { useEditPanel } from './editContext'
import { LookPreview } from './LookPreview'
import { LineIcon, START_PATHS } from './maskIcons'
import { NameField } from './NameField'

export const TEMPLATES_KEY = ['layer-presets']

export const templateQuery = {
  queryKey: TEMPLATES_KEY,
  queryFn: fetchLayerPresets,
  staleTime: 60_000,
}

/** The open photo with the effect where the template usually applies. */
function TemplatePicture({ template }: { template: LayerTemplate }) {
  const { photo, saved } = useEditPanel()
  const states = useMemo(() => {
    const preview = (layers: TemplateLayer[]) => () => templatePreview(saved, layers)
    return template.picture === 'halves'
      ? template.layers.map((layer) => preview([layer]))
      : [preview(template.layers)]
  }, [template, saved])
  if (!photo?.thumbSrc || !template.picture) return null
  return (
    <span className="template-picture" data-where={template.picture}>
      {states.map((state, at) => (
        <span key={at} className="template-picture__half">
          <LookPreview
            photo={photo}
            name={`template:${template.key}:${at}`}
            state={state}
            includeLayers
          />
        </span>
      ))}
    </span>
  )
}

const HIDDEN = 'workspace-hidden-effects'

function hiddenEffects(): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(HIDDEN) ?? '[]')
    if (!Array.isArray(saved)) return []
    return PHOTO_EFFECTS.map(({ key }) => key).filter((key) => saved.includes(key))
  } catch {
    return []
  }
}

/** Hiding one here leaves both existing layers and the user's saved variations alone. */
function PhotoEffects({
  actionOf,
  onChoose,
}: {
  actionOf: (template: LayerTemplate) => ListedAction
  onChoose: (template: LayerTemplate) => void
}) {
  const [library, setLibrary] = useRemembered(
    'workspace-layer-effects',
    ['off', 'on'] as const,
    'off'
  )
  const [hidden, setHidden] = useState(hiddenEffects)
  const show = (key: string, visible: boolean) => {
    const next = visible ? hidden.filter((id) => id !== key) : [...hidden, key]
    setHidden(next)
    try {
      window.localStorage.setItem(HIDDEN, JSON.stringify(next))
    } catch {
      // The choice still works while the dialog is open.
    }
  }
  const enabled = library === 'on'
  const shown = PHOTO_EFFECTS.filter(({ key }) => !hidden.includes(key))
  return (
    <section className="mb-4 space-y-2 border-b border-border pb-3 wrap-anywhere">
      <SwitchRow
        label={t('Photo effects')}
        hint={
          enabled
            ? t('Each effect adds an editable layer.')
            : t('Show Orton glow and other effects on this device.')
        }
        checked={enabled}
        onChange={(on) => setLibrary(on ? 'on' : 'off')}
      />
      {enabled ? (
        <>
          <Disclosure title={t('Choose visible effects')}>
            <div className="divide-y divide-border">
              {PHOTO_EFFECTS.map(({ key, name, hint }) => (
                <SwitchRow
                  key={key}
                  label={name}
                  hint={hint}
                  checked={!hidden.includes(key)}
                  onChange={(visible) => show(key, visible)}
                />
              ))}
            </div>
          </Disclosure>
          {shown.length ? (
            <ActionList
              label={t('Photo effects')}
              actions={shown.map(actionOf)}
              onSelect={(key) => onChoose(shown.find((entry) => entry.key === key)!)}
            />
          ) : (
            <p className="text-caption text-text-muted">{t('All effects are hidden.')}</p>
          )}
        </>
      ) : null}
    </section>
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
    ...templateQuery,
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
  const own = useMemo(() => (saved ?? []).map(templateFrom), [saved])
  const failure = change.error ?? remove.error
  const asked = own.find((template) => template.key === deleting)

  const actionOf = (template: LayerTemplate): ListedAction => {
    const full = template.layers.length > free
    return {
      key: template.key,
      icon: <LineIcon path={START_PATHS[template.layers.at(-1)!.start]} />,
      picture:
        !full && photo?.thumbSrc && template.picture ? (
          <TemplatePicture template={template} />
        ) : undefined,
      title: template.name,
      hint: full ? t('No room for more layers') : template.hint,
      disabled: full,
    }
  }
  const choose = (key: string) => {
    const all = [...LAYER_TEMPLATES, ...own]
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
            actions={own.map((template, at) => ({
              ...actionOf(template),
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
      <PhotoEffects actionOf={actionOf} onChoose={onChoose} />
      <section className="space-y-2">
        <h3 className="field-label">{t('From Arciva')}</h3>
        <ActionList
          tiles
          label={t('From Arciva')}
          actions={LAYER_TEMPLATES.filter(
            (template) =>
              !onPhone ||
              template.layers.every(({ start }) => start !== 'object' && start !== 'background')
          ).map(actionOf)}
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
