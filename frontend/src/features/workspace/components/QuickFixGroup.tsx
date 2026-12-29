import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { ChevronRightIcon } from './icons'
import { ResetIcon } from './QuickFixSlider'
import { isGroupOpen, onShowGroup, rememberGroup } from './openGroups'
import { holdHandlers } from '../../../shared/hold'
import { showOpened } from '../../../shared/showOpened'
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
  /** Ends the action on the photo when its controls are no longer in sight. */
  onHidden?: () => void
  /** A small button beside the title. */
  action?: React.ReactNode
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

export function EyeIcon({ closed }: { closed: boolean }) {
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
  onHidden,
  action,
}: QuickFixGroupProps) {
  const [chosenOpen, setOpen] = useState(() => isGroupOpen(name, defaultOpen))
  const open = chosenOpen || alwaysOpen
  const activeGroup = useContext(ActiveGroupContext)
  const changed = useContext(ChangedGroupsContext).includes(title)
  const onLayer = useContext(OnLayerContext)
  const shown = useContext(ShownGroupsContext)
  const toolActions = useContext(ToolActionsContext)(title)
  const section = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLButtonElement>(null)
  useEffect(
    () =>
      onShowGroup((wanted) => {
        if (wanted !== name) return
        setOpen(true)
        // After its controls are there, or it could not scroll far enough.
        showOpened(titleRef.current, 'start')
        requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }))
      }),
    [name]
  )
  const toggle = () => {
    setOpen(!open)
    if (!open) showOpened(section.current)
    rememberGroup(name, !open)
  }

  const listed = (!shown || shown.includes(title)) && (activeGroup === null || activeGroup === title)
  const unavailable = onLayer && wholePhotoOnly
  const visible = listed && (activeGroup !== null || (open && !unavailable))
  useEffect(() => {
    if (!visible) onHidden?.()
  }, [visible, onHidden])

  if (!listed) return null

  if (activeGroup !== null) {
    const hasButtons = Boolean(action || onAuto || toolActions.onReset || toolActions.onHide)
    return (
      <section aria-label={title}>
        {hasButtons ? (
          // With large text, the buttons go below the name, which stays whole.
          <div className="@container mb-1 flex min-h-11 flex-wrap items-center gap-x-2">
            <div className="min-w-0 flex-[1_1_7.5rem]">
              <h3 className="truncate text-sm font-semibold">{title}</h3>
              {subtitle ? (
                // With large text, it would take the room of the controls.
                <p className="hidden text-caption text-text-muted @min-[16rem]:block">{subtitle}</p>
              ) : null}
            </div>
            <div className="ml-auto flex items-center gap-2">
              {action}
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
          </div>
        ) : null}
        {children}
      </section>
    )
  }

  if (unavailable)
    return (
      <section
        aria-label={title}
        className="flex shrink-0 items-center gap-2 border-b border-border py-2 pl-10 pr-4 text-text-muted"
      >
        <h3 className="text-sm font-semibold opacity-60">{title}</h3>
        <span className="ml-auto text-right text-caption">{t('Only for the whole photo')}</span>
      </section>
    )

  return (
    <section
      ref={section}
      className={`flex shrink-0 flex-col border-b border-border ${onLayer ? 'shadow-[inset_3px_0_0_var(--primary)]' : ''}`}
    >
      <div className="wide-bar flex flex-wrap items-center gap-x-1 px-4 py-2">
        <h3 className="flex flex-[1_1_7.5rem]">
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
              <span className="text-sm font-semibold text-text">
                {title}
                {changed ? ' ' : null}
                {changed ? (
                  // It takes no room, or a name could need a second line because of it.
                  <span className="relative">
                    <span
                      role="img"
                      aria-label={t('changed')}
                      title={t('Changed')}
                      className="absolute left-1.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-primary"
                    />
                  </span>
                ) : null}
              </span>
              {subtitle && (
                <span className="text-[11px] text-text-muted">{subtitle}</span>
              )}
            </div>
          </button>
        </h3>
        <div className="ml-auto flex items-center gap-1">
          {action}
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
      </div>
      {open && <div className="px-4 pb-4 pt-1">{children}</div>}
    </section>
  )
}
