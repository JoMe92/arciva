import { useCallback, useState } from 'react'
import { widthAtDefaultFont } from '../shared/hooks/useCompactLayout'
import { AiMark } from '../features/ai/AiMark'
import { CheckIcon, CloseIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'

type Flags = { picked: boolean; rejected: boolean }

// Measure the space left by the stars and the other controls, also inside each comparison column.
const layout = {
  bar: 'flex min-w-0 flex-1 justify-end @[40rem]:gap-1.5',
  comparison:
    'flex w-rating shrink-0 flex-col items-center @min-[20rem]:w-[calc(2*var(--spacing-rating)+0.25rem)] @min-[20rem]:flex-row @min-[20rem]:gap-1 @lg:w-[16rem]',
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
  // Inline-size containment on this flex item can leave both buttons at 0 × 0 in a fieldset.
  // Observe the space assigned to the pair independently of the width of its labels.
  const [fits, setFits] = useState(false)
  const measure = useCallback((element: HTMLDivElement | null) => {
    if (!element || typeof ResizeObserver === 'undefined') return
    const update = () => setFits(widthAtDefaultFont(element.clientWidth) >= 256)
    const observer = new ResizeObserver(update)
    observer.observe(element)
    update()
    return () => observer.disconnect()
  }, [])
  const words = menu || fits
  const showSuggestion = suggestsDelete && !value.rejected
  const reject = showSuggestion ? t('Reject. AI suggests to delete it') : t('Reject')
  const appearance = menu
    ? 'btn btn--plain btn--compact px-2'
    : `icon-button size-rating shrink-0 gap-1 text-footnote font-semibold ${words ? 'w-auto px-2' : ''}`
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
    <div ref={menu ? undefined : measure} data-menu-row={menu || undefined} className={layout[place]}>
      {flags.map(({ key, label, title, Icon, active }) => {
        const pressed = value[key]
        const suggested = key === 'rejected' && showSuggestion
        const state = pressed
          ? `${active} border-transparent`
          : suggested
            ? `relative border-dashed border-ai text-ai ${words ? 'pr-4' : ''}`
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
            <Icon aria-hidden="true" className={words ? 'size-4' : 'size-5'} />
            <span className={words ? undefined : 'hidden'}>{label}</span>
          </button>
        )
      })}
    </div>
  )
}
