import React, { useEffect, useRef, useState } from 'react'
import Popover from '../../../components/Popover'
import SegmentedChoice from '../../../components/SegmentedChoice'
import SwitchRow from '../../../components/SwitchRow'
import ViewSegments from '../../../components/ViewSegments'
import { formatPercent } from '../../../shared/format'
import { BRUSH_KEYS } from '../../../shared/shortcuts'
import { brushRadius } from '../layers/brush'
import { hintOf } from '../layers/hints'
import { MASK_NAMES, partFor, partOfTool, placeForPart, withPartAt } from '../layers/layerState'
import { MASK_COLORS, MASK_VIEWS } from '../layers/maskDisplay'
import {
  DODGE,
  firstFeatherOf,
  isTone,
  PHOTO_EFFECTS,
  tonesOf,
  type Tones,
} from '../layers/templates'
import type { Layer, MaskPart, MaskType } from '../layers/types'
import type { LocalEdits } from '../layers/useLocalEdits'
import { createLayerLook, type QuickFixState } from '../quickFixState'
import { LineIcon, MASK_PATHS, PATHS } from './maskIcons'
import { SliderControl, type SliderControlProps, type SliderEvents } from './QuickFixSlider'
import { t } from '../../../shared/i18n'

const TOOLS: MaskType[] = ['brush', 'image', 'linear', 'radial', 'luma', 'color']
const toolsFor = (local: LocalEdits) =>
  local.source?.onPhone ? TOOLS.filter((type) => type !== 'image') : TOOLS
const BUTTON = 'btn btn--secondary btn--compact min-w-0'

type MaskToolsProps = {
  layer: Layer
  local: LocalEdits
  disabled: boolean
  /** On a phone, "More" opens in its place, as nothing hangs below a button there. */
  compact: boolean
  /** For sliders: shows the change, and saves it once the slider rests. */
  onSlide: (change: (layer: Layer) => Layer) => void
  sliderEvents: SliderEvents
}

/**
 * What makes the mask of the chosen layer. All of it has the same height with every tool, so that
 * nothing below moves: a line of tools, a line for how they work, three lines for what the chosen
 * one can, and apart from them the opacity of the layer. Everything else is under "More".
 */
