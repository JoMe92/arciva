import { CopyIcon, PasteIcon } from './icons'
import { ResetIcon } from './QuickFixSlider'
import { keyLabel } from '../../../shared/keyboard'
import { t } from '../../../shared/i18n'

export function UndoIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
    </svg>
  )
}

/** What concerns all edits, above the tools. It stays in sight while the tools scroll. */
export function EditActions({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCopy,
  painted = false,
  onPaste,
  versions,
  reset,
  busy,
}: {
  canUndo?: boolean
  canRedo?: boolean
  onUndo?: () => void
  onRedo?: () => void
  /** Undefined without edits. */
  onCopy?: () => void
  /** The photo has layers that belong to its places. */
  painted?: boolean
  /** Undefined while nothing was copied. */
  onPaste?: () => void
  /** The button for them, beside the one that resets. */
  versions?: React.ReactNode
  /** Why nothing can be reset, or what happens. */
  reset: { label: string; hint: string; onReset?: () => void }
  busy: boolean
}) {
  const history = [
    {
      label: t('Undo'),
      title: keyLabel(t('Undo (Ctrl+Z)')),
      icon: <UndoIcon className="h-4 w-4" />,
      onSelect: canUndo ? onUndo : undefined,
    },
    {
      label: t('Redo'),
      title: keyLabel(t('Redo (Ctrl+Shift+Z)')),
      icon: <UndoIcon className="h-4 w-4 -scale-x-100" />,
      onSelect: canRedo ? onRedo : undefined,
    },
  ]
  const transfer = [
    {
      label: t('Copy edits'),
      verb: t('Copy'),
      title: onCopy
        ? t('Copy edits (C)')
        : painted
          ? t('Painted layers cannot be copied.')
          : t('There are no edits to copy.'),
      Icon: CopyIcon,
      onSelect: onCopy,
    },
    {
      label: t('Paste edits'),
      verb: t('Paste'),
      title: onPaste ? t('Paste edits (V)') : t('Copy the edits of a photo first.'),
      Icon: PasteIcon,
      onSelect: onPaste,
    },
  ]
  return (
    <div
      role="group"
      aria-label={t('All edits')}
      className="wide-bar @container relative flex-shrink-0 border-b border-border px-3 py-1.5"
    >
      <div className="flex items-center gap-1">
        {history.map(({ label, title, icon, onSelect }) => (
          <button
            key={label}
            type="button"
            disabled={!onSelect}
            onClick={onSelect}
            aria-label={label}
            title={title}
            className="icon-button"
          >
            {icon}
          </button>
        ))}
        {/* Versions and the reset count can leave different amounts of room in the same panel. */}
        <div className="@container/transfer flex min-w-[4.75rem] flex-1 gap-1 pointer-coarse:min-w-[5.75rem]">
          {transfer.map(({ label, verb, title, Icon, onSelect }) => (
            <button
              key={label}
              type="button"
              disabled={!onSelect}
              onClick={onSelect}
              aria-label={label}
              title={title}
              className="icon-button gap-1 text-footnote font-semibold @min-[10.5rem]/transfer:w-auto @min-[10.5rem]/transfer:px-2"
            >
              <Icon
                aria-hidden="true"
                className="size-5 @min-[10.5rem]/transfer:hidden @min-[13.5rem]/transfer:block @min-[13.5rem]/transfer:size-4"
              />
              <span className="hidden @min-[10.5rem]/transfer:inline">{verb}</span>
            </button>
          ))}
        </div>
        <div className="flex min-w-0 items-center gap-1">
          {versions}
          <button
            type="button"
            disabled={!reset.onReset}
            onClick={reset.onReset}
            aria-label={reset.label}
            title={reset.hint}
            className="btn btn--secondary btn--compact w-9 min-w-0 shrink-0 px-0 @min-[26.5rem]:w-auto @min-[26.5rem]:shrink @min-[26.5rem]:px-3"
          >
            <ResetIcon className="h-4 w-4 @min-[26.5rem]:hidden" />
            <span className="hidden truncate @min-[26.5rem]:inline">{reset.label}</span>
          </button>
        </div>
      </div>
      {/* It takes no room, so that the sliders do not move. */}
      <span role="status" className="sr-only">
        {busy ? t('Updating the photo…') : ''}
      </span>
      {busy ? (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-px h-0.5 animate-pulse bg-primary motion-reduce:animate-none"
        />
      ) : null}
    </div>
  )
}
