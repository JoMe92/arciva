import { countLabel } from '../hub/utils'

const SHOWN = 5

/** Which photos are missing in an export, because their files could not be read. */
export function SkippedPhotos({ names }: { names: string[] }) {
  if (!names.length) return null
  const more = names.length - SHOWN
  return (
    <p role="status" className="message message--warning mb-3 w-full text-left">
      {countLabel(names.length)} could not be read and {names.length === 1 ? 'was' : 'were'} left
      out: <strong className="break-words">{names.slice(0, SHOWN).join(', ')}</strong>
      {more > 0 ? ` and ${more} more` : ''}
    </p>
  )
}