function MaskTools(props: MaskToolsProps) {
  const { layer, local, disabled, compact, onSlide, sliderEvents } = props
  const [moreShown, setMoreShown] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  // On a phone, it is below what can be seen.
  useEffect(() => {
    const more = moreRef.current
    const panel = more?.closest('.overflow-y-auto')
    // Only the panel: `scrollIntoView` would also move the page, and the photo out of sight.
    if (moreShown && more && panel)
      panel.scrollTop += more.getBoundingClientRect().top - panel.getBoundingClientRect().top
  }, [moreShown])
  const tool = local.tool?.type === 'mask' ? local.tool : null
  const at = tool?.part ?? null
  // With the values of a slider that is moving.
  const part = tool ? partOfTool(layer.mask, tool) : undefined
  const active =
    local.tool?.type === 'object'
      ? 'image'
      : local.tool?.type === 'place'
        ? local.tool.shape
        : part?.type
  const all = part ? slidersOf(part, layer, local, disabled, sliderEvents, changePart) : []
  // Light is painted in many weak strokes, so there their strength stands above all others.
  const sliders = part?.type === 'brush' && isTone(layer) ? all.slice(0, 2) : all
  const color = MASK_COLORS.find(({ value }) => value === local.display.color)!.rgb

  function changePart(change: Partial<MaskPart>) {
    if (!tool || !part) return
    // Without a color, its range says nothing yet.
    if (part === tool.draft && part.type === 'color')
      return local.changeDraft({ ...part, ...change } as MaskPart)
    onSlide((prev) => {
      const next = { ...(partOfTool(prev.mask, tool) ?? part), ...change } as MaskPart
      return { ...prev, mask: withPartAt(prev.mask, tool.part, next) }
    })
  }
  // It would lie on the photo, which most of what is chosen in it needs next.
  const more = (close?: () => void) => <More {...{ layer, local, disabled, at }} onDone={close} />
  return (
    <div className="mask-tools space-y-1.5">
      {isTone(layer) ? <ToneChoice {...{ layer, local, disabled }} /> : null}
      <div role="group" aria-label={t('Mask tools')} className="flex flex-wrap justify-between">
        {toolsFor(local).map((type) => (
          <button
            key={type}
            type="button"
            data-mask-tool={type}
            // The brush says on the photo what is in its way.
            disabled={
              disabled ||
              (type !== 'brush' && !partFor(layer.mask, type, type !== 'image' && local.erase))
            }
            aria-pressed={active === type}
            aria-keyshortcuts={type === 'brush' ? 'B' : undefined}
            onClick={() => (active === type ? local.selectTool(null) : local.startMask(type))}
            className="tool-button flex-auto"
          >
            <LineIcon path={MASK_PATHS[type]} />
            {MASK_NAMES[type]}
          </button>
        ))}
      </div>
      {/* Longer words, as in German, need a second line in a narrow panel. */}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="mask-does">
          {/* It keeps its room for the sentence, so that nothing below moves. */}
          <div style={active === 'image' ? { visibility: 'hidden' } : undefined}>
            <ViewSegments
              label={t('What the tools do')}
              options={[
                { value: 'add', label: t('Add') },
                { value: 'remove', label: t('Remove') },
              ]}
              value={local.erase ? 'remove' : 'add'}
              onChange={(value) => local.setRemoving(value === 'remove')}
            />
          </div>
          {active === 'image' ? <p>{t('A tap adds, or takes away what is covered.')}</p> : null}
        </div>
        <div className="flex flex-auto items-center justify-between gap-1">
          <button
            type="button"
            disabled={!layer.mask.length}
            aria-pressed={local.showMask}
            aria-keyshortcuts="M"
            title={t('Covers the photo in a color where the layer applies (M)')}
            onClick={() => local.toggleMask(!local.showMask)}
            className="btn btn--plain btn--compact px-2"
          >
            <span
              aria-hidden="true"
              className="h-3 w-3 flex-shrink-0 rounded-full border-2"
              style={{
                borderColor: `rgb(${color.join(' ')})`,
                background: local.showMask ? `rgb(${color.join(' ')})` : undefined,
              }}
            />
            {t('Show mask')}
          </button>
          {compact ? (
            <button
              type="button"
              aria-expanded={moreShown}
              onClick={() => setMoreShown(!moreShown)}
              className="btn btn--plain btn--compact px-2 aria-expanded:bg-surface-muted"
            >
              {t('More')}
            </button>
          ) : (
            <Popover
              label={t('More for the mask')}
              name={t('More for the mask')}
              button={t('More')}
              className="btn btn--plain btn--compact px-2"
            >
              {more}
            </Popover>
          )}
        </div>
      </div>
      <div className={`layer-controls ${isTone(layer) ? 'layer-controls--tones' : ''}`}>
        {part?.type === 'image' ? <ObjectReach {...{ local, disabled }} /> : null}
        {sliders.map((slider) => (
          <SliderControl key={slider.label} inline {...slider} />
        ))}
        {part?.type === 'color' ? (
          <span className="slider-line">
            <span className="whitespace-nowrap">{t('Chosen color')}</span>
            <span
              className="h-4 w-10 rounded border border-border-strong"
              style={{
                background: `rgb(${part.color.map((value) => Math.round(value * 255)).join(' ')})`,
              }}
            />
          </span>
        ) : null}
        <Hint {...{ layer, local, part }} />
        <div className="layer-controls__last">
          <LayerOpacity inline {...{ layer, disabled, onSlide, sliderEvents }} />
        </div>
      </div>
      {compact && moreShown ? (
        <div ref={moreRef} className="pt-2">
          {more()}
        </div>
      ) : null}
    </div>
  )
}

