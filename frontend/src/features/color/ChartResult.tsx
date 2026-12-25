import type { ChartReading } from '../../shared/api/colorProfiles'
import { cssColor, PATCH_NAMES, qualityOf, warningText } from './colorValues'
import { t } from '../../shared/i18n'
import { fixed } from '../../shared/language'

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
          aria-label={t('Patches of the chart')}
          className="grid grid-cols-6 gap-1 rounded-tile bg-photo-backdrop p-1.5"
        >
          {reading.shown_wanted.map((wanted, patch) => {
            const difference = reading.differences[patch]
            const text = reading.used[patch]
              ? calibrated && difference !== null
                ? t('difference {difference}', { difference: fixed(difference, 1) })
                : t('read')
              : t('left out')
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
            ? t('Top half: as it should be. Bottom half: with the calibration.')
            : t('Top half: the chart. Bottom half: this picture, with gray made neutral.')}
        </p>
      </div>
      {calibrated ? (
        <p className={`message ${quality.good ? 'message--success' : 'message--danger'}`}>
          {t('{text} On average {average}, and {before} without calibration.', {
            text: quality.text,
            average: fixed(reading.average, 1),
            before: fixed(reading.before, 1),
          })}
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
