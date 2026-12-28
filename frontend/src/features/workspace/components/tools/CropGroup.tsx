import MirrorIcon from '../../../../components/MirrorIcon'
import TurnIcon from '../../../../components/TurnIcon'
import { t } from '../../../../shared/i18n'
import { useFindFrame } from '../../film/FilmTool'
import { CropControls } from '../CropControls'
import { useEditPanel } from '../editContext'
import { showGroup } from '../openGroups'
import { QuickFixGroup } from '../QuickFixGroup'

export function CropGroup() {
  const { disabled, cropping, onAuto, crop, onTurn, onMirror, compact, lines } = useEditPanel()
  // A scan has an edge around the picture, any other photo a horizon.
  const findFrame = useFindFrame()
  const auto = findFrame ?? (onAuto && (() => onAuto('auto_crop')))

  return (
    <QuickFixGroup
      name="Crop & Align"
      title={t('Crop & Align')}
      wholePhotoOnly
      alwaysOpen={cropping}
      onAuto={disabled ? undefined : auto}
      autoWaits={cropping}
    >
      {crop ? (
        <CropControls
          key={crop.draft.assetId}
          {...crop}
          panel={{
            disabled,
            narrow: compact,
            // On a phone, Geometry stands beside this tool.
            onShowLines: lines && !compact ? () => showGroup('Geometry') : undefined,
          }}
        />
      ) : null}
      {onTurn ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([3, 1] as const).map((quarters) => (
            <button
              key={quarters}
              type="button"
              title={quarters === 1 ? 'R' : t('Shift + R')}
              disabled={disabled || cropping}
              onClick={() => onTurn(quarters)}
              className="btn btn--secondary btn--compact px-2"
            >
              <TurnIcon left={quarters === 3} className="h-4 w-4" />
              {quarters === 1 ? t('Turn right') : t('Turn left')}
            </button>
          ))}
        </div>
      ) : null}
      {onMirror ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(['horizontal', 'vertical'] as const).map((axis) => (
            <button
              key={axis}
              type="button"
              title={
                axis === 'horizontal'
                  ? t('Left and right change places')
                  : t('Top and bottom change places')
              }
              disabled={disabled || cropping}
              onClick={() => onMirror(axis)}
              className="btn btn--secondary btn--compact px-2"
            >
              <MirrorIcon upsideDown={axis === 'vertical'} className="h-4 w-4" />
              {axis === 'horizontal' ? t('Mirror') : t('Flip')}
            </button>
          ))}
        </div>
      ) : null}
    </QuickFixGroup>
  )
}
