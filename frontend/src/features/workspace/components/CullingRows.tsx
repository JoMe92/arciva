import { COLOR_MAP } from '../utils'
import type { ColorTag, InteractionPatch } from '../types'
import { StarIcon } from './Common'
import type { Culling } from './MobileComponents'
import { count, t } from '../../../shared/i18n'
import { colorName } from '../../../shared/colorName'

const COLORS: Array<[Exclude<ColorTag, 'None'>, string | null]> = [
  ['Red', '6'],
  ['Yellow', '7'],
  ['Green', '8'],
  ['Blue', '9'],
  ['Purple', null],
]

const ENTRY =
  'inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--surface-hover,#F4EBDD)] focus-visible:bg-[var(--surface-hover,#F4EBDD)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus pointer-coarse:h-11 pointer-coarse:w-11'

/** Stars, pick, reject and color label on top of the menu of a photo. */
export default function CullingRows({
  value,
  onChange,
}: {
  value: Culling
  /** The menu closes with it. */
  onChange: (patch: InteractionPatch) => void
}) {
  return (
    <>
      <div data-menu-row role="group" aria-label={t('Rating')} className="flex items-center px-2">
        {([1, 2, 3, 4, 5] as const).map((stars) => (
          <button
            key={stars}
            type="button"
            role="menuitemradio"
            aria-checked={value.rating === stars}
            aria-label={count(stars, 'Rate {n} star', 'Rate {n} stars')}
            title={count(stars, '{n} star ({n})', '{n} stars ({n})')}
            onClick={() => onChange({ rating: value.rating === stars ? 0 : stars })}
            className={`${ENTRY} ${value.rating >= stars ? 'text-primary' : 'text-[var(--border-strong,#C8BFAF)]'}`}
          >
            <StarIcon filled={value.rating >= stars} className="h-5 w-5" />
          </button>
        ))}
        <span className="mx-1 h-5 border-l border-border" aria-hidden="true" />
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={value.picked}
          aria-label={t('Pick')}
          title={t('Pick (P)')}
          onClick={() => onChange({ picked: !value.picked })}
          className={`${ENTRY} ${value.picked ? 'bg-success text-on-state' : ''}`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m5 12.500 4.500 4.500L19 7.500" />
          </svg>
        </button>
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={value.rejected}
          aria-label={t('Reject')}
          title={t('Reject (X)')}
          onClick={() => onChange({ rejected: !value.rejected })}
          className={`${ENTRY} ${value.rejected ? 'bg-[var(--danger-fill,#B42318)] text-white' : ''}`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div
        data-menu-row
        role="group"
        aria-label={t('Color label')}
        className="flex items-center px-2"
      >
        {COLORS.map(([tag, key]) => (
          <button
            key={tag}
            type="button"
            role="menuitemradio"
            aria-checked={value.tag === tag}
            aria-label={t('{tag} label', { tag: colorName(tag) })}
            title={key ? `${colorName(tag)} (${key})` : colorName(tag)}
            onClick={() => onChange({ tag: value.tag === tag ? 'None' : tag })}
            className={ENTRY}
          >
            <span
              className={`h-4 w-4 rounded-full ${value.tag === tag ? 'outline outline-2 outline-offset-2 outline-text' : ''}`}
              style={{ backgroundColor: COLOR_MAP[tag] }}
            />
          </button>
        ))}
      </div>
    </>
  )
}
