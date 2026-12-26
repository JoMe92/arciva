import React, { useState } from 'react'
import type { QuickFixState } from '../quickFixState'
import { MASK_NAMES, MAX_LAYERS, MAX_MASK_PARTS } from '../layers/layerState'
import type { Layer, MaskPart, MaskType } from '../layers/types'
import type { LocalEdits } from '../layers/useLocalEdits'
import { BrushControls } from './BrushControls'
import { SliderControl, type SliderEvents } from './QuickFixSlider'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'

const BUTTON = 'btn btn--secondary btn--compact min-w-0 shrink px-3'
const CHOSEN = 'border-text bg-surface-muted'
const ICON_BUTTON =
  'touch-compact inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-[var(--text-muted,#6B645B)] hover:bg-[var(--surface-muted,#F3EBDD)] disabled:opacity-35'
const HEADING = 'text-xs font-medium text-[var(--text-muted,#6B645B)]'

const PARTS: MaskType[] = ['image', 'brush', 'linear', 'radial', 'luma', 'color']
const OPERATIONS = {
  add: t('Add area'),
  subtract: t('Subtract'),
  intersect: t('Intersect'),
} as const

function Icon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}
const EYE = 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'
const EYE_OFF =
  'M4 4l16 16M9.5 5.4A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.7M6 7.3A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4-.8'
const UP = 'M6 15l6-6 6 6'
const DOWN = 'M6 9l6 6 6-6'
const COPY = 'M9 9h11v11H9zM5 15H4V4h11v1'
const BIN = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'

type LayersToolProps = {
  /** With the values of a slider that is moving. */
  state: QuickFixState
  local: LocalEdits
  disabled: boolean
  /** For sliders: shows the change, and saves it once the slider rests. */
  onSlide: (updater: (prev: QuickFixState) => QuickFixState) => void
  sliderEvents: SliderEvents
}

export function LayersTool({ state, local, disabled, onSlide, sliderEvents }: LayersToolProps) {
  const [adding, setAdding] = useState(false)
  const layer = state.layers.find(({ id }) => id === local.layer?.id)
  const full = state.layers.length >= MAX_LAYERS
  const row = 'flex min-h-11 items-center rounded-lg border'

  return (
    <div className="space-y-3 text-[var(--text,#1F1E1B)]">
      <button
        type="button"
        disabled={disabled || full}
        aria-expanded={adding}
        onClick={() => setAdding(!adding)}
        className={`${BUTTON} w-full font-semibold`}
      >
        {full ? t('No more than {MAX_LAYERS} layers', { MAX_LAYERS }) : t('Add layer')}
      </button>
      {adding && !full ? (
        <div role="group" aria-label={t('New layer')} className="grid grid-cols-2 gap-2">
          {[...PARTS, null].map((type) => (
            <button
              key={type ?? 'whole'}
              type="button"
              disabled={disabled}
              onClick={() => {
                setAdding(false)
                local.addLayer(type)
              }}
              className={BUTTON}
            >
              {type ? MASK_NAMES[type] : t('Whole photo')}
            </button>
          ))}
        </div>
      ) : null}

      {state.layers.length ? (
        <ul aria-label={t('Layers')} className="space-y-1">
          {[...state.layers].reverse().map((entry) => {
            const chosen = entry.id === layer?.id
            return (
              <li
                key={entry.id}
                className={`${row} ${chosen ? CHOSEN : 'border-[var(--border,#EDE1C6)]'}`}
              >
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={entry.enabled}
                  aria-label={t('Show {name}', { name: entry.name })}
                  title={entry.enabled ? t('Hide') : t('Show')}
                  onClick={() =>
                    local.changeLayer(
                      entry.id,
                      (prev) => ({ ...prev, enabled: !prev.enabled }),
                      t('Show or hide layer')
                    )
                  }
                  className={ICON_BUTTON}
                >
                  <Icon path={entry.enabled ? EYE : EYE_OFF} />
                </button>
                <button
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => local.selectLayer(chosen ? null : entry.id)}
                  className={`min-h-11 min-w-0 flex-1 truncate px-1 text-left text-[13px] font-semibold ${entry.enabled ? '' : 'opacity-50'}`}
                >
                  {entry.name || t('Layer')}
                </button>
                <span className="px-2 text-[11px] tabular-nums text-[var(--text-muted,#6B645B)]">
                  {formatPercent(entry.opacity)}
                </span>
              </li>
            )
          })}
          <li className={`${row} ${layer ? 'border-[var(--border,#EDE1C6)]' : CHOSEN}`}>
            <button
              type="button"
              aria-pressed={!layer}
              onClick={() => local.selectLayer(null)}
              className="min-h-11 flex-1 px-3 text-left text-[13px] font-semibold"
            >
              {t('Photo')}
            </button>
          </li>
        </ul>
      ) : (
        <p className="text-xs text-[var(--text-muted,#6B645B)]">
          {t('A layer changes only a part of the photo, for example the sky.')}
        </p>
      )}

      {local.tool?.type === 'object' ? (
        <div className={`flex items-center gap-2 rounded-lg border p-3 ${CHOSEN}`}>
          <p className="flex-1 text-xs">{t('Tap an object in the photo to choose it.')}</p>
          <button type="button" onClick={() => local.selectTool(null)} className={BUTTON}>
            {t('Cancel')}
          </button>
        </div>
      ) : null}
      {layer ? (
        <ChosenLayer key={layer.id} {...{ layer, state, local, disabled, onSlide, sliderEvents }} />
      ) : null}
      {local.working ? (
        <p role="status" className="text-xs">
          {local.progress ?? t('Working…')}
        </p>
      ) : null}
      {local.error ? (
        <p role="alert" className="text-xs text-[var(--danger,#B42318)]">
          {local.error}
        </p>
      ) : null}
    </div>
  )
}