export function LayerOpacity({
  inline = false,
  layer,
  disabled,
  onSlide,
  sliderEvents,
}: Pick<MaskToolsProps, 'layer' | 'disabled' | 'onSlide' | 'sliderEvents'> & { inline?: boolean }) {
  const effect = PHOTO_EFFECTS.find(({ key }) => key === layer.preset)
  return (
    <SliderControl
      inline={inline}
      label={t('Opacity of the layer')}
      value={layer.opacity}
      min={0}
      max={1}
      initial={effect?.layers[0].opacity ?? 1}
      format={(value) => formatPercent(value)}
      disabled={disabled}
      onChange={(opacity) => onSlide((prev) => ({ ...prev, opacity }))}
      {...sliderEvents}
    />
  )
}

const TONES: { value: Tones; label: string }[] = [
  { value: 'all', label: t('All') },
  { value: 'shadows', label: t('Shadows') },
  { value: 'midtones', label: t('Midtones') },
  { value: 'highlights', label: t('Highlights') },
]

/** Dodge & Burn: which half is painted, and in which tones of the photo it counts. */
function ToneChoice({
  layer,
  local,
  disabled,
}: Pick<MaskToolsProps, 'layer' | 'local' | 'disabled'>) {
  const tones = tonesOf(layer.mask)
  return (
    <>
      <div className="tone-choice" title={t('Change between both (O)')}>
        <ViewSegments
          label={t('What the brush does with the light')}
          options={[
            { value: 'lighten', label: t('Lighten') },
            { value: 'darken', label: t('Darken') },
          ]}
          value={layer.preset === DODGE ? 'lighten' : 'darken'}
          onChange={(value) => {
            if ((value === 'lighten') !== (layer.preset === DODGE)) local.swapTone()
          }}
        />
      </div>
      {/* The other sliders are below what a phone shows at first. */}
      <SliderControl inline {...strengthOf(local, disabled || local.part?.type !== 'brush')} />
      <div className="tone-choice">
        <ViewSegments
          label={t('Tones that change')}
          options={TONES}
          value={tones ?? ('' as Tones)}
          onChange={local.setTones}
        />
      </div>
    </>
  )
}

/** What a tool without sliders of its own needs to be told, or what to do without a tool. */
function Hint({
  layer,
  local,
  part,
}: Pick<MaskToolsProps, 'layer' | 'local'> & { part: MaskPart | undefined }) {
  const text = (() => {
    // The photo says it already.
    if (local.tool?.type === 'object' || hintOf(local)) return null
    switch (part?.type) {
      case 'linear':
        return t('Drag the handles on the photo. The first one marks full strength.')
      case 'radial':
        return t('Drag the handles on the photo.')
      case undefined:
        if (local.erase) return t('Choose the tool that takes away.')
        return layer.mask.length
          ? t('Choose a tool to change the mask.')
          : t('This layer edits the whole photo. A tool limits it to a part.')
      default:
        return null
    }
  })()
  return text ? <p className="line-clamp-2 text-caption text-text-muted">{text}</p> : null
}

/** How much of the object the last tap has meant. */
function ObjectReach({ local, disabled }: Pick<MaskToolsProps, 'local' | 'disabled'>) {
  if (!local.reach) return null
  return (
    <div role="group" aria-label={t('Size of the object')} className="grid grid-cols-2 gap-2">
      {(['part', 'whole'] as const).map((reach) => (
        <button
          key={reach}
          type="button"
          disabled={disabled || local.working}
          aria-pressed={local.reach === reach}
          onClick={() => local.setReach(reach)}
          className={`${BUTTON} px-2`}
        >
          <span className="truncate">
            {reach === 'part' ? t('Only this part') : t('The whole object')}
          </span>
        </button>
      ))}
    </div>
  )
}

