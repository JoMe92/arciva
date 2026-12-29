import { useContext, type ReactNode } from 'react'
import SegmentedChoice from '../../../../components/SegmentedChoice'
import { formatPercent } from '../../../../shared/format'
import { t } from '../../../../shared/i18n'
import {
  colorsChangeGrays,
  focusLayer,
  isQuickFixGroupDefault,
  showInBlackWhite,
  unfocusLayer,
} from '../../quickFixState'
import { applyLook, grayLookOf, lookTints } from '../../lookSteps'
import { useEditPanel } from '../editContext'
import { grayProfileName, isGrayProfile } from '../grayProfiles'
import { ActiveGroupContext, ShownGroupsContext } from '../QuickFixGroup'

/** Why there are no colors left to change or to mix, or null if there are. */
export function useWithoutColors(): 'film' | 'profile' | 'photo' | null {
  const { saved, photo, onLayer } = useEditPanel()
  if (saved.film?.kind === 'bw') return 'film'
  if (photo?.type === 'RAW' && !photo.onPhone && isGrayProfile(saved.profile)) return 'profile'
  if (!onLayer) return null
  // Toning gives a photo colors again, and a layer can change those. The look is between both.
  const toned = !(['colorGrading', 'splitToning'] as const).every((group) =>
    isQuickFixGroupDefault(saved, group)
  )
  const takesAll = grayLookOf(saved)?.strength === 1
  return (takesAll || (saved.blackWhite.enabled && !toned)) && !lookTints(saved) ? 'photo' : null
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
  const { compact, saved, disabled, local, photo, change, serverIsOld } = useEditPanel()
  const withoutColors = useWithoutColors()
  const shown = useContext(ShownGroupsContext)
  const activeTool = useContext(ActiveGroupContext)
  const layerId = local?.layer?.id ?? null
  const state = focusLayer(saved, layerId)
  const gray = state.blackWhite.enabled
  // The wheels are there on both sides.
  if (shown && !shown.includes(gray ? t('Toning') : t('Color Grading'))) return null

  // On a phone it stands in the first tool of each side, so that the wheels have the whole area.
  const isFirst = activeTool === null || activeTool === (gray ? t('Black & White') : t('Color'))
  // Tools that cannot do anything still say why. The wheels always can.
  const isWheels = activeTool === (gray ? t('Toning') : t('Color Grading'))
  // It is calculated after the tools of the photo, so not even the wheels bring colors back.
  const grayLook = withoutColors || layerId ? null : grayLookOf(saved)
  if (!isFirst && !grayLook && (isWheels || !withoutColors)) return null

  // On the side of the colors, these two sliders are left.
  const tinted = gray ? null : ` ${t('Temperature and tint can still color its grays.')}`

  const show = (enabled: boolean) => {
    // The tool that waits for a color is not shown on the other side.
    if (local?.tool?.type === 'point') local.selectTool(null)
    change(
      (prev) => unfocusLayer(prev, layerId, showInBlackWhite(focusLayer(prev, layerId), enabled)),
      t('Black & White')
    )
  }
  return (
    <div className={`shrink-0 space-y-3 ${compact ? '' : 'border-b border-border px-4 pb-3 pt-1'}`}>
      {isFirst ? (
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
      ) : null}
      {withoutColors === 'film' ? (
        <Note>
          {t('A black and white negative has no colors to change or to mix. You can tone it.')}
          {tinted}
        </Note>
      ) : withoutColors === 'profile' ? (
        <Note
          action={
            <button
              type="button"
              disabled={disabled}
              onClick={() => change((prev) => ({ ...prev, profile: { id: null } }), t('Profile'))}
              className="btn btn--secondary btn--compact"
            >
              {t('Use a color profile')}
            </button>
          }
        >
          {t(
            'The profile “{name}” has already taken the colors out of this photo, so there is nothing to change or to mix.',
            { name: grayProfileName(saved.profile) }
          )}
          {tinted}
        </Note>
      ) : withoutColors === 'photo' ? (
        <Note>
          {t(
            'The whole photo is black and white, so this layer has no colors to change or to mix.'
          )}
          {tinted}
        </Note>
      ) : grayLook ? (
        <Note
          action={
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                change((prev) => applyLook(prev, null, photo?.type === 'RAW'), t('Look'))
              }
              className="btn btn--secondary btn--compact"
            >
              {t('Remove the look')}
            </button>
          }
        >
          {t(
            'The look “{name}” takes {share} of the colors out of this photo, after all tools here. This includes toning.',
            { name: grayLook.name || t('Look'), share: formatPercent(grayLook.strength) }
          )}
        </Note>
      ) : colorsChangeGrays(state) && !serverIsOld ? (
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
