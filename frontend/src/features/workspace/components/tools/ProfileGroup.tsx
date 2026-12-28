import { useMemo } from 'react'
import { t } from '../../../../shared/i18n'
import { CalibrationTool, OwnFilms } from '../../../color/CalibrationTool'
import { developmentOf } from '../../quickFixState'
import { useEditPanel } from '../editContext'
import { ProfileTool, profileTitle } from '../ProfileTool'
import { QuickFixGroup } from '../QuickFixGroup'

export function ProfileGroup() {
  const { saved, photo, disabled, change } = useEditPanel()
  // The calibration changes the small pictures of the profiles as well.
  const measured = useMemo(
    () => developmentOf({ ...saved, profile: { id: null } }) ?? undefined,
    [saved]
  )
  if (photo?.type !== 'RAW' || photo.onPhone) return null
  // On a developed scan, the profile of the camera that took it hardly matters.
  const name = saved.film ? 'Camera profile of a scan' : 'Camera profile'

  return (
    <QuickFixGroup
      key={name}
      name={name}
      title={t('Camera profile')}
      wholePhotoOnly
      subtitle={saved.profile.own?.name ?? profileTitle(saved.profile.id)}
    >
      <div className="space-y-4">
        <ProfileTool
          photo={photo}
          value={saved.profile.id}
          replaced={Boolean(saved.profile.own)}
          development={measured}
          disabled={disabled}
          onChange={(id) => change((prev) => ({ ...prev, profile: { id } }))}
        />
        <OwnFilms
          previewSrc={photo.previewSrc}
          value={saved.profile.own}
          development={measured}
          disabled={disabled}
          onChange={(own) => change((prev) => ({ ...prev, profile: { id: null, own } }))}
        />
      </div>
    </QuickFixGroup>
  )
}

export function CalibrationGroup() {
  const { saved, photo, disabled, change, onUseChart } = useEditPanel()
  if (photo?.type !== 'RAW' || photo.onPhone) return null

  return (
    <QuickFixGroup
      name="Calibration"
      title={t('Calibration')}
      wholePhotoOnly
      subtitle={saved.calibration.camera?.name}
    >
      <CalibrationTool
        photoId={photo.id}
        calibration={saved.calibration.camera}
        neutral={saved.calibration.neutral}
        disabled={disabled}
        onChange={(values) =>
          change((prev) => ({ ...prev, calibration: { ...prev.calibration, ...values } }))
        }
        onUseChart={onUseChart}
      />
    </QuickFixGroup>
  )
}
