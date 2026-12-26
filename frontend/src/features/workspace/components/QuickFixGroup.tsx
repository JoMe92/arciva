import React, { createContext, useContext, useState } from 'react'
import { ChevronRightIcon } from './icons'
import { isGroupOpen, rememberGroup } from './openGroups'
import { t, inSentence } from '../../../shared/i18n'

/** The title of the only group to show, without a card. Null shows all groups. */
export const ActiveGroupContext = createContext<string | null>(null)

/** Titles of the groups that differ from a photo without edits. */
export const ChangedGroupsContext = createContext<string[]>([])

/** The tools change the chosen layer. What concerns the whole photo stays where it is, in gray. */
export const OnLayerContext = createContext(false)

type QuickFixGroupProps = {
  /** Under which the device remembers whether it is open. The same in every language. */
  name: string
  title: string
  subtitle?: string
  children: React.ReactNode
  onAuto?: () => void
  /** Until the user opens or closes it. See `openGroups.ts`. */
  defaultOpen?: boolean
  /** A layer cannot have it. */
  wholePhotoOnly?: boolean
}

export function QuickFixGroup({
  name,
  title,
  subtitle,
  children,
  onAuto,
  defaultOpen,
  wholePhotoOnly = false,
}: QuickFixGroupProps) {
  const [open, setOpen] = useState(() => isGroupOpen(name, defaultOpen))
  const activeGroup = useContext(ActiveGroupContext)
  const changed = useContext(ChangedGroupsContext).includes(title)
  const onLayer = useContext(OnLayerContext)
  const toggle = () => {
    setOpen(!open)
    rememberGroup(name, !open)
  }

  if (activeGroup !== null) {
    if (activeGroup !== title) return null
    return (
      <section aria-label={title}>
        {onAuto ? (
          <button
            type="button"
            onClick={onAuto}
            aria-label={t('Auto {title}', { title: inSentence(title) })}
            className="btn btn--secondary btn--compact mb-2 w-full"
          >
            {t('Auto')}
          </button>
        ) : null}
        {children}
      </section>
    )
  }

  if (onLayer && wholePhotoOnly)
    return (
      <section
        aria-label={title}
        className="flex shrink-0 items-center gap-2 border-b border-border py-2 pl-10 pr-4 text-text-muted"
      >
        <span className="text-sm font-semibold opacity-60">{title}</span>
        <span className="ml-auto text-right text-caption">{t('Only for the whole photo')}</span>
      </section>
    )

  return (
    <section
      className={`flex shrink-0 flex-col border-b border-border ${onLayer ? 'shadow-[inset_3px_0_0_var(--primary)]' : ''}`}
    >
      <div className="flex items-center gap-3 px-4 py-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex flex-1 items-center gap-2 text-left"
        >
          <ChevronRightIcon
            className={`h-4 w-4 transition-transform duration-200 ${onLayer ? 'text-primary' : 'text-text-muted'} ${
              open ? 'rotate-90' : ''
            }`}
          />
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-[var(--text,#1F1E1B)]">
              {title}
              {changed ? ' ' : null}
              {changed ? (
                <span
                  role="img"
                  aria-label={t('changed')}
                  title={t('Changed')}
                  className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-primary align-middle"
                />
              ) : null}
            </span>
            {subtitle && (
              <span className="text-[11px] text-[var(--text-muted,#6B645B)]">{subtitle}</span>
            )}
          </div>
        </button>
        {onAuto && (
          <button
            type="button"
            onClick={onAuto}
            aria-label={t('Auto {title}', { title: inSentence(title) })}
            className="btn btn--secondary btn--compact min-h-8 px-3"
          >
            {t('Auto')}
          </button>
        )}
      </div>
      {open && <div className="px-4 pb-4 pt-1">{children}</div>}
    </section>
  )
}
