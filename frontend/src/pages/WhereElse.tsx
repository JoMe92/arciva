import Section from '../components/Section'
import { useCallback, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import NoConnection from '../components/NoConnection'
import NoticeBar, { type Notice } from '../components/NoticeBar'
import ProgressState from '../components/ProgressState'
import PageTitle from '../components/PageTitle'
import { SelectedAtBottom, SelectedAtTop, type SelectedAction } from '../components/SelectedPhotos'
import { countLabel } from '../features/hub/utils'
import PhotoTile, { LargePhoto, PHOTO_TILES } from '../features/things/PhotoTile'
import { matchesKey, refreshThings } from '../features/things/keys'
import { CheckIcon, CloseIcon } from '../features/workspace/components/icons'
import { answerMatches, fetchMatches, thingPicture, type ThingMatch } from '../shared/api/things'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { useNoConnection } from '../shared/hooks/useNoConnection'
import { useSeconds } from '../shared/hooks/useSeconds'
import PeopleIcon from '../shared/icons/PeopleIcon'
import { count, t } from '../shared/i18n'
import LoadFailed from '../components/LoadFailed'

/** Other photos of a person or thing. The user says which of them are right. */
export default function WhereElse() {
  const { thingId = '' } = useParams()
  // Another thing starts without anything selected.
  return <Matches key={thingId} thingId={thingId} />
}

/** Matches arrive all at once, so only the wait can be measured. */
function ComparingPhotos() {
  const [since] = useState(() => Date.now())
  const seconds = useSeconds(since)
  const title = t('Comparing your photos…')
  return (
    <ProgressState
      icon={<PeopleIcon />}
      title={title}
      bar={<div role="progressbar" aria-label={title} className="progress-unknown my-1" />}
      facts={<span>{count(seconds, '{n} second elapsed', '{n} seconds elapsed')}</span>}
    />
  )
}

function Matches({ thingId }: { thingId: string }) {
  const title = t('Where else?')
  const { compact } = useCompactLayout()
  const noConnection = useNoConnection()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [everything, setEverything] = useState(false)
  const [chosen, setSelected] = useState<Set<string>>(() => new Set())
  const [large, setLarge] = useState<ThingMatch | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  const query = useQuery({
    queryKey: matchesKey(thingId, everything),
    queryFn: () => fetchMatches(thingId, everything),
    refetchOnWindowFocus: false,
  })
  const matches = query.data?.matches ?? []
  // A wider comparison can have different candidates. Never answer for invisible photos.
  const available = new Set(matches.map((match) => match.thing_id))
  const selected = new Set([...chosen].filter((id) => available.has(id)))
  const subject = query.data?.subject
  const name = subject?.name
  const answer = useMutation({
    mutationFn: (same: boolean) =>
      answerMatches(thingId, { [same ? 'same' : 'different']: [...selected] }),
    onSuccess: async (_, same) => {
      const count = countLabel(selected.size)
      setSelected(new Set())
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
    setSelected((previous) => {
      const next = new Set(previous)
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
      return next
    })
  const actions: SelectedAction[] = [
    {
      key: 'different',
      label: t('Not {value}', { value: name ?? t('the same') }),
      shortLabel: t('Not {value}', { value: t('the same') }),
      icon: <CloseIcon className="h-5 w-5" />,
      onSelect: () => answer.mutate(false),
    },
    {
      key: 'same',
      label: name ? t('This is {name}', { name }) : t('The same'),
      shortLabel: t('The same'),
      icon: <CheckIcon className="h-5 w-5" />,
      onSelect: () => answer.mutate(true),
      main: true,
    },
  ]
  const picked = {
    count: selected.size,
    actions,
    disabled: answer.isPending,
    onClear: () => setSelected(new Set()),
  }

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={title} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-5">
          <SelectedAtTop {...picked}>
            <PageTitle className="mb-2">{title}</PageTitle>
            <div className="flex items-center gap-3">
              <img
                src={thingPicture(thingId)}
                alt={t('What you are looking for')}
                className="h-20 w-20 shrink-0 rounded-card border border-border object-cover"
              />
              <div className="min-w-0 flex-1">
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
          </SelectedAtTop>
          {query.error ? (
            <LoadFailed onRetry={() => query.refetch()}>
              {t('Could not compare the photos. {message}', { message: query.error.message })}
            </LoadFailed>
          ) : null}
          {query.error && !matches.length ? null : query.isPending && noConnection ? (
            <NoConnection />
          ) : query.isPending ? (
            <ComparingPhotos />
          ) : (
            <>
              {sections.length ? (
                <p className="text-footnote text-text-muted">
                  {t(
                    'These are suggestions. Select photos and say whether it is the same. Every answer makes the next ones better.'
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
                const all = ids.every((id) => selected.has(id))
                return (
                  <Section
                    page
                    key={section.title}
                    title={section.title}
                    hint={countLabel(ids.length)}
                    side={
                      <button
                        type="button"
                        disabled={answer.isPending}
                        onClick={() => toggle(ids, !all)}
                        className="btn btn--plain btn--compact"
                      >
                        {all ? t('Select none') : t('Select all')}
                      </button>
                    }
                  >
                    <ul className={PHOTO_TILES}>
                      {section.matches.map((match) => (
                        <PhotoTile
                          key={match.thing_id}
                          photo={match}
                          selected={selected.has(match.thing_id)}
                          disabled={answer.isPending}
                          onToggle={(on) => toggle([match.thing_id], on)}
                          onOpen={() => setLarge(match)}
                        />
                      ))}
                    </ul>
                  </Section>
                )
              })}
              <button
                type="button"
                disabled={answer.isPending}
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
      <SelectedAtBottom {...picked} />
      {compact && !selected.size ? <BottomNav /> : null}
      {large ? <LargePhoto asset={large.asset} onClose={() => setLarge(null)} /> : null}
      {notice ? <NoticeBar notice={notice} onClose={closeNotice} /> : null}
    </div>
  )
}
