import WarningIcon from '../shared/icons/WarningIcon'
import { t } from '../shared/i18n'
import type { Visit } from './useGallery'

/** Render once, in whichever view is in front. */
export function SaveStatus({ visit }: { visit: Visit }) {
  const { unsaved, saveError, retry } = visit
  if (!unsaved) return null
  if (!saveError)
    return (
      <p role="status" className="px-3 py-1 text-center text-footnote">
        {t('Saving changes…')}
      </p>
    )
  return (
    <div
      role="alert"
      className="message message--danger mx-3 my-2 flex flex-wrap items-center gap-2"
    >
      <WarningIcon className="h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1 basis-40">
        {t('Could not save your changes. {reason}', { reason: saveError.message })}
      </p>
      {saveError.status !== 409 && saveError.status !== 412 ? (
        <button type="button" className="btn btn--secondary" onClick={retry}>
          {t('Try again')}
        </button>
      ) : null}
    </div>
  )
}
