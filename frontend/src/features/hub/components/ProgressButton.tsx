import type { ReactNode } from 'react'
import Popover from '../../../components/Popover'
import WarningIcon from '../../../shared/icons/WarningIcon'

export type ProgressSign = 'running' | 'paused' | 'done' | 'trouble'

/** The middle of the ring says what the color alone must not. */
const MARKS: Partial<Record<ProgressSign, string>> = {
  paused: 'M10 9.2v5.6M14 9.2v5.6',
  done: 'm8.6 12.3 2.4 2.3 4.4-5',
}

function Ring({ percent, sign }: { percent: number; sign: ProgressSign }) {
  if (sign === 'trouble')
    return <WarningIcon data-sign={sign} className="h-5 w-5 text-warning-text" />
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true" data-sign={sign}>
      <g strokeWidth="3" className="origin-center -rotate-90">
        <circle cx="12" cy="12" r="9" className="stroke-border" />
        <circle
          cx="12"
          cy="12"
          r="9"
          pathLength={100}
          strokeDasharray={`${percent} 100`}
          className="stroke-primary transition-[stroke-dasharray]"
        />
      </g>
      {MARKS[sign] ? (
        <path
          d={MARKS[sign]}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-text"
        />
      ) : null}
    </svg>
  )
}

/**
 * How far the work on photos is, in the header, where it covers nothing. This is the one place
 * of a long task: more about it opens from here, only on request, and closes back into it.
 */
export default function ProgressButton({
  percent,
  sign = 'running',
  text = '',
  unit,
  label,
  name,
  onOpenChange,
  children,
}: {
  percent: number
  sign?: ProgressSign
  text?: string
  /** Left out on phones, for the sake of the title. */
  unit: string
  label: string
  name: string
  onOpenChange?: (open: boolean) => void
  children: (close: () => void) => ReactNode
}) {
  return (
    <Popover
      data-progress
      label={label}
      name={name}
      onOpenChange={onOpenChange}
      className="btn btn--secondary btn--compact px-2.5 tabular-nums max-lg:min-h-control lg:px-3"
      button={
        <>
          <Ring percent={percent} sign={sign} />
          <span aria-hidden="true" className={`progress-text ${text ? '' : 'max-sm:hidden'}`}>
            {text}
            <span className="max-sm:hidden"> {unit}</span>
          </span>
        </>
      }
    >
      {children}
    </Popover>
  )
}
