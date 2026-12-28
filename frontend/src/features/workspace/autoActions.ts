import type { SuggestedAdjustments } from '../../shared/api/assets'
import {
  areQuickFixStatesEqual,
  createDefaultQuickFixState,
  isQuickFixGroupDefault,
  type QuickFixState,
} from './quickFixState'
import { t } from '../../shared/i18n'

export type QuickFixAction = 'auto_exposure' | 'auto_white_balance' | 'auto_crop' | 'all'

export const AUTO_ACTIONS: { key: QuickFixAction; label: string }[] = [
  { key: 'auto_exposure', label: t('Exposure') },
  { key: 'auto_white_balance', label: t('White balance') },
  { key: 'auto_crop', label: t('Straighten') },
  { key: 'all', label: t('All corrections') },
]

/** Whether nobody has chosen a part, an angle or a shape. */
export const isUncropped = (state: QuickFixState) => isQuickFixGroupDefault(state, 'crop')

/** Takes over the suggestions that were asked for. The other edits stay. */
export function withSuggestion(
  state: QuickFixState,
  { exposure, color, crop }: SuggestedAdjustments,
  action: QuickFixAction
): QuickFixState {
  const wants = (key: QuickFixAction) => action === key || action === 'all'
  const next = { ...state }
  if (exposure && wants('auto_exposure'))
    next.exposure = { ...createDefaultQuickFixState().exposure, ...exposure }
  if (color && wants('auto_white_balance')) next.color = { ...state.color, ...color }
  // Whoever asks for the crop itself wants a new one. Among all corrections, an own crop stays.
  // `withAnalysis` treats scans of film the same way.
  if (crop && (action === 'auto_crop' || (wants('auto_crop') && isUncropped(state)))) {
    next.crop = { ...crop, aspectRatio: null }
  }
  return next
}

/** The parts that differ, in words. */
export function correctedParts(before: QuickFixState, after: QuickFixState): string[] {
  const parts = [
    ['exposure', t('exposure')],
    ['color', t('white balance')],
    ['crop', t('horizon')],
  ] as const
  return parts
    .filter(([group]) => !areQuickFixStatesEqual({ ...before, [group]: after[group] }, before))
    .map(([, name]) => name)
}
