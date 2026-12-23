import StoneTrailIcon from './StoneTrailIcon'

type StoneTrailLogoProps = {
  /** Additional classes for layout contexts (e.g., flex ordering). */
  className?: string
  /** Wordmark. The icon is always described as “logo” for screen readers. */
  title?: string
  /** A concise slogan shown beneath the wordmark. */
  slogan?: string
  /** Hide the wordmark when space is constrained. */
  showLabel?: boolean
}

/**
 * The Archiver logo (three pebbles inside a ring) with the wordmark and an optional
 * slogan. It is static: no hover or pointer affordances.
 */
export function StoneTrailLogo({
  className = '',
  title = 'Archiver',
  slogan,
  showLabel = true,
}: StoneTrailLogoProps) {
  return (
    <div
      role="img"
      aria-label={`${title} logo`}
      className={`stone-trail-logo inline-flex items-center gap-2 select-none font-semibold text-[var(--stone-trail-mark-text,#1F1E1B)] cursor-default ${className}`}
    >
      <span aria-hidden className="inline-flex h-10 w-10 items-center justify-center">
        <StoneTrailIcon size={showLabel ? 38 : 34} title={`${title} logo`} />
      </span>
      {showLabel ? (
        <span
          className="stone-trail-logo__label flex flex-col gap-0.5 text-left text-[15px] tracking-tight leading-tight"
          aria-hidden
        >
          <span className="font-semibold">{title}</span>
          {slogan ? (
            <span className="stone-trail-logo__slogan text-[10px] font-normal uppercase tracking-[0.2em] leading-tight text-[var(--text-muted,#6B645B)]">
              {slogan}
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  )
}

export default StoneTrailLogo
