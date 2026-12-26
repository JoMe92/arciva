import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ColorTag } from '../types'
import { COLOR_MAP } from '../utils'
import { RawPlaceholderFrame } from '../../../components/RawPlaceholder'
import DialogHeader from '../../../components/DialogHeader'
import { trapTab } from '../../../shared/trapTab'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import { colorName } from '../../../shared/colorName'
import { t as say } from '../../../shared/i18n'

export function CountBadge({ count, className = '' }: { count: number; className?: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full bg-[var(--sand-100,#F3EBDD)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]${
        className ? ` ${className}` : ''
      }`}
    >
      {count}
    </span>
  )
}

type OverlayDialogProps = {
  id?: string
  title: string
  onClose: () => void
  headerAction?: React.ReactNode
  children: React.ReactNode
  /** Stays below the content while that scrolls. */
  footer?: React.ReactNode
  maxWidthClass?: string
  anchorRect?: DOMRect | null
}

export function OverlayDialog({
  id,
  title,
  onClose,
  headerAction,
  children,
  footer,
  maxWidthClass = 'max-w-md',
  anchorRect,
}: OverlayDialogProps) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [onClose])

  const { compact } = useCompactLayout()
  const panelRef = useRef<HTMLDivElement | null>(null)
  const anchored = Boolean(anchorRect) && !compact

  // Keep the popover inside the viewport whatever its anchor and size are.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel || !anchored || !anchorRect) return
    const margin = 16
    const width = panel.offsetWidth
    const left = Math.min(anchorRect.right - width, window.innerWidth - width - margin)
    const top = anchorRect.bottom + 12
    panel.style.left = `${Math.max(margin, left)}px`
    panel.style.top = `${top}px`
    panel.style.maxHeight = `${Math.max(200, window.innerHeight - top - margin)}px`
  }, [anchored, anchorRect])

  const backdropClass = compact
    ? 'flex items-end justify-center bg-black/40'
    : anchored
      ? 'bg-black/20'
      : 'flex items-center justify-center bg-black/20 px-4 py-8'
  const panelClass = compact
    ? 'sheet-in max-h-[85dvh] w-full max-w-xl rounded-t-3xl text-[14px]'
    : `w-full ${maxWidthClass} rounded-2xl text-[12px] ${anchored ? 'absolute' : 'max-h-full'}`

  return createPortal(
    <div
      className={`fixed inset-0 z-[70] ${backdropClass}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        id={id}
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex flex-col overflow-hidden border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-xl ${panelClass}`}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => trapTab(event, panelRef.current)}
      >
        <DialogHeader
          title={title}
          onClose={onClose}
          actions={headerAction}
          closeLabel={say('Close {title}', { title })}
        />
        <div className="min-h-0 overflow-y-auto px-4 py-4 sm:px-6">
          {children}
          {compact && !footer ? <div className="safe-bottom" /> : null}
        </div>
        {footer ? (
          <div className="flex-shrink-0 border-t border-[var(--border,#E1D3B9)] px-4 pt-3 sm:px-6 short:hidden">
            {footer}
            <div className="h-3" />
            {compact ? <div className="safe-bottom" /> : null}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  )
}

export function StarIcon({ filled, className = '' }: { filled: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.800z" />
    </svg>
  )
}

export function ColorSwatch({
  value,
  onPick,
  large = false,
}: {
  value: ColorTag
  onPick: (t: ColorTag) => void
  /** Touch-sized variant that opens upwards. */
  large?: boolean
}) {
  const map = COLOR_MAP
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    const pressKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // It would also leave the photo.
      event.stopImmediatePropagation()
      setOpen(false)
    }
    const press = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', pressKey, { capture: true })
    window.addEventListener('pointerdown', press, { capture: true })
    return () => {
      window.removeEventListener('keydown', pressKey, { capture: true })
      window.removeEventListener('pointerdown', press, { capture: true })
    }
  }, [open])
  return (
    <div ref={boxRef} className="relative inline-block">
      <button
        aria-label={say('Color {value}', { value: colorName(value) })}
        title={say('Color {value}', { value: colorName(value) })}
        aria-expanded={open}
        type="button"
        className={`inline-flex items-center justify-center rounded-full ${large ? 'h-11 w-11 border border-[var(--border,#E1D3B9)]' : 'h-6 w-6'}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className="block h-5 w-5 rounded-full border border-[var(--border,#E1D3B9)]"
          style={{ backgroundColor: map[value] }}
        />
      </button>
      {open && (
        <div
          className={`absolute right-0 z-10 rounded-xl border ${large ? 'bottom-full mb-2 min-w-[168px]' : 'mt-1 min-w-[140px]'} border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] p-3 shadow`}
        >
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(map) as ColorTag[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-label={colorName(k)}
                title={colorName(k)}
                className={`rounded-full border border-[var(--border,#E1D3B9)] ${large ? 'h-11 w-11' : 'h-6 w-6'} ${k === value ? 'ring-2 ring-[var(--text,#1F1E1B)] ring-offset-2 ring-offset-[var(--surface,#FFFFFF)]' : ''}`}
                style={{ backgroundColor: map[k] }}
                onClick={() => {
                  onPick(k)
                  setOpen(false)
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export type BadgeTone = 'success' | 'warning' | 'danger' | 'muted' | 'accent'
export type BadgeConfig = {
  label: string
  tone: BadgeTone
  icon?: React.ReactNode
  ariaLabel: string
}

const BADGE_TONE_STYLES: Record<BadgeTone, string> = {
  success: 'bg-success text-on-state',
  warning: 'bg-warning text-on-state',
  danger: 'bg-[var(--danger-fill,#B42318)] text-white',
  muted: 'bg-[var(--border,#E1D3B9)] text-[var(--text,#1F1E1B)]',
  accent: 'bg-[var(--accent,#D7C5A6)] text-[var(--on-accent,#3A2F23)]',
}

export function Badge({
  label,
  tone = 'muted',
  icon,
  ariaLabel,
}: {
  label: string
  tone?: BadgeTone
  icon?: React.ReactNode
  ariaLabel?: string
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[11px] font-semibold tracking-wide ${BADGE_TONE_STYLES[tone]}`}
      aria-label={ariaLabel ?? label}
    >
      {icon ? <span aria-hidden>{icon}</span> : null}
      <span className="leading-none">{label}</span>
    </span>
  )
}

export function NoResults({
  incomplete = false,
  onReset,
  onSearchMeaning,
}: {
  /** Matching photos may still come. */
  incomplete?: boolean
  onReset: () => void
  /** Only while words were searched, and photos can be found by what they show. */
  onSearchMeaning?: () => void
}) {
  return (
    <div className="grid place-items-center h-[60vh] text-center">
      <div className="inline-flex flex-col items-center gap-3 p-6 rounded-xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
        <div className="text-base font-semibold">
          {incomplete ? say('No matches so far') : say('No matches')}
        </div>
        <div className="text-xs text-[var(--text-muted,#6B645B)] max-w-[420px]">
          {incomplete
            ? say('Not all photos are loaded yet. Matching photos appear here as soon as they are.')
            : onSearchMeaning
              ? say(
                  'No photo has these words. The search by meaning looks at what the photos show.'
                )
              : say(
                  'Your filters hide all photos. Try lowering the minimum rating or clearing the color/type filters.'
                )}
        </div>
        {onSearchMeaning && !incomplete ? (
          <button type="button" onClick={onSearchMeaning} className="btn btn--primary">
            {say('Search by meaning')}
          </button>
        ) : null}
        <button
          onClick={onReset}
          className="mt-1 px-3 py-2 rounded-md border border-[var(--border,#E1D3B9)] text-xs"
        >
          {say('Reset filters')}
        </button>
      </div>
    </div>
  )
}
