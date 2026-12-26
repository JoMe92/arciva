import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { formatBytes } from '../../shared/formatBytes'
import { t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'
import { changeMobileData, useMobileData } from '../../shared/mobileData'
import { allowMobileData, setMobileData, type MobileDataChoice } from '../../shared/offline'

const MB = 1024 * 1024

const choices = (): { value: MobileDataChoice; label: string; hint: string }[] => [
  { value: 'nothing', label: t('Nothing'), hint: t('Changes wait until the next Wi-Fi.') },
  {
    value: 'lists',
    label: t('Changes and lists'),
    hint: t('A few kilobytes. Pictures only if you ask for them.'),
  },
  {
    value: 'pictures',
    label: t('Also pictures, up to an amount'),
    hint: t('Then only changes and lists until the next month.'),
  },
  { value: 'everything', label: t('Everything'), hint: t('As with Wi-Fi.') },
]

/** What Arciva may use mobile data for, and how much it was this month. */
export default function MobileDataCard() {
  const data = useMobileData()
  const [amount, setAmount] = useState<string | null>(null)
  const change = useMutation({ mutationFn: changeMobileData })
  if (!data) return null
  const { used, limitBytes, allowed } = data
  const saveAmount = () => {
    const megabytes = Number(amount)
    if (amount !== null && megabytes > 0 && Number.isFinite(megabytes))
      change.mutate(setMobileData('pictures', Math.round(megabytes * MB)))
    setAmount(null)
  }
  return (
    <section
      aria-labelledby="mobile-data"
      className="max-w-xl space-y-3 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="mobile-data" className="text-subhead">
        {t('With mobile data')}
      </h2>
      <div role="radiogroup" aria-labelledby="mobile-data">
        {choices().map(({ value, label, hint }) => (
          <label key={value} className="flex min-h-control items-start gap-2.5 py-1.5 text-body">
            <input
              type="radio"
              name="mobile-data"
              checked={data.choice === value}
              disabled={change.isPending}
              onChange={() => change.mutate(setMobileData(value))}
              className="mt-1 accent-primary"
            />
            <span className="min-w-0">
              {label}
              <span className="block text-footnote text-text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </div>
      {data.choice === 'pictures' ? (
        <label className="flex items-center gap-2 text-body">
          {t('Megabytes a month')}
          <input
            type="number"
            inputMode="numeric"
            min={1}
            className="field w-28"
            value={amount ?? Math.round(limitBytes / MB)}
            onChange={({ target }) => setAmount(target.value)}
            onBlur={saveAmount}
            onKeyDown={(event) => event.key === 'Enter' && saveAmount()}
          />
        </label>
      ) : null}
      <p className="text-body">
        {data.choice === 'pictures'
          ? t('Used this month: {used} of {limit}', {
              used: formatBytes(used.total),
              limit: formatBytes(limitBytes),
            })
          : t('Used this month: {used}', { used: formatBytes(used.total) })}
        <span className="block text-footnote text-text-muted">
          {t('Pictures {pictures}, backup {uploads}. Your provider may count differently.', {
            pictures: formatBytes(used.pictures),
            uploads: formatBytes(used.uploads),
          })}
        </span>
      </p>
      {data.saver && data.choice !== 'nothing' ? (
        <p className="message">
          {t('The Data Saver of Android is on. Pictures wait, whatever you choose here.')}
        </p>
      ) : null}
      {allowed ? (
        <p className="message flex flex-wrap items-center justify-between gap-2">
          {allowed.until
            ? t('Mobile data is allowed until {time}.', {
                time: new Date(allowed.until).toLocaleTimeString(LOCALE, { timeStyle: 'short' }),
              })
            : t('Mobile data is allowed for the open project.')}
          <button
            type="button"
            className="btn btn--plain"
            onClick={() => change.mutate(allowMobileData({}))}
          >
            {t('Stop')}
          </button>
        </p>
      ) : null}
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
    </section>
  )
}
