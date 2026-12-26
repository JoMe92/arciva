import { useState } from 'react'
import { timeLeft } from '../../shared/format'

type Sample = { at: number; left: number }

/** Older measurements say little: the photos of a card differ in size. */
const WINDOW_MS = 120_000
/** Before this, the estimate would jump. */
const ENOUGH_MS = 15_000

export function addSample(samples: Sample[], sample: Sample): Sample[] {
  const last = samples.at(-1)
  if (last && sample.at <= last.at) return samples
  // More photos arrived, so the count no longer tells how fast it is.
  if (last && sample.left > last.left) return [sample]
  return [...samples.filter(({ at }) => at >= sample.at - WINDOW_MS), sample]
}

export function secondsLeft(samples: Sample[]): number | null {
  const first = samples[0]
  const last = samples.at(-1)
  if (!first || !last || last.at - first.at < ENOUGH_MS || first.left <= last.left) return null
  return ((last.at - first.at) / (first.left - last.left)) * (last.left / 1000)
}

/** How long the rest takes at the pace of the last two minutes. Null until it is known. */
export function useTimeLeft(task: string | null, left: number, at: number): string | null {
  const [measured, setMeasured] = useState<{ task: string | null; samples: Sample[] }>({
    task: null,
    samples: [],
  })
  const earlier = measured.task === task ? measured.samples : []
  const samples = task && at ? addSample(earlier, { at, left }) : earlier
  if (measured.task !== task || samples !== earlier) setMeasured({ task, samples })
  const seconds = secondsLeft(samples)
  return task && seconds !== null ? timeLeft(seconds) : null
}
