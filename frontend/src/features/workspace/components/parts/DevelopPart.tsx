import { useContext } from 'react'
import { t } from '../../../../shared/i18n'
import { FilmTool } from '../../film/FilmTool'
import { useEditPanel } from '../editContext'
import { ShownGroupsContext } from '../QuickFixGroup'
import { CalibrationGroup, ProfileGroup } from '../tools/ProfileGroup'

/** Says why there is nothing to develop. The part stays, so that the bar never changes. */
function NothingToDevelop() {
  const { photo, saved, hasFilm } = useEditPanel()
  const shown = useContext(ShownGroupsContext)?.includes(t('Develop')) ?? true
  if (!shown || !photo || (!photo.onPhone && (photo.type === 'RAW' || saved.film))) return null
  return (
    <p className="shrink-0 px-4 py-3 text-footnote text-text-muted">
      {photo.onPhone
        ? t('Your server can develop this photo as soon as it has it.')
        : hasFilm
          ? t('This photo is finished. Only a scan of film needs to be developed.')
          : t('This photo is finished. There is nothing to develop.')}
    </p>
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
