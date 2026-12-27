import { useContext, type ReactNode } from 'react'
import SegmentedChoice from '../../../../components/SegmentedChoice'
import { t } from '../../../../shared/i18n'
import {
  colorsChangeGrays,
  focusLayer,
  isQuickFixGroupDefault,
  showInBlackWhite,
  unfocusLayer,
} from '../../quickFixState'
import { useEditPanel } from '../editContext'
import { isGrayProfile } from '../grayProfiles'
import { profileTitle } from '../ProfileTool'
import { ShownGroupsContext } from '../QuickFixGroup'

/** Why there are no colors left to change or to mix, or null if there are. */
export function useWithoutColors(): 'film' | 'profile' | 'photo' | null {
  const { saved, photo, onLayer } = useEditPanel()
  if (saved.film?.kind === 'bw') return 'film'
  if (photo?.type === 'RAW' && !photo.onPhone && isGrayProfile(saved.profile)) return 'profile'
  // Toning gives a photo colors again, and a layer can change those.
  const toned = !(['colorGrading', 'splitToning'] as const).every((group) =>
    isQuickFixGroupDefault(saved, group)
  )
  return onLayer && saved.blackWhite.enabled && !toned ? 'photo' : null
}

function Note({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-footnote text-text-muted">{children}</p>
      {action}
    </div>
  )
}

/** Whether the photo has colors comes before all that changes them, so it is the first choice. */
export function ColorOrGray() {
  const { compact, saved, disabled, local, change } = useEditPanel()
  const withoutColors = useWithoutColors()
  const shown = useContext(ShownGroupsContext)
  const layerId = local?.layer?.id ?? null
  const state = focusLayer(saved, layerId)
  const gray = state.blackWhite.enabled
  // The wheels are there on both sides.
  if (shown && !shown.includes(gray ? t('Toning') : t('Color Grading'))) return null

  const show = (enabled: boolean) => {
    // The tool that waits for a color is not shown on the other side.
    if (local?.tool?.type === 'point') local.selectTool(null)
    change((prev) =>
      unfocusLayer(prev, layerId, showInBlackWhite(focusLayer(prev, layerId), enabled))
    )
  }
  return (
    <div className={`shrink-0 space-y-3 ${compact ? '' : 'border-b border-border px-4 pb-3 pt-1'}`}>
      <SegmentedChoice
        label={t('Color or black and white')}
        name="color-or-gray"
        options={[
          { value: 'color', label: t('Color') },
          { value: 'gray', label: t('Black & White') },
        ]}
        value={gray ? 'gray' : 'color'}
        disabled={disabled}
        onChange={(value) => show(value === 'gray')}
      />
      {withoutColors === 'film' ? (
        <Note>
          {t('A black and white negative has no colors to change or to mix. You can tone it.')}
        </Note>
      ) : withoutColors === 'profile' ? (
        <Note
          action={
            <button
              type="button"
              disabled={disabled}
              onClick={() => change((prev) => ({ ...prev, profile: { id: null } }))}
              className="btn btn--secondary btn--compact"
            >
              {t('Use a color profile')}
            </button>
          }
        >
          {t(
            'The profile “{name}” has already taken the colors out of this photo, so there is nothing to change or to mix.',
            { name: saved.profile.own?.name ?? profileTitle(saved.profile.id) }
          )}
        </Note>
      ) : withoutColors === 'photo' ? (
        <Note>
          {t(
            'The whole photo is black and white, so this layer has no colors to change or to mix.'
          )}
        </Note>
      ) : colorsChangeGrays(state) ? (
        <Note
          action={
            <button
              type="button"
              disabled={disabled}
              onClick={() => show(true)}
              className="btn btn--secondary btn--compact"
            >
              {t('Set colors aside')}
            </button>
          }
        >
          {t(
            'Saturation, vibrance, HSL or point colors of this photo still change its grays. Set aside, they only come back with “Color”.'
          )}
        </Note>
      ) : null}
    </div>
  )
}
