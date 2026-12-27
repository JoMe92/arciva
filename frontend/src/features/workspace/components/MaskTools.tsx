import React, { useState } from 'react'
import SegmentedChoice from '../../../components/SegmentedChoice'
import SwitchRow from '../../../components/SwitchRow'
import { MASK_NAMES, MAX_MASK_PARTS } from '../layers/layerState'
import type { Layer, MaskPart, MaskType } from '../layers/types'
import type { LocalEdits } from '../layers/useLocalEdits'
import { BrushControls } from './BrushControls'
import { ChevronRightIcon } from './icons'
import { LineIcon, MASK_PATHS, PATHS } from './maskIcons'
import { isGroupOpen, rememberGroup } from './openGroups'
import { SliderControl, type SliderEvents } from './QuickFixSlider'
import { t } from '../../../shared/i18n'

const BUTTON = 'btn btn--secondary btn--compact min-w-0 shrink px-3'
const CHOSEN = 'border-text bg-surface-muted'

type Tool = MaskType | 'eraser'
const TOOLS: { kind: Tool; label: string; key?: string }[] = [
  { kind: 'brush', label: MASK_NAMES.brush, key: 'B' },
  { kind: 'eraser', label: t('Eraser'), key: 'E' },
  { kind: 'linear', label: MASK_NAMES.linear },
  { kind: 'radial', label: MASK_NAMES.radial },
  { kind: 'luma', label: MASK_NAMES.luma },
  { kind: 'color', label: MASK_NAMES.color },
  { kind: 'image', label: MASK_NAMES.image },
]
/** Below the icons, where the whole name has no room. */
const SHORT_NAMES: Record<Tool, string> = {
  brush: MASK_NAMES.brush,
  eraser: t('Eraser'),
  linear: t('Linear', undefined, 'gradient'),
  radial: t('Radial', undefined, 'gradient'),
  luma: MASK_NAMES.luma,
  color: MASK_NAMES.color,
  image: MASK_NAMES.image,
}
const PARTS: MaskType[] = ['image', 'brush', 'linear', 'radial', 'luma', 'color']
const OPERATIONS = {
  add: t('Add area'),
  subtract: t('Subtract'),
  intersect: t('Intersect'),
} as const
type Operation = keyof typeof OPERATIONS

type MaskToolsProps = {
  layer: Layer
  local: LocalEdits
  disabled: boolean
  /** For sliders: shows the change, and saves it once the slider rests. */
  onSlide: (change: (layer: Layer) => Layer) => void
  sliderEvents: SliderEvents
}

/** What makes the mask of the chosen layer: one button per tool, and what the tool can. */
export function MaskTools({ layer, local, disabled, onSlide, sliderEvents }: MaskToolsProps) {
  const open = local.tool?.type === 'mask' ? local.tool.part : null
  const part = open === null ? undefined : layer.mask[open]
  const active: Tool | null =
    local.tool?.type === 'object'
      ? 'image'
      : part?.type === 'brush' && local.erase
        ? 'eraser'
        : (part?.type ?? null)
  const full = layer.mask.length >= MAX_MASK_PARTS
  const cannotStart = (kind: Tool) =>
    full && !layer.mask.some(({ type }) => type === (kind === 'eraser' ? 'brush' : kind))

  return (
    <div className="space-y-2">
      <div role="group" aria-label={t('Mask tools')} className="grid grid-cols-4 gap-1">
        {TOOLS.map(({ kind, label, key }) => (
          <button
            key={kind}
            type="button"
            disabled={disabled || cannotStart(kind)}
            aria-pressed={active === kind}
            aria-label={label}
            aria-keyshortcuts={key}
            title={key ? `${label} (${key})` : label}
            onClick={() => (active === kind ? local.selectTool(null) : local.startMask(kind))}
            className={`tool-button ${active === kind ? 'bg-surface-muted ring-1 ring-text' : ''}`}
          >
            <LineIcon path={MASK_PATHS[kind]} />
            <span aria-hidden="true">{SHORT_NAMES[kind]}</span>
          </button>
        ))}
      </div>
      {part && open !== null ? (
        <PartOptions
          {...{ part, local, disabled, sliderEvents }}
          at={open}
          onSlide={(change) =>
            onSlide((prev) => ({
              ...prev,
              mask: prev.mask.map((entry, at) =>
                at === open ? ({ ...entry, ...change } as MaskPart) : entry
              ),
            }))
          }
        />
      ) : null}
      <MaskParts {...{ layer, local, disabled, open }} />
    </div>
  )
}

const signOf = (op: MaskPart['op'], first: boolean) =>
  op === 'subtract' ? '− ' : op === 'intersect' && !first ? '∩ ' : ''

