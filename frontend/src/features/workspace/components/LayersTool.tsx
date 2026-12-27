import React, { useRef, useState } from 'react'
import { MoreIcon, OverflowMenu, type OverflowMenuItem } from '../../../components/OverflowMenu'
import SegmentedChoice from '../../../components/SegmentedChoice'
import { hasLayerLook, type QuickFixState } from '../quickFixState'
import { MASK_COLORS, MASK_VIEWS } from '../layers/maskDisplay'
import { MAX_LAYERS } from '../layers/layerState'
import type { Layer } from '../layers/types'
import type { LocalEdits } from '../layers/useLocalEdits'
import { ChevronRightIcon } from './icons'
import { LayerThumb } from './LayerThumb'
import { LineIcon, PATHS } from './maskIcons'
import { MaskTools } from './MaskTools'
import { isGroupOpen, rememberGroup } from './openGroups'
import { SliderControl, type SliderEvents } from './QuickFixSlider'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'

type LayersToolProps = {
  /** With the values of a slider that is moving. */
  state: QuickFixState
  local: LocalEdits
  disabled: boolean
  /** The tool bar of a phone has the title already, and nothing else is on the screen. */
  compact?: boolean
  /** For sliders: shows the change, and saves it once the slider rests. */
  onSlide: (updater: (prev: QuickFixState) => QuickFixState) => void
  sliderEvents: SliderEvents
}

