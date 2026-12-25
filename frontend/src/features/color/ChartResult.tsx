import type { ChartReading } from '../../shared/api/colorProfiles'
import { cssColor, PATCH_NAMES, qualityOf, warningText } from './colorValues'

/** The patches as they should be (above) and as they are (below), and what that means. */
export function ChartResult({
  reading,
  shows,
}: {
  reading: ChartReading
  /** Pictures of films are not meant to have the colors of the chart. */
  shows: 'calibration' | 'colors'
}) {
  const calibrated = shows === 'calibration'
  const colors = calibrated ? reading.shown_calibrated : reading.shown_measured
  const quality = qualityOf(reading.average)
  return (
    <div className="space-y-3">
      <div>
        <ul
          aria-label="Patches of the chart"
          className="grid grid-cols-6 gap-1 rounded-tile bg-photo-backdrop p-1.5"
        >
          {reading.shown_wanted.map((wanted, patch) => {
            const difference = reading.differences[patch]
            const text = reading.used[patch]
              ? calibrated && difference !== null
                ? `difference ${difference.toFixed(1)}`
                : 'read'
              : 'left out'
            return (
              <li
                key={patch}
                title={`${PATCH_NAMES[patch]}: ${text}`}
                className={`aspect-square overflow-hidden rounded-sm ${
                  reading.used[patch] ? '' : 'opacity-30'
                }`}
              >
                <span className="sr-only">{`${PATCH_NAMES[patch]}: ${text}`}</span>
                <span
                  aria-hidden="true"
                  className="block h-1/2"
                  style={{ background: cssColor(wanted) }}
                />
                <span
                  aria-hidden="true"
                  className="block h-1/2"
                  style={{ background: cssColor(colors[patch]) }}
                />
              </li>
            )
          })}
        </ul>
        <p className="field-hint">
          {calibrated
            ? 'Top half: as it should be. Bottom half: with the calibration.'
            : 'Top half: the chart. Bottom half: this picture, with gray made neutral.'}
        </p>
      </div>
      {calibrated ? (
        <p className={`message ${quality.good ? 'message--success' : 'message--danger'}`}>
          {quality.text} On average {reading.average.toFixed(1)}, and {reading.before.toFixed(1)}{' '}
          without calibration.
        </p>
      ) : null}
      {reading.warnings.length ? (
        <ul className="message message--warning list-none space-y-1">
          {reading.warnings.map((warning) => (
            <li key={warning.kind}>{warningText(warning)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
