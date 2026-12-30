import type {
  LayerPreset,
  LayerPresetSettings,
  NewLayerPreset,
} from '../../../shared/api/layerPresets'
import {
  createDefaultQuickFixState,
  createLayerLook,
  quickFixStateFromApi,
  quickFixStateToPayload,
  type QuickFixState,
} from '../quickFixState'
import { DEFAULT_STATE } from '../edits/defaults'
import { lookOf } from '../edits/layers'
import { brushRadius, brushSize, type BrushSettings } from './brush'
import {
  createMaskPart,
  freeName,
  isDrawn,
  isDrawnPart,
  isUnused,
  newId,
  plainName,
  type LayerStart,
} from './layerState'
import type { Layer, LayerLook, LumaMask, MaskPart, MaskType } from './types'
import { isServerOld } from '../../../shared/api/oldServer'
import { t } from '../../../shared/i18n'

/** What one layer of a template begins with. */
export type TemplateLayer = {
  /** Which template a layer is from. Under it, the device also remembers the brush. */
  preset: string
  name: string
  opacity: number
  look: LayerLook
  /** How the user says where it applies. */
  start: LayerStart
  /** What is in the mask besides what is still to be painted, found or drawn. */
  mask: MaskPart[]
  brush?: BrushSettings
  /** How soft the edge of the circle is that the user draws. */
  feather?: number
}

export type LayerTemplate = {
  key: string
  name: string
  hint: string
  /** What to do once it is there, in one line. */
  next: string
  /** Where the small picture shows its effect. Without it, a picture would show nothing. */
  picture?: 'halves' | 'top' | 'middle' | 'around' | 'all'
  /** The lowest first. The last one is chosen. */
  layers: TemplateLayer[]
}

export const DODGE = 'dodge'
export const BURN = 'burn'
/** Whether a layer is one half of Dodge & Burn. */
export const isTone = (layer: { preset?: string } | null | undefined) =>
  layer?.preset === DODGE || layer?.preset === BURN

/** Both halves have one brush, so that changing between them does not change it. */
export const brushKey = (preset: string | undefined) => (preset === BURN ? DODGE : (preset ?? ''))

const look = (edit: (state: LayerLook) => void): LayerLook => {
  const state = createLayerLook()
  edit(state)
  return state
}

/** A new part of the mask that only limits the others. */
const only = (part: MaskPart): MaskPart => ({ ...part, op: 'intersect' })
const range = (min: number, max: number, feather: number): LumaMask => ({
  type: 'luma',
  min,
  max,
  feather,
})

/** The tones to which Dodge & Burn can be limited. */
export type Tones = 'all' | 'shadows' | 'midtones' | 'highlights'
const TONE_RANGES: Record<Exclude<Tones, 'all'>, LumaMask> = {
  shadows: range(0, 0.25, 0.25),
  midtones: range(0.35, 0.6, 0.2),
  highlights: range(0.7, 1, 0.25),
}

/** Limits the light that was painted to a part of the tones. */
export const isToneLimit = (part: MaskPart): part is LumaMask =>
  part.type === 'luma' && part.op === 'intersect' && !part.invert

/** Null if the user has made another limit. */
export function tonesOf(mask: MaskPart[]): Tones | null {
  // Many strokes fill more than one brush area.
  const [limit, ...rest] = mask.filter(({ type }) => type !== 'brush')
  if (!limit) return 'all'
  if (rest.length || limit !== mask.at(-1) || !isToneLimit(limit)) return null
  const same = (tones: LumaMask) =>
    tones.min === limit.min && tones.max === limit.max && tones.feather === limit.feather
  return (
    (Object.keys(TONE_RANGES) as Exclude<Tones, 'all'>[]).find((key) => same(TONE_RANGES[key])) ??
    null
  )
}

/** Keeps what was painted, and every other area. */
export const withTones = (mask: MaskPart[], tones: Tones): MaskPart[] => [
  ...mask.filter((part) => !isToneLimit(part)),
  ...(tones === 'all' ? [] : [only(TONE_RANGES[tones])]),
]

const soft: BrushSettings = { size: 0.7, softness: 1, opacity: 0.15 }
const tone = (preset: string, name: string, exposure: number): TemplateLayer => ({
  preset,
  name,
  opacity: 1,
  look: look((state) => void (state.exposure.exposure = exposure)),
  start: 'brush',
  mask: [],
  brush: soft,
})

/** A template with one layer that has its name. */
const single = (
  { key, name, ...rest }: Omit<LayerTemplate, 'layers'>,
  layer: Partial<TemplateLayer> & Pick<TemplateLayer, 'look' | 'start'>
): LayerTemplate => ({
  key,
  name,
  ...rest,
  layers: [{ preset: key, name, opacity: 1, mask: [], ...layer }],
})