/** The stack of layers with the tools for the mask of the chosen one. */
export function LayersTool(props: LayersToolProps) {
  const { state, local, disabled, compact = false, onSlide, sliderEvents } = props
  const [open, setOpen] = useState(() => isGroupOpen('Layer stack', true))
  const [displayOpen, setDisplayOpen] = useState(false)
  /** The layer that gets the mask of another one. */
  const [copyTo, setCopyTo] = useState<string | null>(null)
  const layer = state.layers.find(({ id }) => id === local.layer?.id)
  const target = state.layers.find(({ id }) => id === copyTo)
  const full = state.layers.length >= MAX_LAYERS
  const shown = open || compact
  const slideLayer = (change: (layer: Layer) => Layer) =>
    onSlide((prev) => ({
      ...prev,
      layers: prev.layers.map((entry) => (entry.id === layer?.id ? change(entry) : entry)),
    }))
  const addLabel = full
    ? t('No more than {MAX_LAYERS} layers', { MAX_LAYERS })
    : t('New layer with the brush')
  const add = (type: Parameters<LocalEdits['addLayer']>[0]) => {
    if (!open) {
      setOpen(true)
      rememberGroup('Layer stack', true)
    }
    local.addLayer(type)
  }

  return (
    <section aria-label={t('Layers')} className="space-y-2 text-text">
      <div className="wide-bar flex items-center gap-1">
        {compact ? (
          <span className="flex-1" />
        ) : (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open)
              rememberGroup('Layer stack', !open)
            }}
            className="flex min-h-9 flex-1 items-center gap-2 text-left text-sm font-semibold pointer-coarse:min-h-11"
          >
            <ChevronRightIcon
              className={`h-4 w-4 text-text-muted transition-transform ${open ? 'rotate-90' : ''}`}
            />
            {t('Layers')}
            {!open && state.layers.length ? (
              <span className="text-xs font-normal text-text-muted">{state.layers.length}</span>
            ) : null}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={disabled || full}
          aria-label={addLabel}
          title={addLabel}
          onClick={() => add('empty')}
          className="btn btn--secondary btn--compact gap-1 px-3"
        >
          <LineIcon path={PATHS.plus} className="h-4 w-4" />
          {t('New layer')}
        </button>
        <span className="wide-bar">
          <OverflowMenu
            label={t('Other new layers')}
            disabled={disabled || full}
            trigger={{
              content: <LineIcon path={PATHS.down} className="h-4 w-4" />,
              className: 'icon-button',
            }}
            items={[
              { key: 'filled', label: t('Filled: the whole photo'), onSelect: () => add(null) },
              { key: 'object', label: t('Tap an object'), onSelect: () => add('image') },
            ]}
          />
        </span>
        {state.layers.length ? (
          <>
            <button
              type="button"
              aria-expanded={displayOpen}
              aria-label={t('Show the mask')}
              title={t('Show the mask (M)')}
              onClick={() => {
                setDisplayOpen(!displayOpen)
                if (!open) setOpen(true)
              }}
              className={`btn btn--plain btn--compact gap-1 px-2 ${displayOpen ? 'bg-surface-muted' : ''}`}
            >
              <LineIcon path={PATHS.mask} className="h-4 w-4" />
              {t('Mask')}
            </button>
            <button
              type="button"
              disabled={disabled || !layer}
              aria-label={t('Delete layer')}
              title={layer ? t('Delete layer') : t('Choose a layer first')}
              onClick={() => layer && local.removeLayer(layer.id)}
              className="btn btn--plain btn--compact gap-1 px-2"
            >
              <LineIcon path={PATHS.bin} className="h-4 w-4" />
              {t('Delete')}
            </button>
          </>
        ) : null}
      </div>

      {shown && displayOpen && state.layers.length ? (
        <div className="space-y-2 rounded-lg border border-border p-2">
          <SegmentedChoice
            label={t('Show the mask')}
            name="mask-view"
            options={MASK_VIEWS}
            value={local.display.view}
            onChange={(view) => local.setDisplay({ view })}
          />
          <div role="group" aria-label={t('Color of the mask')} className="flex gap-3 px-2">
            {MASK_COLORS.map(({ value, label, rgb }) => (
              <button
                key={value}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={local.display.color === value}
                onClick={() => local.setDisplay({ color: value })}
                className="color-swatch"
                style={{ background: `rgb(${rgb.join(' ')})` }}
              />
            ))}
          </div>
        </div>
      ) : null}

      {shown && state.layers.length ? (
        <>
          <SliderControl
            label={t('Opacity')}
            value={layer?.opacity ?? 1}
            min={0}
            max={1}
            initial={1}
            disabled={disabled || !layer}
            onChange={(opacity) => slideLayer((prev) => ({ ...prev, opacity }))}
            {...sliderEvents}
          />
          <Stack {...{ state, local, disabled }} chosen={layer ?? null} onCopyMask={setCopyTo} />
        </>
      ) : null}
      {shown && !state.layers.length ? (
        <p className="text-xs text-text-muted">
          {t('A layer changes only a part of the photo, for example the sky.')}
        </p>
      ) : null}

      {shown && target ? (
        <div
          role="group"
          aria-label={t('Copy mask from')}
          className="space-y-2 rounded-lg border border-border p-3"
        >
          <p className="text-xs">
            {t('Which mask should “{name}” get?', { name: target.name || t('Layer') })}
          </p>
          <div className="flex flex-wrap gap-2">
            {state.layers
              .filter(({ id }) => id !== target.id)
              .map(({ id, name }) => (
                <button
                  key={id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    local.copyMask(target.id, id)
                    setCopyTo(null)
                  }}
                  className="btn btn--secondary btn--compact max-w-full"
                >
                  <span className="truncate">{name || t('Layer')}</span>
                </button>
              ))}
            <button
              type="button"
              onClick={() => setCopyTo(null)}
              className="btn btn--plain btn--compact"
            >
              {t('Cancel')}
            </button>
          </div>
        </div>
      ) : null}

      {local.tool?.type === 'object' ? (
        <div className="flex items-center gap-2 rounded-lg border border-text bg-surface-muted p-3">
          <p className="flex-1 text-xs">{t('Tap an object in the photo to choose it.')}</p>
          <button
            type="button"
            onClick={() => local.selectTool(null)}
            className="btn btn--secondary btn--compact"
          >
            {t('Cancel')}
          </button>
        </div>
      ) : null}
      {shown && layer ? (
        <MaskTools
          key={layer.id}
          {...{ layer, local, disabled, sliderEvents }}
          onSlide={slideLayer}
        />
      ) : null}
      {local.working ? (
        <p role="status" className="text-xs">
          {local.progress ?? t('Working…')}
        </p>
      ) : null}
      {local.error ? (
        <p role="alert" className="text-xs text-danger">
          {local.error}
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
  onCopyMask,
}: Pick<LayersToolProps, 'state' | 'local' | 'disabled'> & {
  chosen: Layer | null
  onCopyMask: (id: string) => void
}) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; by: number; height: number } | null>(null)
  const startRef = useRef(0)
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
      separated: true,
      onSelect: () => local.removeLayer(entry.id),
    },
  ]
  const row = 'flex min-h-11 items-center rounded-lg border'
  const rowLook = (isChosen: boolean) =>
    isChosen ? 'border-text bg-surface-muted' : 'border-border bg-surface'

  return (
    <ul
      aria-label={t('Layers')}
      className="max-h-60 space-y-1 overflow-y-auto overflow-x-hidden pointer-coarse:max-h-none"
    >
      {rows.map((entry, at) => {
        const isChosen = entry.id === chosen?.id
        const name = entry.name || t('Layer')
        return (
          <li
            key={entry.id}
            className={`${row} ${rowLook(isChosen)} ${drag?.id === entry.id ? 'relative z-10 shadow-md' : ''}`}
            style={shift(at) ? { transform: `translateY(${shift(at)}px)` } : undefined}
          >
            <label
              title={entry.enabled ? t('Hide') : t('Show')}
              className="grid min-h-11 w-9 flex-shrink-0 cursor-pointer place-items-center"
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
                className="h-4 w-4 accent-primary"
              />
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
                title={t('Double-click to rename')}
                onClick={() => local.selectLayer(entry.id)}
                onDoubleClick={() => setRenaming(entry.id)}
                className={`flex min-h-11 min-w-0 flex-1 items-center gap-1.5 px-2 text-left text-xs font-semibold ${entry.enabled ? '' : 'opacity-50'}`}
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
            <button
              type="button"
              disabled={disabled || rows.length < 2}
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
                setDrag({ id: entry.id, by: 0, height: height + 4 })
              }}
              onPointerMove={(event) => {
                if (drag?.id !== entry.id) return
                setDrag({ ...drag, by: event.clientY - startRef.current })
              }}
              onPointerUp={() => {
                if (drag?.id !== entry.id) return
                setDrag(null)
                if (to !== from) local.placeLayer(entry.id, rows.length - 1 - to)
              }}
              onPointerCancel={() => setDrag(null)}
              className="grid min-h-11 w-7 flex-shrink-0 cursor-grab touch-none place-items-center text-text-muted disabled:invisible pointer-coarse:w-11"
            >
              <LineIcon path={PATHS.grip} className="h-4 w-4" />
            </button>
          </li>
        )
      })}
      <li className={`${row} ${rowLook(!chosen)}`}>
        <button
          type="button"
          aria-pressed={!chosen}
          onClick={() => local.selectLayer(null)}
          className="min-h-9 flex-1 px-3 text-left text-xs font-semibold"
        >
          {t('Photo')}
        </button>
      </li>
    </ul>
  )
}

function NameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const doneRef = useRef(false)
  const finish = (value: string | null) => {
    if (doneRef.current) return
    doneRef.current = true
    onDone(value?.trim().slice(0, 60) || null)
  }
  return (
    <input
      autoFocus
      type="text"
      defaultValue={name}
      maxLength={60}
      enterKeyHint="done"
      aria-label={t('Name of the layer')}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => finish(event.target.value)}
      onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') finish(event.currentTarget.value)
        else if (event.key === 'Escape') finish(null)
        else return
        event.stopPropagation()
      }}
      className="field mx-1 min-w-0 flex-1"
    />
  )
}
