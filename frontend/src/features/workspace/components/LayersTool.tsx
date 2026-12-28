import React, { useEffect, useRef, useState } from 'react'
import ActionList from '../../../components/ActionList'
import { MoreIcon, OverflowMenu, type OverflowMenuItem } from '../../../components/OverflowMenu'
import { hasLayerLook, type QuickFixState } from '../quickFixState'
import { MAX_LAYERS } from '../layers/layerState'
import type { Layer } from '../layers/types'
import type { LocalEdits } from '../layers/useLocalEdits'
import { OverlayDialog } from './Common'
import { ChevronRightIcon } from './icons'
import { LayerThumb } from './LayerThumb'
import { LineIcon, PATHS } from './maskIcons'
import { LayerMask } from './MaskTools'
import { NameField } from './NameField'
import { NewLayer } from './NewLayer'
import { SaveTemplate } from './SaveTemplate'
import { isGroupOpen, rememberGroup } from './openGroups'
import { PhotoFoundation } from './PhotoFoundation'
import { EyeIcon } from './QuickFixGroup'
import type { SliderEvents } from './QuickFixSlider'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'

type LayersToolProps = {
  /** With the values of a slider that is moving. */
  state: Pick<QuickFixState, 'layers'>
  local: LocalEdits
  disabled: boolean
  /** The tool bar of a phone has the title already, and nothing else is on the screen. */
  compact?: boolean
  /** For sliders: shows the change, and saves it once the slider rests. */
  onSlide: (updater: (prev: QuickFixState) => QuickFixState) => void
  sliderEvents: SliderEvents
  /** A new layer for the whole photo has no mask to begin with. */
  onWholePhoto?: () => void
}

/**
 * The layers above the photo, and the photo itself. On a phone also the tools for the mask of the
 * chosen one. A wide screen has them among the other tools, so that those keep their room.
 */
export function LayersTool(props: LayersToolProps) {
  const { state, local, disabled, compact = false, onWholePhoto } = props
  const [open, setOpen] = useState(() => isGroupOpen('Layer stack', true))
  /** The layer that gets the mask of another one. */
  const [copyTo, setCopyTo] = useState<string | null>(null)
  const layer = state.layers.find(({ id }) => id === local.layer?.id)
  const target = state.layers.find(({ id }) => id === copyTo)
  /** The layer that becomes a template. */
  const [saving, setSaving] = useState<string | null>(null)
  const templated = state.layers.find(({ id }) => id === saving)
  const shown = open || compact
  const finding = local.tool?.type === 'object'
  /**
   * A phone has room for the list or for the tools. Whoever has chosen a layer wants to change it,
   * and one press leads back to the list.
   */
  const [listWanted, setListWanted] = useState(false)
  const toolsOnly = compact && !listWanted && Boolean(layer || finding)

  const showTools = () => {
    if (!open) {
      setOpen(true)
      rememberGroup('Layer stack', true)
    }
    setListWanted(false)
  }

  return (
    // On a phone, the tool around it has the same name already.
    <section aria-label={compact ? undefined : t('Layers')} className="space-y-2 text-text">
      <div className="wide-bar flex flex-wrap items-center gap-2">
        {toolsOnly ? (
          <button
            type="button"
            onClick={() => {
              if (!layer) local.selectTool(null)
              setListWanted(Boolean(layer))
            }}
            aria-label={t('Back to the layers')}
            className="btn btn--plain btn--compact min-w-0 px-2"
          >
            <ChevronRightIcon className="h-4 w-4 flex-shrink-0 rotate-180" />
            <span className="truncate" title={layer?.name}>
              {layer ? layer.name || t('Layer') : t('Layers')}
            </span>
          </button>
        ) : null}
        {compact ? null : (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open)
              rememberGroup('Layer stack', !open)
            }}
            className="flex min-h-9 min-w-0 items-center gap-2 text-left text-sm font-semibold pointer-coarse:min-h-11"
          >
            <ChevronRightIcon
              className={`h-4 w-4 flex-shrink-0 text-text-muted transition-transform ${open ? 'rotate-90' : ''}`}
            />
            {t('Layers')}
            {/* The list shows two of them, so this says that there are more. */}
            {state.layers.length ? (
              <span className="truncate text-xs font-normal text-text-muted">
                {open ? null : `${layer ? layer.name || t('Layer') : t('Photo')} · `}
                {state.layers.length}
              </span>
            ) : null}
          </button>
        )}
        <span role="status" className="min-w-0 flex-1 truncate text-right text-xs text-text-muted">
          {local.working && !local.works.length ? t('Working…') : null}
        </span>
        <NewLayer
          disabled={disabled}
          free={MAX_LAYERS - state.layers.length}
          onTemplate={(template) => {
            showTools()
            local.addTemplate(template)
          }}
          onChoose={(start) => {
            showTools()
            local.addLayer(start)
            if (start === 'whole') onWholePhoto?.()
          }}
        />
      </div>

      {shown ? (
        <>
          <div className="space-y-1" hidden={toolsOnly}>
            {state.layers.length ? null : (
              <p className="text-caption text-text-muted">
                {t('Change only a part of the photo.')}
              </p>
            )}
            {state.layers.length ? (
              <Stack
                {...{ state, local, disabled }}
                chosen={layer ?? null}
                onChoose={(id) => {
                  setListWanted(false)
                  local.selectLayer(id)
                }}
                onCopyMask={setCopyTo}
                onSaveTemplate={setSaving}
              />
            ) : null}
            <PhotoFoundation chosen={!layer && !finding} onChoose={() => local.selectLayer(null)} />
          </div>
          {toolsOnly ? <LayerMask {...props} compact /> : null}
        </>
      ) : null}
      {target ? (
        <OverlayDialog
          title={t('Which mask should “{name}” get?', { name: target.name || t('Layer') })}
          onClose={() => setCopyTo(null)}
        >
          <ActionList
            label={t('Copy mask from')}
            actions={state.layers
              .filter(({ id }) => id !== target.id)
              .map(({ id, name }) => ({
                key: id,
                icon: <LineIcon path={PATHS.layer} />,
                title: name || t('Layer'),
              }))}
            onSelect={(from) => {
              setCopyTo(null)
              local.copyMask(target.id, from)
            }}
          />
        </OverlayDialog>
      ) : null}
      {templated ? (
        <SaveTemplate
          layer={templated}
          layers={state.layers}
          brushOf={local.brushOf}
          onSaved={(name) => local.notify?.(t('“{name}” is under “New layer” now.', { name }))}
          onClose={() => setSaving(null)}
        />
      ) : null}
      {local.failure && !local.failure.place ? (
        <p role="alert" className="text-xs text-danger">
          {local.failure.message}
        </p>
      ) : null}
    </section>
  )
}

