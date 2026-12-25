import { CloseIcon } from '../components/icons'
import FilmIcon from '../../../shared/icons/FilmIcon'

/** Says that the film studio is on, and develops all scans at once. */
export function FilmBar({
  total,
  open,
  progress,
  soFar = '',
  onDevelop,
  onClose,
}: {
  /** Photos that are shown. */
  total: number
  /** Those that are not developed. */
  open: number
  progress: { done: number; all: number } | null
  /** Follows the numbers while more photos may come. */
  soFar?: string
  onDevelop: () => void
  onClose: () => void
}) {
  return (
    <section
      aria-label="Film studio"
      className="safe-x flex shrink-0 items-center gap-2 border-b border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] py-1 text-sm text-[var(--text,#1F1E1B)]"
    >
      <FilmIcon className="ml-4 h-5 w-5 shrink-0" />
      <p className="min-w-0 flex-1 truncate">
        <strong className="font-semibold">Film studio</strong>
        <span className="text-[var(--text-muted,#6B645B)]" role="status">
          {progress
            ? ` · ${progress.done} of ${progress.all}…`
            : ` · ${total - open} of ${total} developed${soFar}`}
        </span>
      </p>
      {open ? (
        <button
          type="button"
          onClick={onDevelop}
          disabled={Boolean(progress)}
          title="Turns all scans that are not developed into photos"
          className="btn btn--secondary btn--compact shrink-0"
        >
          {progress ? 'Developing…' : open === total ? 'Develop all' : `Develop the other ${open}`}
        </button>
      ) : null}
      <button
        type="button"
        onClick={onClose}
        aria-label="Leave film studio"
        title="Leave film studio (N)"
        className="icon-button mr-1"
      >
        <CloseIcon className="h-5 w-5" aria-hidden="true" />
      </button>
    </section>
  )
}
