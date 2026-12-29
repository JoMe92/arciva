import { AiMark } from '../features/ai/AiMark'
import { CheckIcon, CloseIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'

type Flags = { picked: boolean; rejected: boolean }

// Measure the space left by the stars and the other controls, also inside each comparison column.
const layout = {
  bar: '@container/flags flex flex-1 justify-end sm:gap-1.5',
  comparison:
    '@container/flags flex shrink-0 flex-col items-center @min-[20rem]:flex-row @min-[20rem]:gap-1 @lg:w-[16rem] @lg:flex-none',
  menu: 'flex flex-wrap gap-1 px-2',
}

export default function PhotoFlags({
  place,
  value,
  onChange,
  suggestsDelete = false,
}: {
  place: keyof typeof layout
  value: Flags
  onChange: (patch: Partial<Flags>) => void
  suggestsDelete?: boolean
}) {
  const menu = place === 'menu'
  const showSuggestion = suggestsDelete && !value.rejected
  const reject = showSuggestion ? t('Reject. AI suggests to delete it') : t('Reject')
  const appearance = menu
    ? 'btn btn--plain btn--compact px-2'
    : 'icon-button size-rating shrink-0 gap-1 text-footnote font-semibold @min-[16rem]/flags:w-auto @min-[16rem]/flags:px-2'
  const flags = [
    {
      key: 'picked',
      label: t('Pick'),
      title: menu ? t('Pick (P)') : t('Pick'),
      Icon: CheckIcon,
      active: 'bg-success text-on-state',
    },
    {
      key: 'rejected',
      label: t('Reject'),
      title: menu ? t('Reject (X)') : reject,
      Icon: CloseIcon,
      active: 'bg-danger-fill text-on-photo',
    },
  ] as const
  return (
    <div data-menu-row={menu || undefined} className={layout[place]}>
      {flags.map(({ key, label, title, Icon, active }) => {
        const pressed = value[key]
        const suggested = key === 'rejected' && showSuggestion
        const state = pressed
          ? `${active} border-transparent`
          : suggested
            ? 'relative border-dashed border-ai text-ai @min-[16rem]/flags:pr-4'
            : place === 'comparison'
              ? 'icon-button--photo'
              : ''
        return (
          <button
            key={key}
            type="button"
            role={menu ? 'menuitemcheckbox' : undefined}
            aria-checked={menu ? pressed : undefined}
            aria-pressed={menu ? undefined : pressed}
            aria-label={suggested ? reject : label}
            title={title}
            onClick={() => onChange({ [key]: !pressed })}
            className={`${appearance} ${state}`}
          >
            {suggested ? <AiMark className="absolute right-1 top-1 h-3 w-3" /> : null}
            <Icon
              aria-hidden="true"
              className={menu ? 'size-4' : 'size-5 @min-[16rem]/flags:size-4'}
            />
            <span className={menu ? undefined : 'hidden @min-[16rem]/flags:inline'}>{label}</span>
          </button>
        )
      })}
    </div>
  )
}
