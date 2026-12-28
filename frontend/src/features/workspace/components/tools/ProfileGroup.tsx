import { useMemo } from 'react'
import { t } from '../../../../shared/i18n'
import { CalibrationTool, OwnFilms } from '../../../color/CalibrationTool'
import { developmentOf } from '../../quickFixState'
import { useEditPanel } from '../editContext'
import { ProfileTool, profileTitle } from '../ProfileTool'
import { QuickFixGroup } from '../QuickFixGroup'

export function ProfileGroup() {
  const { saved, photo, disabled, change, onUseChart } = useEditPanel()
  // The calibration changes the small pictures of the profiles as well.
  const measured = useMemo(
    () => developmentOf({ ...saved, profile: { id: null } }) ?? undefined,
    [saved]
  )
  if (photo?.type !== 'RAW' || photo.onPhone) return null

  return (
    <QuickFixGroup
      name="Profile"
      title={t('Profile')}
      wholePhotoOnly
      subtitle={saved.profile.own?.name ?? profileTitle(saved.profile.id)}
    >
      <div className="space-y-4">
        <OwnFilms
          previewSrc={photo.previewSrc}
          value={saved.profile.own}
          development={measured}
          disabled={disabled}
          onChange={(own) => change((prev) => ({ ...prev, profile: { id: null, own } }))}
        />
        <ProfileTool
          key={photo.id}
          photo={photo}
          value={saved.profile.id}
          replaced={Boolean(saved.profile.own)}
          development={measured}
          disabled={disabled}
          onChange={(id) => change((prev) => ({ ...prev, profile: { id } }))}
        />
        <div className="border-t border-border pt-4">
          <CalibrationTool
            photoId={photo.id}
            calibration={saved.calibration.camera}
            neutral={saved.calibration.neutral}
            disabled={disabled}
            onChange={(values) =>
              change((prev) => ({
                ...prev,
                calibration: { ...prev.calibration, ...values },
              }))
            }
            onUseChart={onUseChart}
          />
        </div>
      </div>
    </QuickFixGroup>
  )
}
