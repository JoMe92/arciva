import { useCallback, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import ModalShell from '../components/modals/ModalShell'
import NoticeBar, { type Notice } from '../components/NoticeBar'
import { countLabel, photoDateLabel } from '../features/hub/utils'
import { matchesKey, refreshThings } from '../features/things/keys'
import { CheckIcon } from '../features/workspace/components/icons'
import { withBase } from '../shared/api/base'
import { answerMatches, fetchMatches, thingPicture, type ThingMatch } from '../shared/api/things'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import PeopleIcon from '../shared/icons/PeopleIcon'
import { t } from '../shared/i18n'
import { formatNumber } from '../shared/format'

/** Other photos of a person or thing. The user says which of them are right. */
export default function WhereElse() {
  const { thingId = '' } = useParams()
  // Another thing starts without anything chosen.
  return <Matches key={thingId} thingId={thingId} />
}

function Matches({ thingId }: { thingId: string }) {
  const { compact, short } = useCompactLayout()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [everything, setEverything] = useState(false)
  const [chosen, setChosen] = useState<Set<string>>(() => new Set())
  const [large, setLarge] = useState<ThingMatch | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  const query = useQuery({
    queryKey: matchesKey(thingId, everything),
    queryFn: () => fetchMatches(thingId, everything),
    refetchOnWindowFocus: false,
  })
  const matches = query.data?.matches ?? []
  const subject = query.data?.subject
  const name = subject?.name
  const answer = useMutation({
    mutationFn: (same: boolean) =>
      answerMatches(thingId, { [same ? 'same' : 'different']: [...chosen] }),
    onSuccess: async (_, same) => {
      const count = countLabel(chosen.size)
      setChosen(new Set())
      await refreshThings(queryClient)
      setNotice({
        message: same
          ? t('{count} confirmed.', { count })
          : t('{count} will not be suggested again.', { count }),
      })
    },
    onError: (error) =>
      setNotice({
        message: t('Could not save this. {message}', { message: error.message }),
        failed: true,
      }),
  })
  const sections = [
    { title: t('Confirmed'), matches: matches.filter((match) => match.confirmed) },
    {
      title: t('Probably the same'),
      matches: matches.filter((match) => !match.confirmed && match.probable),
    },
    {
      title: t('Similar'),
      matches: matches.filter((match) => !match.confirmed && !match.probable),
    },
  ].filter((section) => section.matches.length)
  const toggle = (ids: string[], on: boolean) =>
    setChosen((previous) => {
      const next = new Set(previous)
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
      return next
    })

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Where else?')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-5">
          <div className="flex items-center gap-3">
            <img
              src={thingPicture(thingId)}
              alt={t('What you are looking for')}
              className="h-20 w-20 shrink-0 rounded-card border border-border object-cover"
            />
            <div className="min-w-0 flex-1">
              {compact ? null : <h1 className="text-title">{t('Where else?')}</h1>}
              <p className="truncate text-body font-semibold">{name ?? t('Without a name')}</p>
              {subject ? (
                <Link
                  to="/library"
                  state={{ subjects: [subject.id] }}
                  className="btn btn--plain btn--compact -ml-3"
                >
                  {t('Show in the library')}
                </Link>
              ) : null}
            </div>
          </div>
          {query.error ? (
            <div className="m-auto text-center text-body">
              <p role="alert">
                {t('Could not compare the photos. {message}', { message: query.error.message })}
              </p>
              <button type="button" onClick={() => query.refetch()} className="btn btn--plain">
                {t('Try again')}
              </button>
            </div>
          ) : query.isLoading ? (
            <p role="status" className="m-auto text-body text-text-muted">
              {t('Comparing your photos…')}
            </p>
          ) : (
            <>
              {sections.length ? (
                <p className="text-footnote text-text-muted">
                  {t(
                    'These are suggestions. Choose photos and say whether it is the same. Every answer makes the next ones better.'
                  )}
                </p>
              ) : (
                <div className="m-auto">
                  <EmptyState
                    icon={<PeopleIcon />}
                    title={t('Not found anywhere else')}
                    action={{ label: t('Back'), onSelect: () => navigate(-1) }}
                  >
                    {t(
                      'No other photo comes close enough. Only photos that Arciva has looked at can be found.'
                    )}
                  </EmptyState>
                </div>
              )}
              {sections.map((section) => {
                const ids = section.matches.map((match) => match.thing_id)
                const all = ids.every((id) => chosen.has(id))
                return (
                  <section key={section.title} aria-label={section.title} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-title2">
                        {section.title}{' '}
                        <span className="text-footnote font-normal text-text-muted">
                          {countLabel(ids.length)}
                        </span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => toggle(ids, !all)}
                        className="btn btn--plain btn--compact"
                      >
                        {all ? t('Select none') : t('Select all')}
                      </button>
                    </div>
                    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                      {section.matches.map((match) => (
                        <Tile
                          key={match.thing_id}
                          match={match}
                          chosen={chosen.has(match.thing_id)}
                          onToggle={(on) => toggle([match.thing_id], on)}
                          onOpen={() => setLarge(match)}
                        />
                      ))}
                    </ul>
                  </section>
                )
              })}
              <button
                type="button"
                aria-pressed={everything}
                title={t('If the kind was not recognised in another photo')}
                onClick={() => setEverything(!everything)}
                className="chip self-start"
              >
                {t('Compare with everything')}
              </button>
            </>
          )}
        </div>
      </main>
      {chosen.size ? (
        <div
          role="group"
          aria-label={t('Chosen photos')}
          className="safe-x safe-bottom flex-shrink-0 border-t border-border bg-surface"
        >
          <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-2 px-3 py-2 lg:px-6">
            <p className="min-w-20 flex-1 text-body font-semibold" aria-live="polite">
              {t('{size} selected', { size: formatNumber(chosen.size) })}
            </p>
            <button
              type="button"
              disabled={answer.isPending}
              onClick={() => answer.mutate(false)}
              className="btn btn--secondary"
            >
              {t('Not {value}', { value: name ?? t('the same') })}
            </button>
            <button
              type="button"
              disabled={answer.isPending}
              onClick={() => answer.mutate(true)}
              className="btn btn--primary"
            >
              {name ? t('This is {name}', { name }) : t('The same')}
            </button>
          </div>
        </div>
      ) : null}
      {compact && (short || !chosen.size) ? <BottomNav /> : null}
      {large ? (
        <ModalShell
          title={large.asset.original_filename}
          subtitle={photoDateLabel(large.asset)}
          onClose={() => setLarge(null)}
          wide
        >
          <img
            src={withBase(large.asset.preview_url ?? large.asset.grid_url) ?? undefined}
            alt={large.asset.original_filename}
            className="mx-auto h-full max-w-full object-contain"
          />
        </ModalShell>
      ) : null}
      {notice ? <NoticeBar notice={notice} onClose={closeNotice} /> : null}
    </div>
  )
}

