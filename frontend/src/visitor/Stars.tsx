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
    <div className="flex w-max max-w-full">
      {[1, 2, 3, 4, 5].map((stars) => (
        <button
          key={stars}
          type="button"
          disabled={disabled}
          aria-label={count(stars, '{n} star', '{n} stars')}
          title={count(stars, '{n} star', '{n} stars')}
          aria-pressed={value === stars}
          onClick={() => onChange(value === stars ? 0 : stars)}
          className="icon-button icon-button--plain max-w-1/5 focus-visible:-outline-offset-2 focus-visible:outline-current"
        >
          <StarIcon filled={stars <= value} className="h-5 w-5" />
        </button>
      ))}
    </div>
  )
}
