import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  fetchImageHubAssets,
  type ImageHubAssetFilters,
  type ImageHubDateBucket,
} from '../../../shared/api/hub'
import { ChevronRightIcon } from '../../workspace/components/icons'
import { localizedMonthLabel } from '../../workspace/utils'
import { formatCount, formatDate, formatMonthYear } from '../../../shared/format'
import { useNoConnection } from '../../../shared/hooks/useNoConnection'
import { t } from '../../../shared/i18n'
import LoadFailed from '../../../components/LoadFailed'

type DateSelection = { year?: number; month?: number; day?: number }

type DateTreeProps = {
  filtersPayload?: ImageHubAssetFilters
  selection: DateSelection
  onSelect: (next: DateSelection) => void
}

/** The date of a year, a month or a day in the tree. */
const dateOf = ({ year, month, day }: ImageHubDateBucket): DateSelection => ({
  year,
  ...(month ? { month } : {}),
  ...(day ? { day } : {}),
})

const labelOf = ({ year, month, day }: DateSelection) => {
  if (day) return String(day)
  return month ? localizedMonthLabel(new Date(year!, month - 1)) : String(year)
}

/** With its month and year, for the title and those who do not see the tree. */
const fullLabel = ({ year, month, day }: DateSelection) => {
  if (!month) return String(year)
  const date = new Date(year!, month - 1, day ?? 1)
  return day ? formatDate(date) : formatMonthYear(date)
}

/** Years, months, days. */
const DAYS = 2
const ROW = 'flex items-center pr-3 text-body hover:bg-surface-hover'
const CHOSEN = 'bg-surface-muted font-semibold'

/** Years with their months and days, each loaded once it is opened. */
export default function DateTree(props: DateTreeProps) {
  const { selection, onSelect } = props
  return (
    <>
      <button
        type="button"
        aria-current={selection.year ? undefined : 'true'}
        onClick={() => onSelect({})}
        className={`h-control w-full flex-shrink-0 px-9 text-left text-body hover:bg-surface-hover lg:h-control-compact ${selection.year ? '' : CHOSEN}`}
      >
        {t('All dates')}
      </button>
      <DateList {...props} within={{}} depth={0} />
    </>
  )
}

function DateList({
  within,
  depth,
  ...props
}: DateTreeProps & { within: DateSelection; depth: number }) {
  const { filtersPayload, selection, onSelect } = props
  const {
    data: buckets,
    isPending,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ['imagehub-tree', within.year, within.month, filtersPayload],
    queryFn: async () => {
      const page = await fetchImageHubAssets({
        mode: 'date',
        year: within.year,
        month: within.month,
        limit: 0,
        filters: filtersPayload,
      })
      return page.buckets ?? []
    },
  })
  const noConnection = useNoConnection()
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const note = 'px-9 py-2 text-caption text-text-muted'

  if (isPending)
    return (
      <p role="status" className={note}>
        {noConnection ? t('No connection') : t('Loading dates…')}
      </p>
    )
  if (error)
    return (
      <LoadFailed onRetry={refetch} busy={isFetching} className="m-4">
        {t('The dates could not be loaded. {message}', { message: error.message })}
      </LoadFailed>
    )
  if (!buckets?.length) return <p className={note}>{t('No dates found')}</p>

  return (
    <ul>
      {buckets.map((bucket) => {
        const date = dateOf(bucket)
        const leaf = depth === DAYS
        const inside =
          selection.year === date.year && (!date.month || selection.month === date.month)
        const chosen = inside && selection.month === date.month && selection.day === date.day
        // The way to the chosen date is open.
        const open = toggled[bucket.key] ?? inside
        return (
          <li key={bucket.key}>
            <div className={`${ROW} ${chosen ? CHOSEN : ''}`} style={{ paddingLeft: depth * 16 }}>
              {leaf ? (
                <span className="w-9 flex-shrink-0" />
              ) : (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={t('Dates in {name}', { name: fullLabel(date) })}
                  title={t('Dates in {name}', { name: fullLabel(date) })}
                  onClick={() => setToggled({ ...toggled, [bucket.key]: !open })}
                  className="flex h-control w-9 flex-shrink-0 items-center justify-center lg:h-control-compact"
                >
                  <ChevronRightIcon
                    className={`h-3 w-3 transition-transform ${open ? 'rotate-90' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}
              <button
                type="button"
                aria-current={chosen ? 'true' : undefined}
                title={fullLabel(date)}
                onClick={() => onSelect(date)}
                className="flex h-control min-w-0 flex-1 items-center gap-2 text-left lg:h-control-compact"
              >
                <span className="truncate">{labelOf(date)}</span>
                <span className="ml-auto flex-shrink-0 text-caption font-normal text-text-muted">
                  {formatCount(bucket.asset_count)}
                </span>
              </button>
            </div>
            {open && !leaf ? <DateList {...props} within={date} depth={depth + 1} /> : null}
          </li>
        )
      })}
    </ul>
  )
}
