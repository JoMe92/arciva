import React, { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'

export type QuickFixAction = 'auto_exposure' | 'auto_white_balance' | 'auto_crop' | 'all'

export function QuickFixMenu({
    selectedCount,
    onAction,
    disabled,
}: {
    selectedCount: number
    onAction: (action: QuickFixAction) => void
    disabled?: boolean
}) {
    const [open, setOpen] = useState(false)
    const buttonRef = useRef<HTMLButtonElement>(null)
    const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({})

    useEffect(() => {
        if (open && buttonRef.current) {
            const rect = buttonRef.current.getBoundingClientRect()
            setMenuStyle({
                position: 'fixed',
                top: rect.bottom + 8,
                // Keep the 200px wide menu inside the viewport.
                left: Math.max(12, Math.min(rect.left, window.innerWidth - 220)),
                zIndex: 100,
            })
        }
    }, [open])

    useEffect(() => {
        if (!open) return
        const close = () => setOpen(false)
        window.addEventListener('click', close)
        return () => window.removeEventListener('click', close)
    }, [open])

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={(e) => {
                    e.stopPropagation()
                    setOpen(!open)
                }}
                disabled={disabled}
                className={`inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--stone-trail-brand-focus,#4A463F)] ${open
                        ? 'border-[var(--text,#1F1E1B)] bg-[var(--sand-100,#F3EBDD)] text-[var(--text,#1F1E1B)]'
                        : 'border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)]'
                    } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
            >
                <span>Quick Fix</span>
                <svg viewBox="0 0 12 12" className="h-3 w-3 text-[var(--text-muted,#6B645B)]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m3 4.500 3 3 3-3" />
                </svg>
            </button>
            {open &&
                createPortal(
                    <div
                        className="min-w-[200px] rounded-xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] py-1 shadow-xl"
                        style={menuStyle}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
                            {selectedCount} Selected
                        </div>
                        <div className="h-px bg-[var(--border,#E1D3B9)]" />
                        <MenuItem onClick={() => { onAction('auto_exposure'); setOpen(false) }}>
                            Auto Exposure
                        </MenuItem>
                        <MenuItem onClick={() => { onAction('auto_white_balance'); setOpen(false) }}>
                            Auto White Balance
                        </MenuItem>
                        <MenuItem onClick={() => { onAction('auto_crop'); setOpen(false) }}>
                            Auto Crop & Align
                        </MenuItem>
                        <div className="my-1 h-px bg-[var(--border,#E1D3B9)]" />
                        <MenuItem onClick={() => { onAction('all'); setOpen(false) }}>
                            Run All Auto Fixes
                        </MenuItem>
                    </div>,
                    document.body
                )}
        </>
    )
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex w-full items-center px-4 py-2 text-left text-[12px] text-[var(--text,#1F1E1B)] hover:bg-[var(--sand-50,#FBF7EF)] focus:bg-[var(--sand-50,#FBF7EF)] focus:outline-none"
        >
            {children}
        </button>
    )
}