/** The layer on top comes first, as it lies on the others. */
function Stack({
  state,
  local,
  disabled,
  chosen,
  onChoose,
  onCopyMask,
  onSaveTemplate,
}: Pick<LayersToolProps, 'state' | 'local' | 'disabled'> & {
  chosen: Layer | null
  onChoose: (id: string) => void
  onCopyMask: (id: string) => void
  onSaveTemplate: (id: string) => void
}) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; by: number; height: number } | null>(null)
  const startRef = useRef(0)
  const scrolledRef = useRef(0)
  const listRef = useRef<HTMLUListElement>(null)
  const chosenId = chosen?.id
  // The list shows only a few of them, and a new layer lies on top.
  useEffect(() => {
    const list = listRef.current
    const entry = list?.querySelector<HTMLElement>('[data-chosen]')
    if (!list || !entry) return
    const top = entry.offsetTop - list.offsetTop
    if (top < list.scrollTop) list.scrollTop = top
    else if (top + entry.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = top + entry.offsetHeight - list.clientHeight
  }, [chosenId, state.layers.length])
  const { layers } = state
  const rows = [...layers].reverse()
  const from = rows.findIndex(({ id }) => id === drag?.id)
  const to = drag
    ? Math.max(0, Math.min(from + Math.round(drag.by / drag.height), rows.length - 1))
    : from
  /** How far a row moves to show where the dragged one will be. */
  const shift = (at: number) => {
    if (!drag) return 0
    if (at === from) return drag.by
    if (at > from && at <= to) return -drag.height
    return at < from && at >= to ? drag.height : 0
  }
  const menuOf = (entry: Layer, at: number): OverflowMenuItem[] => [
    { key: 'rename', label: t('Rename'), onSelect: () => setRenaming(entry.id) },
    ...(at > 0
      ? [{ key: 'up', label: t('Move up'), onSelect: () => local.moveLayer(entry.id, 1) }]
      : []),
    ...(at < rows.length - 1
      ? [{ key: 'down', label: t('Move down'), onSelect: () => local.moveLayer(entry.id, -1) }]
      : []),
    ...(layers.length < MAX_LAYERS
      ? [
          {
            key: 'duplicate',
            label: t('Duplicate layer'),
            onSelect: () => local.duplicateLayer(entry.id),
          },
        ]
      : []),
    {
      key: 'template',
      label: t('Save as a template…'),
      onSelect: () => onSaveTemplate(entry.id),
    },
    {
      key: 'invert',
      label: t('Invert mask'),
      separated: true,
      onSelect: () => local.invertMask(entry.id),
    },
    { key: 'clear', label: t('Clear mask'), onSelect: () => local.clearMask(entry.id) },
    ...(layers.length > 1
      ? [{ key: 'copy', label: t('Copy mask from…'), onSelect: () => onCopyMask(entry.id) }]
      : []),
    {
      key: 'delete',
      label: t('Delete layer'),
      icon: <LineIcon path={PATHS.bin} className="h-4 w-4" />,
      separated: true,
      onSelect: () => local.removeLayer(entry.id),
    },
  ]
  const rowLook = (isChosen: boolean) =>
    isChosen ? 'border-text bg-surface-muted' : 'border-border bg-surface'

  return (
    <ul
      ref={listRef}
      aria-label={t('Layers')}
      data-many={layers.length > 2 || undefined}
      className="layer-list space-y-1"
    >
      {rows.map((entry, at) => {
        const isChosen = entry.id === chosen?.id
        const name = entry.name || t('Layer')
        return (
          <li
            key={entry.id}
            data-chosen={isChosen || undefined}
            className={`layer-row flex h-9 items-center rounded-lg border pointer-coarse:h-11 ${rowLook(isChosen)} ${drag?.id === entry.id ? 'relative z-10 shadow-md' : ''}`}
            style={shift(at) ? { transform: `translateY(${shift(at)}px)` } : undefined}
          >
            <label
              title={entry.enabled ? t('Hide') : t('Show')}
              className="relative grid h-full w-9 flex-shrink-0 cursor-pointer place-items-center rounded-lg text-text-muted has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-focus pointer-coarse:w-11"
            >
              <input
                type="checkbox"
                checked={entry.enabled}
                disabled={disabled}
                aria-label={t('Show {name}', { name })}
                onChange={(event) => {
                  const enabled = event.target.checked
                  local.changeLayer(
                    entry.id,
                    (prev) => ({ ...prev, enabled }),
                    t('Show or hide layer')
                  )
                }}
                className="sr-only"
              />
              <EyeIcon closed={!entry.enabled} />
            </label>
            {local.saved?.layers.some(({ id }) => id === entry.id) ? (
              <LayerThumb
                source={local.source}
                state={local.saved}
                index={local.saved.layers.findIndex(({ id }) => id === entry.id)}
              />
            ) : null}
            {renaming === entry.id ? (
              <NameField
                name={name}
                label={t('Name of the layer')}
                onDone={(next) => {
                  setRenaming(null)
                  if (next && next !== entry.name)
                    local.changeLayer(
                      entry.id,
                      (prev) => ({ ...prev, name: next }),
                      t('Rename layer')
                    )
                }}
              />
            ) : (
              <button
                type="button"
                aria-pressed={isChosen}
                title={`${name}\n${t('Double-click to rename')}`}
                onClick={() => onChoose(entry.id)}
                onDoubleClick={() => setRenaming(entry.id)}
                className={`flex h-full min-w-0 flex-1 items-center gap-1.5 px-2 text-left text-xs font-semibold ${entry.enabled ? '' : 'opacity-50'}`}
              >
                <span className="truncate">{name}</span>
                {hasLayerLook(entry) ? (
                  <span
                    role="img"
                    aria-label={t('changed')}
                    title={t('Changed')}
                    className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-primary"
                  />
                ) : null}
                {entry.opacity < 0.995 ? (
                  <span className="ml-auto text-caption font-normal tabular-nums text-text-muted">
                    {formatPercent(entry.opacity)}
                  </span>
                ) : null}
              </button>
            )}
            <span className="wide-bar flex flex-shrink-0 px-0.5">
              <OverflowMenu
                label={t('Actions for {name}', { name })}
                disabled={disabled}
                trigger={{
                  content: <MoreIcon className="h-4 w-4" aria-hidden="true" />,
                  className: 'icon-button border-transparent bg-transparent',
                }}
                items={menuOf(entry, at)}
              />
            </span>
            {/* Alone, a layer has nowhere to go, and its name gets the room. */}
            {rows.length > 1 ? (
              <button
                type="button"
                disabled={disabled}
                aria-label={t('Move {name}', { name })}
                title={t('Drag, or use the arrow keys')}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                  // Otherwise they would open another photo.
                  event.preventDefault()
                  event.stopPropagation()
                  local.moveLayer(entry.id, event.key === 'ArrowUp' ? 1 : -1)
                }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return
                  event.currentTarget.setPointerCapture?.(event.pointerId)
                  startRef.current = event.clientY
                  const height = event.currentTarget.closest('li')?.offsetHeight || 44
                  scrolledRef.current = listRef.current?.scrollTop ?? 0
                  setDrag({ id: entry.id, by: 0, height: height + 4 })
                }}
                onPointerMove={(event) => {
                  if (drag?.id !== entry.id) return
                  const list = listRef.current
                  const box = list?.getBoundingClientRect()
                  // At its edge, the list shows what comes next.
                  if (list && box && event.clientY < box.top + 12) list.scrollTop -= 6
                  else if (list && box && event.clientY > box.bottom - 12) list.scrollTop += 6
                  const scrolled = (list?.scrollTop ?? 0) - scrolledRef.current
                  setDrag({ ...drag, by: event.clientY - startRef.current + scrolled })
                }}
                onPointerUp={() => {
                  if (drag?.id !== entry.id) return
                  setDrag(null)
                  if (to !== from) local.placeLayer(entry.id, rows.length - 1 - to)
                }}
                onPointerCancel={() => setDrag(null)}
                className="layer-row__handle grid h-full w-7 flex-shrink-0 cursor-grab touch-none place-items-center text-text-muted disabled:invisible pointer-coarse:w-11"
              >
                <LineIcon path={PATHS.grip} className="h-4 w-4" />
              </button>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
