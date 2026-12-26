import SegmentedChoice from '../../components/SegmentedChoice'
import Loading from '../../components/Loading'
import type { ChartEdition } from '../../shared/api/colorProfiles'
import { DEFAULT_CORNERS, turnCorners } from './chartPlaces'
import { ChartPhoto } from './ChartPhoto'
import { ChartResult } from './ChartResult'
import { Extra } from './Extra'
import type { ColorChartState } from './useColorChart'
import { t } from '../../shared/i18n'

const EDITIONS: { value: ChartEdition; label: string }[] = [
  { value: 'current', label: t('Since Nov. 2014') },
  { value: 'before2014', label: t('Older') },
]

function State({ state }: { state: ColorChartState }) {
  const { chart, busy, error, corners, searchedCloser, search, setCorners } = state
  if (error)
    return (
      <div role="alert" className="message message--danger">
        <p>{t('Could not read the chart. {error}', { error })}</p>
        <button type="button" onClick={() => search(false)} className="btn btn--secondary mt-2">
          {t('Try again')}
        </button>
      </div>
    )
  if (busy && !chart?.reading) return <Loading>{t('Looking for the color chart…')}</Loading>
  if (chart?.reading) return null
  if (corners)
    return (
      <p className="message message--warning">
        {t(
          'This is no color chart. Drag the corners to those of the 24 patches, with dark skin first.'
        )}
      </p>
    )
  return (
    <div className="space-y-3">
      <p className="message message--warning">
        {chart?.miss === 'other-chart'
          ? t(
              'This is another kind of chart. Arciva knows the ColorChecker Classic with 24 patches, also in the Passport.'
            )
          : t('No ColorChecker Classic was found in this photo.')}
      </p>
      <div className="flex flex-wrap gap-2">
        {searchedCloser ? null : (
          <button type="button" onClick={() => search(true)} className="btn btn--secondary">
            {t('Look for a small chart')}
          </button>
        )}
        <button
          type="button"
          onClick={() => setCorners(DEFAULT_CORNERS)}
          className="btn btn--secondary"
        >
          {t('Mark it myself')}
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
          <Extra title={t('Correct the chart')}>
            <p className="field-hint">
              {t('Drag the round corners, if the marks do not lie on the patches.')}
            </p>
            <button
              type="button"
              onClick={() => setCorners(turnCorners(corners))}
              className="btn btn--secondary btn--compact"
            >
              {t('Turn the marks by a quarter')}
            </button>
            <div>
              <p className="field-label">{t('Chart made')}</p>
              <SegmentedChoice
                label={t('Chart made')}
                name="chart-edition"
                options={EDITIONS}
                value={edition}
                onChange={setEdition}
              />
              <p className="field-hint">{t('The date is on the back of the chart.')}</p>
            </div>
          </Extra>
        ) : null}
        {children}
      </div>
    </div>
  )
}
