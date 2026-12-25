import SegmentedChoice from '../../components/SegmentedChoice'
import type { ChartEdition } from '../../shared/api/colorProfiles'
import { DEFAULT_CORNERS, turnCorners } from './chartPlaces'
import { ChartPhoto } from './ChartPhoto'
import { ChartResult } from './ChartResult'
import type { ColorChartState } from './useColorChart'

const EDITIONS: { value: ChartEdition; label: string }[] = [
  { value: 'current', label: 'Since Nov. 2014' },
  { value: 'before2014', label: 'Older' },
]

function State({ state }: { state: ColorChartState }) {
  const { chart, busy, error, corners, searchedCloser, search, setCorners } = state
  if (error)
    return (
      <div role="alert" className="message message--danger">
        <p>Could not read the chart. {error}</p>
        <button type="button" onClick={() => search(false)} className="btn btn--plain">
          Try again
        </button>
      </div>
    )
  if (busy && !chart?.reading) return <p role="status">Looking for the color chart…</p>
  if (chart?.reading) return null
  if (corners)
    return (
      <p className="message message--warning">
        This is no color chart. Drag the corners to those of the 24 patches, with dark skin first.
      </p>
    )
  return (
    <div className="space-y-3">
      <p className="message message--warning">
        {chart?.miss === 'other-chart'
          ? 'This is another kind of chart. Arciva knows the ColorChecker Classic with 24 patches, also in the Passport.'
          : 'No ColorChecker Classic was found in this photo.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {searchedCloser ? null : (
          <button type="button" onClick={() => search(true)} className="btn btn--secondary">
            Look for a small chart
          </button>
        )}
        <button
          type="button"
          onClick={() => setCorners(DEFAULT_CORNERS)}
          className="btn btn--secondary"
        >
          Mark it myself
        </button>
      </div>
    </div>
  )
}

/** A photo with its color chart beside what was read in it. */
export function ChartFinder({
  src,
  state,
  shows,
  children,
}: {
  src: string
  state: ColorChartState
  shows: 'calibration' | 'colors'
  /** What to do with it, below the result. */
  children?: React.ReactNode
}) {
  const { chart, corners, setCorners, edition, setEdition, busy } = state
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <ChartPhoto src={src} corners={corners} used={chart?.reading?.used} onChange={setCorners} />
      <div className="min-w-0 space-y-4 text-body" aria-busy={busy}>
        <State state={state} />
        {chart?.reading ? (
          <div className={busy ? 'opacity-60' : ''}>
            <ChartResult reading={chart.reading} shows={shows} />
          </div>
        ) : null}
        {corners ? (
          <details className="rounded-card border border-border px-3">
            <summary className="flex min-h-control cursor-pointer items-center font-semibold">
              Correct the chart
            </summary>
            <div className="space-y-3 pb-3">
              <p className="field-hint">
                Drag the round corners, if the marks do not lie on the patches.
              </p>
              <button
                type="button"
                onClick={() => setCorners(turnCorners(corners))}
                className="btn btn--secondary btn--compact"
              >
                Turn the marks by a quarter
              </button>
              <div>
                <p className="field-label">Chart made</p>
                <SegmentedChoice
                  label="Chart made"
                  name="chart-edition"
                  options={EDITIONS}
                  value={edition}
                  onChange={setEdition}
                />
                <p className="field-hint">The date is on the back of the chart.</p>
              </div>
            </div>
          </details>
        ) : null}
        {children}
      </div>
    </div>
  )
}