/** Adding and taking away have a strength of their own. */
const strengthOf = (
  { brush, firstBrush, setBrush }: LocalEdits,
  disabled: boolean
): SliderControlProps => ({
  ...{ label: t('Strength'), min: 0, max: 1, disabled },
  value: brush.opacity,
  initial: firstBrush.opacity,
  onChange: (opacity) => setBrush({ ...brush, opacity }),
})

/** The sliders of a part, at most three. */
function slidersOf(
  part: MaskPart,
  { preset }: Layer,
  local: LocalEdits,
  disabled: boolean,
  sliderEvents: SliderEvents,
  change: (change: Partial<MaskPart>) => void
): SliderControlProps[] {
  const ofPart = (
    label: string,
    value: number,
    changed: (value: number) => Partial<MaskPart>,
    initial: number
  ): SliderControlProps => ({
    ...sliderEvents,
    ...{ label, value, min: 0, max: 1, initial, disabled },
    onChange: (next) => change(changed(next)),
  })
  const soft = (feather: number, initial: number) =>
    ofPart(t('Soft edge'), feather, (next) => ({ feather: next }), initial)
  switch (part.type) {
    case 'brush': {
      const { brush, firstBrush, setBrush } = local
      const common = { min: 0, max: 1, disabled }
      return [
        {
          ...common,
          label: t('Size'),
          shortcuts: BRUSH_KEYS.size,
          value: brush.size,
          initial: firstBrush.size,
          format: (size) => formatPercent(2 * brushRadius(size), 1),
          onChange: (size) => setBrush({ ...brush, size }),
        },
        {
          ...common,
          label: t('Soft edge'),
          shortcuts: BRUSH_KEYS.softness,
          value: brush.softness,
          initial: firstBrush.softness,
          onChange: (softness) => setBrush({ ...brush, softness }),
        },
        strengthOf(local, disabled),
      ]
    }
    case 'radial':
      return [soft(part.feather, firstFeatherOf(preset) ?? 0.5)]
    case 'luma':
      return [
        ofPart(t('From'), part.min, (min) => ({ min, max: Math.max(min, part.max) }), 0),
        ofPart(t('To'), part.max, (max) => ({ max, min: Math.min(max, part.min) }), 1),
        soft(part.feather, 0.2),
      ]
    case 'color':
      return [
        ofPart(t('Range'), part.tolerance, (tolerance) => ({ tolerance }), 0.07),
        soft(part.feather, 0.06),
      ]
    default:
      return []
  }
}

/** What an area does to those before it, in words. */
function nameOf({ type, op, invert }: MaskPart, first: boolean) {
  const area = MASK_NAMES[type]
  const name =
    op === 'subtract'
      ? t('Without: {area}', { area })
      : op === 'intersect' && !first
        ? t('Only where: {area}', { area })
        : area
  return invert ? `${name} ${t('(inverted)')}` : name
}

