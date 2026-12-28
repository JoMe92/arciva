import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { ChevronRightIcon } from './icons'
import { ResetIcon } from './QuickFixSlider'
import { isGroupOpen, onShowGroup, rememberGroup } from './openGroups'
import { holdHandlers } from '../../../shared/hold'
import { t, inSentence } from '../../../shared/i18n'

/** The title of the only group to show, without a card. Null shows all groups. */
export const ActiveGroupContext = createContext<string | null>(null)

/** The titles of the groups in the chosen part of the panel. Null shows all. */
export const ShownGroupsContext = createContext<string[] | null>(null)

/** What can be done with a whole tool. Undefined: not with this one. */
export type ToolActions = {
  onReset?: () => void
  /** Shows the photo without the tool, for as long as it is held. */
  onHide?: (hidden: boolean) => void
  /** Not now, but the buttons keep their place. */
  waiting?: boolean
}
export const ToolActionsContext = createContext<(title: string) => ToolActions>(() => ({}))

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
  /** Not now, but the button keeps its place. */
  autoWaits?: boolean
  /** Until the user opens or closes it. See `openGroups.ts`. */
  defaultOpen?: boolean
  /** A layer cannot have it. */
  wholePhotoOnly?: boolean
  /** Its controls are in use. */
  alwaysOpen?: boolean
}

function ToolButtons({ title, changed }: { title: string; changed: boolean }) {
  const { onReset, onHide, waiting } = useContext(ToolActionsContext)(title)
  const [hidden, setHidden] = useState(false)
  if (!onReset && !onHide) return null
  const name = inSentence(title)
  const button = 'icon-button border-transparent bg-transparent disabled:invisible'
  return (
    // Without changes they are hidden, but keep their place: nothing moves while a slider does.
    <>
      {onHide ? (
        <button
          type="button"
          disabled={!changed || waiting}
          aria-label={t('Hold to show the photo without {title}', { title: name })}
          title={t('Hold to show the photo without {title}', { title: name })}
          aria-pressed={hidden}
          {...holdHandlers((held) => {
            if (held === hidden) return
            setHidden(held)
            onHide(held)
          })}
          className={`${button} touch-none select-none [-webkit-touch-callout:none]`}
        >
          <EyeIcon closed={hidden} />
        </button>
      ) : null}
      {onReset ? (
        <button
          type="button"
          disabled={!changed || waiting}
          onClick={onReset}
          aria-label={t('Reset {label}', { label: name })}
          title={t('Reset {label}', { label: name })}
          className={button}
        >
          <ResetIcon />
        </button>
      ) : null}
    </>
  )
}

function EyeIcon({ closed }: { closed: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      {closed ? <path d="m4 4 16 16" /> : <circle cx="12" cy="12" r="2.8" />}
    </svg>
  )
}

export function QuickFixGroup({
  name,
  title,
  subtitle,
  children,
  onAuto,
  autoWaits = false,
  defaultOpen,
  wholePhotoOnly = false,
  alwaysOpen = false,
}: QuickFixGroupProps) {
  const [chosenOpen, setOpen] = useState(() => isGroupOpen(name, defaultOpen))
  const open = chosenOpen || alwaysOpen
  const activeGroup = useContext(ActiveGroupContext)
  const changed = useContext(ChangedGroupsContext).includes(title)
  const onLayer = useContext(OnLayerContext)
  const shown = useContext(ShownGroupsContext)
  const toolActions = useContext(ToolActionsContext)(title)
  const titleRef = useRef<HTMLButtonElement>(null)
  useEffect(
    () =>
      onShowGroup((wanted) => {
        if (wanted !== name) return
        setOpen(true)
        // After its controls are there, or it could not scroll far enough.
        requestAnimationFrame(() => {
          titleRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
          titleRef.current?.focus({ preventScroll: true })
        })
      }),
    [name]
  )
  const toggle = () => {
    setOpen(!open)
    rememberGroup(name, !open)
  }

  if (shown && !shown.includes(title)) return null

  if (activeGroup !== null) {
    if (activeGroup !== title) return null
    const hasButtons = Boolean(onAuto || toolActions.onReset || toolActions.onHide)
    return (
      <section aria-label={title}>
        {hasButtons ? (
          <div className="@container mb-1 flex min-h-11 items-center gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-semibold">{title}</h3>
              {subtitle ? (
                // With large text, it would take the room of the controls.
                <p className="hidden text-caption text-text-muted @min-[16rem]:block">{subtitle}</p>
              ) : null}
            </div>
            <ToolButtons title={title} changed={changed} />
            {onAuto ? (
              <button
                type="button"
                disabled={autoWaits}
                onClick={onAuto}
                aria-label={t('Auto {title}', { title: inSentence(title) })}
                className="btn btn--secondary btn--compact"
              >
                {t('Auto')}
              </button>
            ) : null}
          </div>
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
      <div className="wide-bar flex items-center gap-1 px-4 py-2">
        <button
          type="button"
          ref={titleRef}
          onClick={toggle}
          aria-expanded={open}
          className="flex flex-1 scroll-my-2 items-center gap-2 text-left"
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
        <ToolButtons title={title} changed={changed} />
        {onAuto && (
          <button
            type="button"
            disabled={autoWaits}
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
