import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import PageTitle from '../components/PageTitle'
import { SparkIcon } from '../features/ai/SparkIcon'
import OneByOne from '../features/hub/components/OneByOne'
import { fetchSortOut, type SortOut as Groups, type SortOutGroup } from '../shared/api/discard'
import type { ImageHubAssetFilters } from '../shared/api/hub'
import { countPhotos } from '../shared/countPhotos'
import { formatBytes } from '../shared/formatBytes'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { useServerCan } from '../shared/hooks/useServerCan'
import { PhoneIcon } from '../shared/icons/PhoneIcon'
import { t } from '../shared/i18n'

type GroupKey = 'suggested' | 'screenshot' | 'document' | 'note' | 'received'

/** What the library shows for each group. The same objects, so that nothing loads twice. */
const FILTERS: Record<GroupKey, ImageHubAssetFilters> = {
  suggested: { aiDiscards: true },
  screenshot: { source: 'phone:screenshot' },
  document: { source: 'phone:document' },
  note: { source: 'phone:note' },
  received: { source: 'phone:received' },
}
const UNKNOWN: ImageHubAssetFilters = { source: 'unknown' }
const TITLES: Record<GroupKey, string> = {
  suggested: t('Suggested to delete'),
  screenshot: t('Screenshots'),
  document: t('Documents'),
  note: t('Notes', undefined, 'kind'),
  received: t('Received pictures'),
}
const HINTS: Partial<Record<GroupKey, string>> = {
  suggested: t('Phone photos that you will hardly miss, in the opinion of the AI.'),
  document: t('Look closely: a photo may be the only copy.'),
}
const KINDS = ['screenshot', 'document', 'note', 'received'] as const

const pad = (number: number) => String(number).padStart(2, '0')
function oneYearAgo() {
  const day = new Date()
  day.setFullYear(day.getFullYear() - 1)
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}
const sizeOf = ({ photos, bytes }: SortOutGroup) => `${countPhotos(photos)} · ${formatBytes(bytes)}`

function Card({
  title,
  size,
  hint,
  icon,
  children,
}: {
  title: string
  size?: string
  hint?: string
  icon?: ReactNode
  children: ReactNode
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 text-body"
    >
      <h2 className="flex items-center gap-2 text-subhead">
        {icon}
        {title}
      </h2>
      {size ? <p>{size}</p> : null}
      {hint ? <p className="text-footnote text-text-muted">{hint}</p> : null}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">{children}</div>
    </section>
  )
}

function Cards({ data, onOpen }: { data: Groups; onOpen: (key: GroupKey) => void }) {
  const groups: [GroupKey, SortOutGroup | undefined][] = [
    ['suggested', data.suggested],
    ...KINDS.map((kind): [GroupKey, SortOutGroup | undefined] => [kind, data.kinds[kind]]),
  ]
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {groups.map(([key, group]) =>
        group?.photos ? (
          <Card
            key={key}
            title={TITLES[key]}
            size={sizeOf(group)}
            hint={HINTS[key]}
            icon={
              key === 'suggested' ? <SparkIcon className="h-4 w-4 flex-shrink-0 text-ai" /> : null
            }
          >
            <Link
              to="/library"
              state={FILTERS[key]}
              aria-label={t('Show all: {title}', { title: TITLES[key] })}
              className="btn btn--secondary"
            >
              {t('Show all')}
            </Link>
            <button
              type="button"
              aria-label={t('One by one: {title}', { title: TITLES[key] })}
              onClick={() => onOpen(key)}
              className="btn btn--secondary"
            >
              {t('One by one')}
            </button>
            {key === 'screenshot' ? (
              <Link
                to="/library"
                state={{ ...FILTERS[key], dateTo: oneYearAgo() }}
                className="btn btn--plain"
              >
                {t('Older than a year')}
              </Link>
            ) : null}
          </Card>
        ) : null
      )}
      {data.unknown.photos ? (
        <Card
          title={t('Unknown origin')}
          size={sizeOf(data.unknown)}
          hint={t(
            'Arciva cannot tell whether these photos are from your phone. They came with an earlier version of the app, or a restored backup did not know them. Select those from your phone and all others, and say so under “More”. Until then, the AI does not look at them.'
          )}
        >
          <Link
            to="/library"
            state={UNKNOWN}
            aria-label={t('Show all: {title}', { title: t('Unknown origin') })}
            className="btn btn--secondary"
          >
            {t('Show all')}
          </Link>
        </Card>
      ) : null}
      <Card
        title={t('Several shots of a scene')}
        hint={t('Arciva suggests the best one of each group. This needs no AI.')}
      >
        <Link to="/similar" className="btn btn--secondary">
          {t('Similar photos')}
        </Link>
      </Card>
    </div>
  )
}

/** Phone photos that could go, in groups. The library and the trash do the rest. */
export default function SortOut() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const location = useLocation()
  const can = useServerCan('phone-ai')
  const { data, error, refetch } = useQuery({
    queryKey: ['imagehub-sort-out'],
    queryFn: fetchSortOut,
    enabled: can !== false,
    refetchOnMount: 'always',
  })
  // A step in the history, so that the back gesture closes it.
  const open = (location.state as { oneByOne?: GroupKey } | null)?.oneByOne
  const shown = can && open && open in FILTERS ? open : null

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Sort out phone photos')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-4">
          <PageTitle>{t('Sort out phone photos')}</PageTitle>
          {can === false ? (
            <div className="m-auto">
              <EmptyState icon={<PhoneIcon />} title={t('Your server is older than this page')}>
                {t('Update Arciva on the server to sort out the photos of your phone here.')}
              </EmptyState>
            </div>
          ) : data ? (
            data.everything.photos || data.unknown.photos ? (
              <>
                {data.everything.photos ? (
                  <p className="text-body text-text-muted">
                    {t(
                      '{size} from your phone. Nothing is deleted until you move it to the trash.',
                      {
                        size: sizeOf(data.everything),
                      }
                    )}
                  </p>
                ) : null}
                <Cards
                  data={data}
                  onOpen={(oneByOne) => navigate(location.pathname, { state: { oneByOne } })}
                />
              </>
            ) : (
              <div className="m-auto">
                <EmptyState icon={<PhoneIcon />} title={t('No photos of a phone yet')}>
                  {t('Photos that the backup of the app sends appear here in groups.')}
                </EmptyState>
              </div>
            )
          ) : error ? (
            <div className="m-auto text-center text-body">
              <p role="alert">{error.message}</p>
              <button type="button" onClick={() => void refetch()} className="btn btn--secondary">
                {t('Try again')}
              </button>
            </div>
          ) : (
            <Loading>{t('Loading the groups…')}</Loading>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
      {shown ? (
        <OneByOne
          key={shown}
          title={TITLES[shown]}
          filters={FILTERS[shown]}
          onClose={() => navigate(-1)}
        />
      ) : null}
    </div>
  )
}