/** The parts one by one, for masks that a single tool cannot make. */
function MaskParts({
  layer,
  local,
  disabled,
  open,
}: Pick<MaskToolsProps, 'layer' | 'local' | 'disabled'> & { open: number | null }) {
  const [shown, setShown] = useState(() => isGroupOpen('Mask parts', false))
  const [adding, setAdding] = useState<Operation | null>(null)
  const { mask } = layer
  return (
    <div>
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => {
          setShown(!shown)
          rememberGroup('Mask parts', !shown)
        }}
        className="flex min-h-8 w-full items-center gap-1.5 text-left text-xs font-medium text-text-muted pointer-coarse:min-h-11"
      >
        <ChevronRightIcon
          className={`h-3.5 w-3.5 transition-transform ${shown ? 'rotate-90' : ''}`}
        />
        {t('Mask parts')}
        <span className="ml-auto tabular-nums">{mask.length || t('Whole photo')}</span>
      </button>
      {shown ? (
        <div className="space-y-2 pb-1">
          {mask.length ? (
            <ul aria-label={t('Mask parts')} className="space-y-1">
              {mask.map((part, at) => {
                const name = MASK_NAMES[part.type]
                return (
                  <li
                    key={at}
                    className={`flex items-center rounded-lg border ${open === at ? CHOSEN : 'border-border'}`}
                  >
                    <button
                      type="button"
                      aria-pressed={open === at}
                      onClick={() =>
                        local.selectTool(open === at ? null : { type: 'mask', part: at })
                      }
                      className="min-h-9 min-w-0 flex-1 truncate px-3 text-left text-xs font-semibold pointer-coarse:min-h-11"
                    >
                      {signOf(part.op, !at)}
                      {name}
                      {part.invert ? ` ${t('(inverted)')}` : ''}
                    </button>
                    <span className="wide-bar">
                      <button
                        type="button"
                        aria-label={t('Delete {name}', { name })}
                        title={t('Delete')}
                        disabled={disabled}
                        onClick={() => local.removePart(at)}
                        className="icon-button"
                      >
                        <LineIcon path={PATHS.bin} className="h-4 w-4" />
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : null}
          {mask.length < MAX_MASK_PARTS ? (
            <>
              {mask.length ? (
                <p className="text-caption text-text-muted">{t('Combine with another area')}</p>
              ) : null}
              <div
                role="group"
                aria-label={t('Change the mask')}
                className={`grid gap-2 ${mask.length ? 'grid-cols-3' : ''}`}
              >
                {(Object.keys(OPERATIONS) as Operation[])
                  .filter((op) => op === 'add' || mask.length)
                  .map((op) => (
                    <button
                      key={op}
                      type="button"
                      disabled={disabled}
                      aria-expanded={adding === op}
                      onClick={() => setAdding(adding === op ? null : op)}
                      className={`${BUTTON} ${adding === op ? CHOSEN : ''}`}
                    >
                      {mask.length ? OPERATIONS[op] : t('Add mask')}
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

/** What can be set for the part that is being changed. */
function PartOptions({
  part,
  at,
  local,
  disabled,
  onSlide,
  sliderEvents,
}: Pick<MaskToolsProps, 'local' | 'disabled' | 'sliderEvents'> & {
  part: MaskPart
  at: number
  onSlide: (change: Partial<MaskPart>) => void
}) {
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
  const erasing = part.type === 'brush' && local.erase
  return (
    <section
      aria-label={erasing ? t('Eraser') : MASK_NAMES[part.type]}
      className="space-y-2 rounded-lg border border-border bg-surface px-3 py-2"
    >
      <p className="text-caption text-text-muted">
        {erasing ? t('Takes away what was painted. Two fingers zoom.') : HINTS[part.type]}
      </p>
      {part.type === 'brush' ? (
        <BrushControls brush={local.brush} onChange={local.setBrush} withOpacity />
      ) : null}
      {part.type === 'image' ? (
        <>
          <SegmentedChoice
            label={t('Tapping')}
            name="tapping"
            options={[
              { value: 'add', label: t('Add to object') },
              { value: 'erase', label: t('Take away') },
            ]}
            value={local.erase ? 'erase' : 'add'}
            onChange={(value) => local.setErase(value === 'erase')}
          />
          <div role="group" aria-label={t('Size of the object')} className="grid grid-cols-2 gap-2">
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
              className="h-6 w-10 rounded border border-border"
              style={{
                background: `rgb(${part.color.map((value) => Math.round(value * 255)).join(' ')})`,
              }}
            />
            {t('Chosen color')}
          </div>
          {slider(t('Range'), part.tolerance, (tolerance) => ({ tolerance }), 0.07)}
          {slider(t('Soft edge'), part.feather, (feather) => ({ feather }), 0.06)}
        </>
      ) : null}
      <SwitchRow
        label={t('Invert')}
        checked={part.invert ?? false}
        disabled={disabled}
        onChange={(invert) => local.changePart(at, { ...part, invert })}
      />
    </section>
  )
}
