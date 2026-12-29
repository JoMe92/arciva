import React, { useEffect, useState, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { ColorTag, Photo } from '../types'
import { COLOR_MAP } from '../utils'
import { RawPlaceholderFrame } from '../../../components/RawPlaceholder'
import DialogHeader from '../../../components/DialogHeader'
import { useAgentShown } from '../../agent/agentStore'
import { useDialogFocus } from '../../../shared/hooks/useDialogFocus'
import { useReportDialog } from '../../../shared/openDialogs'
import { trapTab } from '../../../shared/trapTab'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import { colorName } from '../../../shared/colorName'
import { formatNumber } from '../../../shared/format'
import { count, t as say } from '../../../shared/i18n'

export function CountBadge({ count, className = '' }: { count: number; className?: string }) {
  return <span className={`badge tabular-nums ${className}`}>{formatNumber(count)}</span>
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
  /** As a sheet it has its full height at once. It stands at the bottom, so tabs in it would move. */
  steady?: boolean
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
  steady = false,
}: OverlayDialogProps) {
  const { compact } = useCompactLayout()
  const panelRef = useRef<HTMLDivElement | null>(null)
  const chatBeside = useAgentShown()
  useReportDialog(title, false, panelRef)
  useDialogFocus(panelRef)
  const anchored = Boolean(anchorRect) && !compact

  // Keep the popover inside the viewport whatever its anchor and size are.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel || !anchored || !anchorRect) return
    const margin = 16
    const width = panel.offsetWidth
    // The assistant takes a part of the window, and the backdrop leaves it free.
    const room = panel.parentElement?.clientWidth || window.innerWidth
    const left = Math.min(anchorRect.right - width, room - width - margin)
    const top = anchorRect.bottom + 12
    panel.style.left = `${Math.max(margin, left)}px`
    panel.style.top = `${top}px`
    panel.style.maxHeight = `${Math.max(200, window.innerHeight - top - margin)}px`
  }, [anchored, anchorRect, chatBeside])

  const backdropClass = compact
    ? 'flex items-end justify-center bg-black/40'
    : anchored
      ? 'bg-black/20'
      : 'flex items-center justify-center bg-black/20 px-4 py-8'
  const panelClass = compact
    ? `sheet-in ${steady ? 'h-[85dvh]' : 'max-h-[85dvh]'} w-full max-w-xl rounded-t-3xl text-[14px]`
    : `w-full ${maxWidthClass} rounded-card text-[12px] ${anchored ? 'absolute' : 'max-h-full'}`

  return createPortal(
    <div
      className={`fixed inset-0 z-[70] ${backdropClass}`}
      data-assistant="beside"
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
        aria-modal={!chatBeside}
        aria-label={title}
        tabIndex={-1}
        className={`flex flex-col overflow-hidden border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-xl outline-none ${panelClass}`}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          trapTab(event, panelRef.current)
          if (event.key !== 'Escape') return
          event.stopPropagation()
          onClose()
        }}
      >
        <DialogHeader
          title={title}
          onClose={onClose}
          actions={headerAction}
          assistant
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

/** Stars stay separate touch targets even when a comparison column needs two rows. */
export function RatingStars({
  rating,
  suggested = 0,
  compare = false,
  onRate,
}: {
  rating: Photo['rating']
  suggested?: number
  compare?: boolean
  onRate: (rating: Photo['rating']) => void
}) {
  const active = compare ? 'text-[#E0A27F]' : 'text-primary'
  const idle = compare ? 'text-white/45' : 'text-border-strong'
  return (
    <div role="group" aria-label={say('Rating')} className="flex min-w-0 flex-wrap justify-center">
      {([1, 2, 3, 4, 5] as const).map((value) => {
        const label = count(value, 'Rate {n} star', 'Rate {n} stars')
        const filled = rating >= value
        const color = filled ? active : suggested >= value ? 'text-ai' : idle
        return (
          <button
            key={value}
            type="button"
            onClick={() => onRate(rating === value ? 0 : value)}
            aria-label={label}
            title={label}
            aria-pressed={filled}
            className={`inline-flex size-rating shrink-0 items-center justify-center ${color}`}
          >
            <StarIcon filled={filled} className={compare ? 'size-5' : 'size-6'} />
          </button>
        )
      })}
    </div>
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
        className={`inline-flex items-center justify-center rounded-full ${large ? 'size-rating border border-[var(--border,#E1D3B9)]' : 'h-6 w-6'}`}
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
  muted: '',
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
    <span className={`badge ${BADGE_TONE_STYLES[tone]}`} aria-label={ariaLabel ?? label}>
      {icon ? <span aria-hidden>{icon}</span> : null}
      <span>{label}</span>
    </span>
  )
}

export { default as NoResults } from '../../../components/NoResults'
