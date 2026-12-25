/** How far the work on photos is, in the header, where it covers nothing. */
export default function ProgressButton({
  percent,
  text,
  unit,
  label,
  open,
  onClick,
}: {
  percent: number
  text: string
  /** Left out on phones, for the sake of the title. */
  unit: string
  label: string
  open: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-progress
      onClick={onClick}
      aria-expanded={open}
      aria-label={label}
      title={label}
      className="inline-flex h-control flex-shrink-0 items-center justify-center gap-2 rounded-full border border-border bg-surface px-2.5 text-[13px] font-medium tabular-nums text-text lg:h-9 lg:px-3"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 -rotate-90" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" strokeWidth="3" className="stroke-border" />
        <circle
          cx="12"
          cy="12"
          r="9"
          strokeWidth="3"
          pathLength={100}
          strokeDasharray={`${percent} 100`}
          className="stroke-primary transition-[stroke-dasharray]"
        />
      </svg>
      <span aria-hidden="true">
        {text}
        <span className="max-sm:hidden">{unit}</span>
      </span>
    </button>
  )
}