/** What is needed now and then: the areas one by one, and how the mask is shown. */
function More({
  layer,
  local,
  disabled,
  at,
  onDone,
}: Pick<MaskToolsProps, 'layer' | 'local' | 'disabled'> & {
  at: number | null
  onDone?: () => void
}) {
  const { mask } = layer
  // One that is only tried is not in the mask.
  const known = at === null ? undefined : mask[at]
  const part = known?.type === local.part?.type ? known : undefined
  return (
    <div className="space-y-4">
      {part && at !== null ? (
        <section aria-label={MASK_NAMES[part.type]}>
          <SwitchRow
            label={t('Invert this area')}
            checked={part.invert ?? false}
            disabled={disabled}
            onChange={(invert) => local.changePart(at, { ...part, invert })}
          />
          {/* The tool itself goes on with this one. The brush needs no other, and an object gets
              it by itself. */}
          {part.type !== 'brush' && part.type !== 'image' && placeForPart(mask) ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                local.addPart(part.type, part.op)
                onDone?.()
              }}
              className={`${BUTTON} w-full`}
            >
              <span className="truncate">{t('Another area of this kind')}</span>
            </button>
          ) : null}
        </section>
      ) : null}
      {mask.length ? (
        <section className="space-y-1">
          <p className="field-label">{t('Areas of the mask')}</p>
          <ul aria-label={t('Areas of the mask')} className="space-y-1">
            {mask.map((entry, index) => {
              const name = MASK_NAMES[entry.type]
              return (
                <li
                  key={index}
                  className={`flex items-center rounded-lg border ${at === index ? 'border-text bg-surface-muted' : 'border-border'}`}
                >
                  <button
                    type="button"
                    aria-pressed={at === index}
                    onClick={() => {
                      local.selectTool(at === index ? null : { type: 'mask', part: index })
                      onDone?.()
                    }}
                    className="min-h-9 min-w-0 flex-1 truncate px-3 text-left text-xs font-semibold pointer-coarse:min-h-11"
                  >
                    {nameOf(entry, !index)}
                  </button>
                  <span className="wide-bar">
                    <button
                      type="button"
                      aria-label={t('Delete {name}', { name })}
                      title={t('Delete')}
                      disabled={disabled}
                      onClick={() => local.removePart(index)}
                      className="icon-button icon-button--plain"
                    >
                      <LineIcon path={PATHS.bin} className="h-4 w-4" />
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      {mask.length && placeForPart(mask) ? (
        <NewArea
          local={local}
          label={t('Only where another area is as well')}
          disabled={disabled}
          onChoose={(type) => {
            local.addPart(type, 'intersect')
            onDone?.()
          }}
        />
      ) : null}
      <SegmentedChoice
        labelled
        label={t('When to show the mask')}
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
  )
}

function NewArea({
  local,
  label,
  disabled,
  onChoose,
}: {
  label: string
  disabled: boolean
  local: LocalEdits
  onChoose: (type: MaskType) => void
}) {
  return (
    <section className="space-y-1">
      <p className="field-label">{label}</p>
      <div role="group" aria-label={label} className="grid grid-cols-3 gap-2">
        {toolsFor(local).map((type) => (
          <button
            key={type}
            type="button"
            disabled={disabled}
            onClick={() => onChoose(type)}
            className={`${BUTTON} px-2`}
          >
            <span className="truncate">{MASK_NAMES[type]}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/** For the tools as long as the object is searched that the layer will cover. */
const NO_LAYER: Layer = {
  ...{ id: '', name: '', enabled: true, opacity: 1, mask: [] },
  look: createLayerLook(),
}

/** The tools for the mask of the chosen layer, or for the object that becomes a new one. */
export function LayerMask({
  state,
  local,
  onSlide,
  ...rest
}: Omit<MaskToolsProps, 'layer' | 'onSlide'> & {
  /** With the values of a slider that is moving. */
  state: Pick<QuickFixState, 'layers'>
  onSlide: (updater: (prev: QuickFixState) => QuickFixState) => void
}) {
  const layer = state.layers.find(({ id }) => id === local.layer?.id)
  // The photo says that it is being found. The tools are there already, so nothing jumps then.
  if (!layer && local.working && local.tool?.type === 'object')
    return (
      <fieldset disabled className="min-w-0">
        <MaskTools {...rest} {...{ local }} layer={NO_LAYER} disabled onSlide={() => undefined} />
      </fieldset>
    )
  if (!layer) return <FindObject local={local} />
  return (
    <MaskTools
      key={layer.id}
      {...{ layer, local }}
      {...rest}
      onSlide={(change) =>
        onSlide((prev) => ({
          ...prev,
          layers: prev.layers.map((entry) => (entry.id === layer.id ? change(entry) : entry)),
        }))
      }
    />
  )
}

/** In the place of the tools as long as there is no layer to use them on. The photo says what to do. */
function FindObject({ local }: { local: LocalEdits }) {
  if (local.tool?.type !== 'object') return null
  return (
    <div className="layer-tools-placeholder">
      <button type="button" onClick={() => local.selectTool(null)} className={BUTTON}>
        {t('Cancel')}
      </button>
    </div>
  )
}
