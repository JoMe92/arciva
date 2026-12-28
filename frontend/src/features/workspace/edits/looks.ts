import { t } from '../../../shared/i18n'
import { sanitizeNumber } from './values'

/** What a look brings along besides the values of the sliders: a table. */

/** A table that gives each of the finished colors another one. */
export type QuickFixLutState = { content: string; name: string; intensity: number }

export const lutToPayload = (state: QuickFixLutState | null) =>
  state ? { lut: { externalId: state.content, name: state.name, intensity: state.intensity } } : {}

export const lutFromPayload = (payload: any): QuickFixLutState | null =>
  typeof payload?.externalId === 'string'
    ? {
        content: payload.externalId,
        name: typeof payload.name === 'string' ? payload.name : t('Lookup table'),
        intensity: sanitizeNumber(payload.intensity, 1),
      }
    : null
