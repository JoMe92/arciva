import { StarIcon } from '../shared/icons/FeedbackIcons'
import { count } from '../shared/i18n'

/** One to five. The star that is set already takes the rating back. */
export function Stars({
  value,
  disabled,
  onChange,
}: {
  value: number
  disabled?: boolean
  onChange: (stars: number) => void
}) {
  return (
    <div className="flex min-w-0">
      {[1, 2, 3, 4, 5].map((stars) => (
        <button
          key={stars}
          type="button"
          disabled={disabled}
          aria-label={count(stars, '{n} star', '{n} stars')}
          aria-pressed={value === stars}
          onClick={() => onChange(value === stars ? 0 : stars)}
          className="flex h-control w-9 min-w-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60"
        >
          <StarIcon filled={stars <= value} className="h-5 w-5" />
        </button>
      ))}
    </div>
  )
}