/**
 * None of them changes the photo before the user has painted, drawn or tapped something. Their
 * values are weak: one should see the photo and not the template, and more is one slider away.
 */
export const LAYER_TEMPLATES: LayerTemplate[] = [
  {
    key: 'dodge-burn',
    name: t('Dodge & Burn'),
    hint: t('Lighten and darken with the brush'),
    next: t('Paint softly. Every stroke adds a little.'),
    picture: 'halves',
    layers: [tone(BURN, t('Darken'), -0.5), tone(DODGE, t('Lighten'), 0.5)],
  },
  single(
    {
      key: 'sky',
      name: t('Darken the sky'),
      hint: t('With a gradient'),
      next: t('Drag from the top of the sky to where it ends.'),
      picture: 'top',
    },
    {
      start: 'linear',
      look: look((state) => {
        state.exposure.exposure = -0.25
        state.detail.dehaze = 0.1
        state.color.vibrance = 0.15
      }),
    }
  ),
  single(
    {
      key: 'face',
      name: t('Brighten a face'),
      hint: t('With a circle'),
      next: t('Drag from the middle of the face outwards.'),
      picture: 'middle',
    },
    {
      start: 'radial',
      look: look((state) => {
        state.exposure.exposure = 0.2
        state.exposure.shadows = 0.1
      }),
      feather: 0.8,
    }
  ),
  single(
    {
      key: 'skin',
      name: t('Softer skin'),
      hint: t('With the brush'),
      next: t('Paint over the skin, and leave out eyes and lips.'),
    },
    {
      start: 'brush',
      look: look((state) => {
        state.detail.texture = -0.35
        state.detail.clarity = -0.1
      }),
      brush: { size: 0.6, softness: 1, opacity: 0.5 },
    }
  ),
  single(
    {
      key: 'eyes',
      name: t('Clearer eyes'),
      hint: t('With a small brush'),
      next: t('Paint over the colored part of the eyes.'),
    },
    {
      start: 'brush',
      look: look((state) => {
        state.exposure.exposure = 0.2
        state.detail.clarity = 0.2
        state.color.saturation = 0.08
      }),
      brush: { size: 0.3, softness: 0.8, opacity: 0.6 },
    }
  ),
  single(
    {
      key: 'highlights',
      name: t('Bring back highlights'),
      hint: t('Only where it is bright'),
      next: t('Paint roughly over the bright places. The dark ones stay.'),
      picture: 'all',
    },
    {
      start: 'brush',
      look: look((state) => {
        // More would turn a bright sky gray. Dehaze gives it back the contrast this takes.
        state.exposure.highlights = -0.1
        state.detail.dehaze = 0.1
        state.detail.clarity = 0.2
      }),
      mask: [only(range(0.6, 1, 0.35))],
      brush: { size: 0.8, softness: 1, opacity: 0.5 },
    }
  ),
  single(
    {
      key: 'background',
      name: t('Mute the background'),
      hint: t('All but an object'),
      next: t('Tap the object that keeps its colors.'),
      picture: 'around',
    },
    { start: 'background', look: look((state) => void (state.color.saturation = -0.35)) }
  ),
]

/** Effects work at once, independently of the templates that wait for a gesture. */
const effect = (
  key: string,
  name: string,
  hint: string,
  opacity: number,
  edit: (state: LayerLook) => void
) =>
  single(
    { key, name, hint, next: '', picture: 'all' },
    { start: 'whole', opacity, look: look(edit) }
  )

export const PHOTO_EFFECTS = [
  effect('orton', t('Orton glow'), t('Soft light over sharp details'), 0.3, (state) => {
    // At -1 clarity the layer is the local blur. Opacity mixes it with the sharp photo below.
    state.detail.clarity = -1
    state.exposure.exposure = 0.4
    state.exposure.contrast = 1.18
  }),
  effect('golden-hour', t('Golden hour'), t('Warm highlights and soft shadows'), 0.55, (state) => {
    state.color.temperature = 0.18
    state.colorGrading.highlights = { hue: 42, saturation: 0.32, luminance: 0.06 }
    state.exposure.shadows = 0.15
    state.exposure.highlights = -0.12
  }),
  effect('matte', t('Matte film'), t('Lifted blacks and muted colors'), 0.65, (state) => {
    state.levels.master.outBlack = 0.12
    state.levels.master.outWhite = 0.96
    state.color.saturation = -0.18
  }),
  effect(
    'bleach-bypass',
    t('Bleach bypass'),
    t('Strong contrast and pale colors'),
    0.5,
    (state) => {
      state.exposure.contrast = 1.3
      state.color.saturation = -0.7
      state.detail.clarity = 0.25
    }
  ),
]

