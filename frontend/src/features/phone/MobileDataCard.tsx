import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import OptionCards from '../../components/OptionCards'
import { formatBytes, formatClock } from '../../shared/format'
import { t } from '../../shared/i18n'
import { changeMobileData, lookAtNetwork, useMobileData } from '../../shared/mobileData'
import { allowMobileData, setMobileData, type MobileDataChoice } from '../../shared/offline'

const MB = 1024 * 1024
/** The app tells about the network and the settings, but not about each byte. */
const COUNT_AGAIN_MS = 5_000
/** A terabyte, which nobody reaches in a month. */
const MOST_MB = 1024 * 1024

const choices = (): { value: MobileDataChoice; title: string; text: string }[] => [
  { value: 'nothing', title: t('Nothing'), text: t('Changes wait until the next Wi-Fi.') },
  {
    value: 'lists',
    title: t('Changes and lists'),
    text: t('A few kilobytes. Pictures only if you ask for them.'),
  },
  {
    value: 'pictures',
    title: t('Also pictures, up to an amount'),
    text: t('Then only changes and lists until the next month.'),
  },
  { value: 'everything', title: t('Everything'), text: t('As with Wi-Fi.') },
]

/** What Arciva may use mobile data for, and how much it was this month. */
export default function MobileDataCard() {
  const data = useMobileData()
  const [amount, setAmount] = useState<string | null>(null)
  const change = useMutation({ mutationFn: changeMobileData })
  const isKnown = data !== null
  useEffect(() => {
    if (!isKnown) return
    const look = () => void lookAtNetwork().catch(console.error)
    look()
    const timer = setInterval(look, COUNT_AGAIN_MS)
    return () => clearInterval(timer)
  }, [isKnown])
  if (!data) return null
  const { used, limitBytes, allowed } = data
  const saveAmount = () => {
    // An empty field, a zero or a negative number changes nothing, and the old amount comes back.
    const megabytes = Number(amount)
    if (megabytes > 0)
      change.mutate(
        setMobileData('pictures', Math.min(Math.max(Math.round(megabytes), 1), MOST_MB) * MB)
      )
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
      <OptionCards
        legend={t('With mobile data')}
        legendHidden
        name="mobile-data"
        options={choices()}
        value={data.choice}
        disabled={change.isPending}
        onChange={(value) => change.mutate(setMobileData(value))}
      />
      {data.choice === 'pictures' ? (
        <label className="flex items-center gap-2 text-body">
          {t('Megabytes a month')}
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={MOST_MB}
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
                time: formatClock(new Date(allowed.until)),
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