function Tile({
  match,
  chosen,
  onToggle,
  onOpen,
}: {
  match: ThingMatch
  chosen: boolean
  onToggle: (on: boolean) => void
  onOpen: () => void
}) {
  const { original_filename: filename } = match.asset
  return (
    <li className="space-y-1">
      <button
        type="button"
        aria-pressed={chosen}
        aria-label={t('Select {filename}', { filename })}
        onClick={() => onToggle(!chosen)}
        className={`relative block aspect-square w-full overflow-hidden rounded-tile bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${chosen ? 'ring-2 ring-primary' : ''}`}
      >
        {/* The part with the person or thing, as it is small in many photos. */}
        <img
          src={thingPicture(match.thing_id)}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
        <span
          aria-hidden="true"
          className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-on-photo text-on-photo ${chosen ? 'bg-primary' : 'bg-photo-control'}`}
        >
          {chosen ? <CheckIcon className="h-4 w-4" /> : null}
        </span>
      </button>
      <button
        type="button"
        onClick={onOpen}
        title={t('Show {filename}', { filename })}
        aria-label={t('Show {filename}', { filename })}
        className="btn btn--plain btn--compact w-full px-0"
      >
        <span className="truncate">{photoDateLabel(match.asset)}</span>
      </button>
    </li>
  )
}