function ChosenLayer({
  layer,
  state,
  local,
  disabled,
  onSlide,
  sliderEvents,
}: LayersToolProps & { layer: Layer }) {
  const [name, setName] = useState(layer.name)
  const [adding, setAdding] = useState<MaskPart['op'] | null>(null)
  const index = state.layers.findIndex(({ id }) => id === layer.id)
  const slide = (change: (layer: Layer) => Layer) =>
    onSlide((prev) => ({
      ...prev,
      layers: prev.layers.map((entry) => (entry.id === layer.id ? change(entry) : entry)),
    }))
  const slidePart = (at: number, change: Partial<MaskPart>) =>
    slide((prev) => ({
      ...prev,
      mask: prev.mask.map((part, i) => (i === at ? ({ ...part, ...change } as MaskPart) : part)),
    }))
  const saveName = () => {
    const next = name.trim().slice(0, 60)
    if (!next) setName(layer.name)
    else if (next !== layer.name)
      local.changeLayer(layer.id, (prev) => ({ ...prev, name: next }), t('Rename layer'))
  }
  const actions: [string, string, boolean, () => void][] = [
    [t('Move up'), UP, index === state.layers.length - 1, () => local.moveLayer(layer.id, 1)],
    [t('Move down'), DOWN, index === 0, () => local.moveLayer(layer.id, -1)],
    [
      t('Duplicate layer'),
      COPY,
      state.layers.length >= MAX_LAYERS,
      () => local.duplicateLayer(layer.id),
    ],
    [t('Delete layer'), BIN, false, () => local.removeLayer(layer.id)],
  ]

  return (
    <div className="space-y-3 border-t border-[var(--border,#EDE1C6)] pt-3">
      <div className="flex items-center gap-1">
        <input
          type="text"
          value={name}
          maxLength={60}
          disabled={disabled}
          aria-label={t('Name of the layer')}
          onChange={(event) => setName(event.target.value)}
          onBlur={saveName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
          className="field min-w-0 flex-1"
        />
        {actions.map(([label, path, off, run]) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            title={label}
            disabled={disabled || off}
            onClick={run}
            className={ICON_BUTTON}
          >
            <Icon path={path} />
          </button>
        ))}
      </div>
      <SliderControl
        label={t('Opacity')}
        value={layer.opacity}
        min={0}
        max={1}
        initial={1}
        disabled={disabled}
        onChange={(opacity) => slide((prev) => ({ ...prev, opacity }))}
        {...sliderEvents}
      />

      <div className="flex items-center justify-between">
        <h4 className={HEADING}>{t('Mask')}</h4>
        {layer.mask.length ? (
          <label className="flex min-h-8 items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={local.showMask}
              onChange={(event) => local.setShowMask(event.target.checked)}
              className="h-4 w-4"
            />
            {t('Show in red')}
          </label>
        ) : (
          <span className="text-xs">{t('Whole photo')}</span>
        )}
      </div>
      {layer.mask.map((part, at) => (
        <Part
          key={at}
          {...{ part, at, local, disabled, sliderEvents }}
          onSlide={(change) => slidePart(at, change)}
        />
      ))}

      {layer.mask.length < MAX_MASK_PARTS ? (
        <>
          {layer.mask.length ? (
            <p className="text-[11px] text-[var(--text-muted,#6B645B)]">
              {t('Combine with another area')}
            </p>
          ) : null}
          <div
            role="group"
            aria-label={t('Change the mask')}
            className={`grid gap-2 ${layer.mask.length ? 'grid-cols-3' : ''}`}
          >
            {(Object.keys(OPERATIONS) as (keyof typeof OPERATIONS)[])
              .filter((op) => op === 'add' || layer.mask.length)
              .map((op) => (
                <button
                  key={op}
                  type="button"
                  disabled={disabled}
                  aria-expanded={adding === op}
                  onClick={() => setAdding(adding === op ? null : op)}
                  className={`${BUTTON} ${adding === op ? CHOSEN : ''}`}
                >
                  {layer.mask.length ? OPERATIONS[op] : t('Add mask')}
                </button>
              ))}
          </div>
          {adding ? (
            <div
              role="group"
              aria-label={t('New part of the mask')}
              className="grid grid-cols-2 gap-2"
            >
              {PARTS.map((type) => (
                <button
                  key={type}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setAdding(null)
                    local.addPart(type, adding)
                  }}
                  className={BUTTON}
                >
                  {MASK_NAMES[type]}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

const HINTS: Record<MaskType, string> = {
  linear: t('Drag the handles on the photo. The first one marks full strength.'),
  radial: t('Drag the handles on the photo to move, resize and turn the ellipse.'),
  brush: t('Paint on the photo. Two fingers zoom.'),
  image: t('Tap the photo to add places to the object, or to take them away.'),
  luma: t('Covers all places of this brightness.'),
  color: t('Tap a place in the photo to choose its color.'),
}

function Part({
  part,
  at,
  local,
  disabled,
  onSlide,
  sliderEvents,
}: Pick<LayersToolProps, 'local' | 'disabled' | 'sliderEvents'> & {
  part: MaskPart
  at: number
  onSlide: (change: Partial<MaskPart>) => void
}) {
  const open = local.tool?.type === 'mask' && local.tool.part === at
  const op = part.op ?? 'add'
  const name = MASK_NAMES[part.type]
  const slider = (
    label: string,
    value: number,
    change: (value: number) => Partial<MaskPart>,
    initial?: number
  ): React.ReactNode => (
    <SliderControl
      label={label}
      value={value}
      min={0}
      max={1}
      initial={initial}
      disabled={disabled}
      onChange={(next) => onSlide(change(next))}
      {...sliderEvents}
    />
  )
  return (
    <div className={`rounded-lg border ${open ? CHOSEN : 'border-[var(--border,#EDE1C6)]'}`}>
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => local.selectTool(open ? null : { type: 'mask', part: at })}
          className="min-h-11 min-w-0 flex-1 truncate px-3 text-left text-[13px] font-semibold"
        >
          {at && op !== 'add' ? (op === 'subtract' ? '− ' : '∩ ') : ''}
          {name}
          {part.invert ? ` ${t('(inverted)')}` : ''}
        </button>
        <button
          type="button"
          aria-label={t('Delete {name}', { name })}
          title={t('Delete')}
          disabled={disabled}
          onClick={() => local.removePart(at)}
          className={ICON_BUTTON}
        >
          <Icon path={BIN} />
        </button>
      </div>
      {open ? (
        <div className="space-y-2 px-3 pb-3">
          <p className="text-[11px] text-[var(--text-muted,#6B645B)]">{HINTS[part.type]}</p>
          {part.type === 'brush' ? (
            <>
              <div role="group" aria-label={t('Brush')} className="grid grid-cols-2 gap-2">
                {[false, true].map((erase) => (
                  <button
                    key={String(erase)}
                    type="button"
                    aria-pressed={local.erase === erase}
                    onClick={() => local.setErase(erase)}
                    className={`${BUTTON} ${local.erase === erase ? CHOSEN : ''}`}
                  >
                    {erase ? t('Erase') : t('Paint')}
                  </button>
                ))}
              </div>
              <BrushControls brush={local.brush} onChange={local.setBrush} withOpacity />
            </>
          ) : null}
          {part.type === 'image' ? (
            <>
              <div role="group" aria-label={t('Tapping')} className="grid grid-cols-2 gap-2">
                {[false, true].map((erase) => (
                  <button
                    key={String(erase)}
                    type="button"
                    aria-pressed={local.erase === erase}
                    onClick={() => local.setErase(erase)}
                    className={`${BUTTON} ${local.erase === erase ? CHOSEN : ''}`}
                  >
                    {erase ? t('Take away') : t('Add to object')}
                  </button>
                ))}
              </div>
              <div
                role="group"
                aria-label={t('Size of the object')}
                className="grid grid-cols-2 gap-2"
              >
                {([-1, 1] as const).map((by) => (
                  <button
                    key={by}
                    type="button"
                    disabled={disabled || local.working || !local.canResize(by)}
                    onClick={() => local.resizeObject(by)}
                    className={BUTTON}
                  >
                    {by < 0 ? t('Smaller') : t('Larger')}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {part.type === 'radial' || part.type === 'image'
            ? slider(
                t('Soft edge'),
                part.feather,
                (feather) => ({ feather }),
                part.type === 'radial' ? 0.5 : 0
              )
            : null}
          {part.type === 'luma' ? (
            <>
              {slider(t('From'), part.min, (min) => ({ min, max: Math.max(min, part.max) }), 0)}
              {slider(t('To'), part.max, (max) => ({ max, min: Math.min(max, part.min) }), 1)}
              {slider(t('Soft edge'), part.feather, (feather) => ({ feather }), 0.2)}
            </>
          ) : null}
          {part.type === 'color' ? (
            <>
              <div className="flex items-center gap-2 text-xs">
                <span
                  className="h-6 w-10 rounded border border-[var(--border,#EDE1C6)]"
                  style={{
                    background: `rgb(${part.color.map((value) => Math.round(value * 255)).join(' ')})`,
                  }}
                />
                {t('Chosen color')}
              </div>
              {slider('Range', part.tolerance, (tolerance) => ({ tolerance }), 0.07)}
              {slider(t('Soft edge'), part.feather, (feather) => ({ feather }), 0.06)}
            </>
          ) : null}
          <label className="flex min-h-8 items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={part.invert ?? false}
              disabled={disabled}
              onChange={(event) => local.changePart(at, { ...part, invert: event.target.checked })}
              className="h-4 w-4"
            />
            {t('Invert')}
          </label>
        </div>
      ) : null}
    </div>
  )
}
