import { countLabel } from '../hub/utils'
import { rich } from '../../shared/i18n'

const SHOWN = 5

/** Which photos are missing in an export, because their files could not be read. */
export function SkippedPhotos({ names }: { names: string[] }) {
  if (!names.length) return null
  const more = names.length - SHOWN
  return (
    <p role="status" className="message message--warning mb-3 w-full text-left">
      {more > 0
        ? names.length === 1
          ? rich(
              '{value} could not be read and was left out: <0>{value2}</0> and {more} more',
              [<strong className="break-words" />],
              { value: countLabel(names.length), value2: names.slice(0, SHOWN).join(', '), more }
            )
          : rich(
              '{value} could not be read and were left out: <0>{value2}</0> and {more} more',
              [<strong className="break-words" />],
              { value: countLabel(names.length), value2: names.slice(0, SHOWN).join(', '), more }
            )
        : names.length === 1
          ? rich(
              '{value} could not be read and was left out: <0>{value2}</0>',
              [<strong className="break-words" />],
              { value: countLabel(names.length), value2: names.slice(0, SHOWN).join(', ') }
            )
          : rich(
              '{value} could not be read and were left out: <0>{value2}</0>',
              [<strong className="break-words" />],
              { value: countLabel(names.length), value2: names.slice(0, SHOWN).join(', ') }
            )}
    </p>
  )
}
