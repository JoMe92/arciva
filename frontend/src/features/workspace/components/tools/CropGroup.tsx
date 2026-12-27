import MirrorIcon from '../../../../components/MirrorIcon'
import TurnIcon from '../../../../components/TurnIcon'
import { t } from '../../../../shared/i18n'
import { FindFrameButton } from '../../film/FilmTool'
import { isQuickFixGroupDefault } from '../../quickFixState'
import { useEditPanel } from '../editContext'
import { QuickFixGroup } from '../QuickFixGroup'

export function CropGroup() {
  const { saved, disabled, cropping, hasFilm, onAuto, onStartCrop, onTurn, onMirror } =
    useEditPanel()
  const cropped = !isQuickFixGroupDefault(saved, 'crop')

  return (
    <QuickFixGroup name="Crop & Align" title={t('Crop & Align')} wholePhotoOnly>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || cropping}
          onClick={onStartCrop}
          className="btn btn--secondary btn--compact flex-1"
        >
          {cropped ? t('Change crop') : t('Crop photo')}
        </button>
        {onAuto ? (
          <button
            type="button"
            disabled={disabled || cropping}
            onClick={() => onAuto('auto_crop')}
            className="btn btn--secondary btn--compact flex-1"
          >
            {t('Straighten')}
          </button>
        ) : null}
      </div>
      {onTurn ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([3, 1] as const).map((quarters) => (
            <button
              key={quarters}
              type="button"
              title={quarters === 1 ? 'R' : t('Shift + R')}
              disabled={disabled || cropping}
              onClick={() => onTurn(quarters)}
              className="btn btn--secondary btn--compact"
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
              className="btn btn--secondary btn--compact"
            >
              <MirrorIcon upsideDown={axis === 'vertical'} className="h-4 w-4" />
              {axis === 'horizontal' ? t('Mirror') : t('Flip')}
            </button>
          ))}
        </div>
      ) : null}
      {hasFilm ? <FindFrameButton /> : null}
    </QuickFixGroup>
  )
}
