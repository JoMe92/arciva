import {
  createDefaultQuickFixState,
  quickFixStateToPayload,
  type QuickFixState,
} from './quickFixState'
import type { Look } from './lookSteps'
import { t } from '../../shared/i18n'

function look(
  id: string,
  name: string,
  category: string,
  edit: (state: QuickFixState) => void
): Look {
  const state = createDefaultQuickFixState()
  edit(state)
  return { id, name, category, adjustments: quickFixStateToPayload(state) }
}

const curve = (...points: [number, number][]) => points.map(([x, y]) => ({ x, y }))
const wheel = (hue: number, saturation: number, luminance = 0) => ({ hue, saturation, luminance })

/**
 * Photos keep the id, so do not change it. They have a copy of the values, so better values only
 * count for photos that get the look from now on.
 */
export const BUILT_IN_LOOKS: Look[] = [
  look('vivid', t('Vivid'), 'color', (state) => {
    state.exposure.contrast = 1.12
    state.detail.clarity = 0.15
    state.color.vibrance = 0.35
    state.color.saturation = 0.05
  }),
  look('warm', t('Warm'), 'color', (state) => {
    state.color.temperature = 0.22
    state.color.vibrance = 0.1
    state.exposure.shadows = 0.1
  }),
  look('cool', t('Cool'), 'color', (state) => {
    state.color.temperature = -0.2
    state.color.saturation = -0.08
    state.exposure.contrast = 1.06
  }),
  look('golden', t('Golden light'), 'color', (state) => {
    state.color.temperature = 0.18
    state.color.tint = 0.03
    state.colorGrading.highlights = wheel(42, 0.22)
    state.colorGrading.shadows = wheel(25, 0.1)
    state.exposure.highlights = -0.15
    state.exposure.shadows = 0.15
    state.color.vibrance = 0.15
  }),
  look('cinema', t('Cinema'), 'color', (state) => {
    state.curves.master = curve([0, 0.03], [0.25, 0.21], [0.75, 0.79], [1, 0.97])
    state.colorGrading.shadows = wheel(200, 0.28)
    state.colorGrading.highlights = wheel(35, 0.2)
    state.color.saturation = -0.08
  }),
  look('pastel', t('Pastel'), 'color', (state) => {
    state.exposure.contrast = 0.88
    state.exposure.shadows = 0.25
    state.exposure.brightness = 0.12
    state.color.saturation = -0.15
    state.curves.master = curve([0, 0.05], [1, 0.98])
  }),
  look('mono', t('Mono'), 'bw', (state) => {
    state.blackWhite.enabled = true
    state.exposure.contrast = 1.1
  }),
  look('mono-strong', t('Strong', undefined, 'look'), 'bw', (state) => {
    state.blackWhite.enabled = true
    state.curves.master = curve([0, 0], [0.25, 0.15], [0.75, 0.86], [1, 1])
    state.detail.clarity = 0.25
  }),
  look('mono-soft', t('Soft', undefined, 'look'), 'bw', (state) => {
    state.blackWhite = { ...state.blackWhite, enabled: true, red: 0.15, orange: 0.2, yellow: 0.1 }
    state.exposure.contrast = 0.9
    state.exposure.shadows = 0.2
    state.curves.master = curve([0, 0.04], [1, 0.97])
  }),
  look('mono-sky', t('Dark sky'), 'bw', (state) => {
    state.blackWhite = {
      ...state.blackWhite,
      enabled: true,
      red: 0.25,
      orange: 0.2,
      yellow: 0.1,
      aqua: -0.5,
      blue: -0.7,
    }
    state.exposure.contrast = 1.12
  }),
  look('sepia', t('Sepia'), 'bw', (state) => {
    state.blackWhite.enabled = true
    state.colorGrading.shadows = wheel(28, 0.22)
    state.colorGrading.midtones = wheel(34, 0.2)
    state.colorGrading.highlights = wheel(42, 0.14)
    state.exposure.contrast = 0.96
  }),
  look('film-portrait', t('Portrait film'), 'film', (state) => {
    state.curves.master = curve([0, 0.035], [0.25, 0.25], [0.5, 0.53], [0.75, 0.78], [1, 0.975])
    state.color.temperature = 0.08
    state.color.saturation = -0.08
    state.hsl.green = { hue: -0.12, saturation: -0.2, luminance: 0.05 }
    state.hsl.orange = { hue: 0, saturation: -0.05, luminance: 0.08 }
    state.colorGrading.shadows = wheel(190, 0.08)
    state.colorGrading.highlights = wheel(45, 0.08)
    state.grain = { ...state.grain, amount: 0.1, size: 'fine' }
  }),
  look('film-slide', t('Slide film', undefined, 'look'), 'film', (state) => {
    state.curves.master = curve([0, 0], [0.25, 0.2], [0.75, 0.81], [1, 1])
    state.color.saturation = 0.1
    state.color.vibrance = 0.2
    state.hsl.blue = { hue: 0.05, saturation: 0.1, luminance: -0.12 }
    state.hsl.green = { hue: 0.08, saturation: 0.1, luminance: -0.08 }
    state.grain = { ...state.grain, amount: 0.06, size: 'fine' }
  }),
  look('faded', t('Faded'), 'film', (state) => {
    state.curves.master = curve([0, 0.1], [0.25, 0.28], [0.75, 0.74], [1, 0.94])
    state.color.saturation = -0.25
    state.colorGrading.shadows = wheel(215, 0.1)
    state.colorGrading.highlights = wheel(48, 0.12)
    state.grain = { ...state.grain, amount: 0.15 }
  }),
  look('film-instant', t('Instant picture'), 'film', (state) => {
    state.curves.master = curve([0, 0.08], [0.5, 0.54], [1, 0.95])
    state.curves.blue = curve([0, 0.06], [1, 0.92])
    state.color.saturation = -0.12
    state.color.temperature = 0.06
    state.color.tint = -0.05
    state.vignette = { ...state.vignette, amount: -0.25 }
    state.grain = { ...state.grain, amount: 0.12 }
  }),
]