/** Show portable layers at their actual strength. A brush or object has no place yet. */
export function templatePreview(saved: QuickFixState, layers: TemplateLayer[]): QuickFixState {
  const below = saved.layers.filter(
    (layer) => layer.enabled && layer.opacity > 0 && !isDrawn(layer)
  )
  const added = layers.map(({ name, look, opacity, mask }, at): Layer => ({
    id: `template-${at}`,
    name,
    look,
    opacity,
    mask,
    enabled: true,
  }))
  return { ...saved, layers: [...below, ...added] }
}

const builtInLayer = (preset: string | undefined) =>
  LAYER_TEMPLATES.flatMap(({ layers }) => layers).find((layer) => layer.preset === preset)
export const firstBrushOf = (preset: string | undefined) => builtInLayer(preset)?.brush
export const firstFeatherOf = (preset: string | undefined) => builtInLayer(preset)?.feather

/** What to do next with a layer from a template that comes with Arciva. */
export const nextStepOf = (preset: string | undefined) =>
  LAYER_TEMPLATES.find(({ layers }) => layers.some((layer) => layer.preset === preset))?.next

/** One that applies nowhere until its tool was used, but for ranges and places that were saved. */
function maskOf({ start, mask }: TemplateLayer, builtIn: boolean): MaskPart[] {
  const waits = start === 'brush' || start === 'object' || start === 'background' || builtIn
  if (start === 'whole') return mask
  return waits ? [createMaskPart('brush'), ...mask] : mask
}

/** The layers of a template for this photo, the lowest first. */
export function layersFrom(template: LayerTemplate, layers: Layer[]): Layer[] {
  const builtIn = LAYER_TEMPLATES.includes(template)
  const made: Layer[] = []
  for (const layer of template.layers)
    made.push({
      id: newId(),
      name: freeName(layer.name, [...layers, ...made]),
      enabled: true,
      opacity: layer.opacity,
      look: layer.look,
      mask: maskOf(layer, builtIn),
      // It changes nothing in the photo, and an older server does not know it.
      ...(!isServerOld() && { preset: layer.preset }),
    })
  return made
}

/** The part that was drawn or found takes the place of the one that has waited for it. */
export const withFirstPart = (mask: MaskPart[], part: MaskPart): MaskPart[] =>
  isUnused(mask[0]) ? [part, ...mask.slice(1)] : [part, ...mask]

/** Whether the mask still waits for the first thing that the user does on the photo. */
export const isWaiting = (mask: MaskPart[]) =>
  isUnused(mask[0]) && mask.slice(1).every(({ op }) => op === 'intersect' || op === 'subtract')

const STARTS: Record<MaskType, LayerStart> = {
  brush: 'brush',
  linear: 'linear',
  radial: 'radial',
  luma: 'luma',
  color: 'color',
  image: 'object',
}

function settingsOf(layer: Layer, brush: BrushSettings | null): LayerPresetSettings {
  const [first] = layer.mask
  const start = !first
    ? 'whole'
    : first.type === 'image' && first.invert
      ? 'background'
      : STARTS[first.type]
  return {
    opacity: layer.opacity,
    adjustments: quickFixStateToPayload({ ...DEFAULT_STATE, ...layer.look }) ?? {},
    start,
    mask: layer.mask.filter((part) => !isDrawnPart(part)),
    ...(start === 'brush' &&
      brush && {
        brush: {
          size: brushRadius(brush.size),
          hardness: 1 - brush.softness,
          flow: brush.opacity,
        },
      }),
  }
}

/** What the server saves. Painted parts and found objects belong to this photo and stay here. */
export function templateToSave(
  name: string,
  layers: Layer[],
  brushOf: (preset: string | undefined) => BrushSettings | null
): NewLayerPreset {
  const all = layers.map((layer) => ({
    name: plainName(layer.name) || t('Layer'),
    ...settingsOf(layer, brushOf(layer.preset)),
  }))
  const plain = plainName(name)
  if (all.length > 1) return { name: plain, group: all }
  return { ...all[0], name: plain }
}

/** Templates of the user, as the server has saved them. */
export function templateFrom(preset: LayerPreset): LayerTemplate {
  const { group, id, name } = preset
  const layers = (group?.length ? group : [preset]).map((layer) => {
    const state: QuickFixState =
      quickFixStateFromApi(layer.adjustments) ?? createDefaultQuickFixState()
    return {
      preset: id,
      name: layer.name,
      opacity: layer.opacity,
      look: lookOf(state),
      start: layer.start,
      mask: (layer.mask ?? []) as MaskPart[],
      brush: layer.brush
        ? {
            size: brushSize(layer.brush.size),
            softness: 1 - layer.brush.hardness,
            opacity: layer.brush.flow,
          }
        : undefined,
    }
  })
  return {
    key: id,
    name,
    hint: layers.length > 1 ? t('{length} layers', { length: layers.length }) : '',
    next: '',
    picture: 'all',
    layers,
  }
}
