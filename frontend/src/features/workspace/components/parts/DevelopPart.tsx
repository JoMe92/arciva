import { useContext } from 'react'
import { t } from '../../../../shared/i18n'
import { needsServer } from '../../../../shared/native'
import { FilmTool } from '../../film/FilmTool'
import { useEditPanel } from '../editContext'
import { ShownGroupsContext } from '../QuickFixGroup'
import { CalibrationGroup, ProfileGroup } from '../tools/ProfileGroup'

/** Says why there is nothing to develop. The part stays, so that the bar never changes. */
function NothingToDevelop() {
  const { photo, saved, hasFilm, onUseAnalogTools } = useEditPanel()
  const shown = useContext(ShownGroupsContext)?.includes(t('Develop')) ?? true
  if (!shown || !photo || (!photo.onPhone && (photo.type === 'RAW' || saved.film))) return null
  return (
    <div className="shrink-0 space-y-3 px-4 py-3">
      <p className="text-footnote text-text-muted">
        {photo.onPhone
          ? needsServer()
            ? t('Developing a photo needs a server.')
            : t('Your server can develop this photo as soon as it has it.')
          : hasFilm
            ? t('Is this a scan? Then develop it here.')
            : t(
                'Is this a scan of film? Turn on “Analog photography” to develop it. The switch is also in the menu ⋮.'
              )}
      </p>
      {!photo.onPhone && !hasFilm && onUseAnalogTools ? (
        <button
          type="button"
          onClick={onUseAnalogTools}
          className="btn btn--secondary btn--compact w-full"
        >
          {t('Turn on Analog photography')}
        </button>
      ) : null}
    </div>
  )
}

/** What the part "Develop" of the edit panel offers: how the file becomes a photo. */
export function DevelopPart() {
  const { saved, hasFilm } = useEditPanel()
  const film = hasFilm ? <FilmTool /> : null
  return (
    <>
      {saved.film ? film : null}
      <ProfileGroup />
      <CalibrationGroup />
      <NothingToDevelop />
      {saved.film ? null : film}
    </>
  )
}
