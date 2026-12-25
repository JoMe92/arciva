import React, { createContext, useContext, useState } from 'react'
import { ChevronRightIcon } from './icons'
import { isGroupOpen, rememberGroup } from './openGroups'

/** The title of the only group to show, without a card. Null shows all groups. */
export const ActiveGroupContext = createContext<string | null>(null)

/** Titles of the groups that differ from a photo without edits. */
export const ChangedGroupsContext = createContext<string[]>([])

type QuickFixGroupProps = {
    title: string
    subtitle?: string
    children: React.ReactNode
    onAuto?: () => void
    /** Until the user opens or closes it. See `openGroups.ts`. */
    defaultOpen?: boolean
}

export function QuickFixGroup({
    title,
    subtitle,
    children,
    onAuto,
    defaultOpen,
}: QuickFixGroupProps) {
    const [open, setOpen] = useState(() => isGroupOpen(title, defaultOpen))
    const activeGroup = useContext(ActiveGroupContext)
    const changed = useContext(ChangedGroupsContext).includes(title)
    const toggle = () => {
        setOpen(!open)
        rememberGroup(title, !open)
    }

    if (activeGroup !== null) {
        if (activeGroup !== title) return null
        return (
            <section aria-label={title}>
                {onAuto ? (
                    <button
                        type="button"
                        onClick={onAuto}
                        aria-label={`Auto ${title.toLowerCase()}`}
            className="btn btn--secondary btn--compact mb-2 w-full"
                    >
                        Auto
                    </button>
                ) : null}
                {children}
            </section>
        )
    }

    return (
        <section className="flex shrink-0 flex-col border-b border-[var(--border,#EDE1C6)]">
            <div className="flex items-center gap-3 px-4 py-2">
                <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={open}
                    className="flex flex-1 items-center gap-2 text-left"
                >
                    <ChevronRightIcon
                        className={`h-4 w-4 text-[var(--text-muted,#6B645B)] transition-transform duration-200 ${open ? 'rotate-90' : ''
                            }`}
                    />
                    <div className="flex flex-col">
                        <span className="text-sm font-semibold text-[var(--text,#1F1E1B)]">
                            {title}
                            {changed ? ' ' : null}
                            {changed ? (
                                <span
                                    role="img"
                                    aria-label="changed"
                                    title="Changed"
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
                        aria-label={`Auto ${title.toLowerCase()}`}
            className="btn btn--secondary btn--compact min-h-8 px-3"
                    >
                        Auto
                    </button>
                )}
            </div>
            {open && <div className="px-4 pb-4 pt-1">{children}</div>}
        </section>
    )
}
