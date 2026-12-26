import type { Catalog } from '../../shared/api/moves'
import { countLabel } from '../hub/utils'
import { ChevronRightIcon } from '../workspace/components/icons'
import { leftLabel } from './apps'
import { fromServer, t } from '../../shared/i18n'
import { formatNumber, formatPercent } from '../../shared/format'

const SHOWN_FOLDERS = 5

/** How far the catalog is read, and what is in it. */
export default function CatalogCard({
  sent,
  catalog,
  wantsPhotos,
}: {
  /** From 0 to 1 while the catalog is sent. */
  sent: number | null
  catalog: Catalog | undefined
  wantsPhotos: boolean
}) {
  if (sent === null && !catalog) return null
  const box =
    'rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] p-4 text-sm'
  if (sent !== null || catalog?.state === 'reading') {
    const share = sent ?? 1
    const sending = share < 1
    return (
      <section role="status" className={`${box} space-y-2`}>
        <p className="font-semibold">
          {sending ? t('Sending the catalog…') : t('Reading the catalog…')}
        </p>
        {sending ? (
          <>
            <progress aria-label={t('Sent of the catalog')} value={share} />
            <p className="text-footnote tabular-nums text-text-muted">{formatPercent(share)}</p>
          </>
        ) : (
          <div
            role="progressbar"
            aria-label={t('Reading the catalog…')}
            className="progress-unknown"
          />
        )}
        <p className="text-text-muted">
          {t(
            'A large catalog takes a few minutes. You can choose the folder with your photos already.'
          )}
        </p>
      </section>
    )
  }
  if (!catalog) return null
  if (catalog.state === 'failed' || !catalog.summary)
    return (
      <p role="alert" className="text-sm text-[var(--danger,#C73A37)]">
        {catalog.name}: {fromServer(catalog.problem ?? 'The catalog could not be read.')}
      </p>
    )

  const { summary } = catalog
  const facts: [string, number][] = [
    [t('Albums'), summary.albums],
    [t('Rated'), summary.rated],
    [t('Flagged'), summary.flagged],
    [t('Color labels'), summary.labelled],
    [t('With keywords'), summary.with_keywords],
    [t('Edited'), summary.edited],
    [t('Virtual copies'), summary.copies],
  ]
  const left = Object.entries(summary.left)
  return (
    <section className={box} aria-label={t('Catalog')}>
      <h2 className="break-words text-base font-semibold">
        {catalog.name}: {countLabel(summary.photos)}
      </h2>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-[var(--text-muted,#6B645B)]">{label}</dt>
            <dd className="font-semibold">{formatNumber(value)}</dd>
          </div>
        ))}
      </dl>
      {left.length ? (
        <details className="group mt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
            <ChevronRightIcon
              className="h-4 w-4 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
            {t('What stays behind')}
          </summary>
          <ul className="space-y-0.5 text-[var(--text-muted,#6B645B)]">
            {left.map(([key, count]) => (
              <li key={key}>
                {leftLabel(key)}: {formatNumber(count)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {wantsPhotos ? (
        <div className="mt-3 rounded-xl bg-[var(--sand-100,#F3EBDD)] p-3">
          <p className="font-semibold">{t('Now choose the folder with the photos.')}</p>
          {summary.folders.length ? (
            <>
              <p>{t('The catalog has them here:')}</p>
              <ul>
                {summary.folders.slice(0, SHOWN_FOLDERS).map(({ path, photos }) => (
                  <li key={path} className="break-all">
                    {path} ({formatNumber(photos)})
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
