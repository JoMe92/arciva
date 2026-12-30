import { useCallback, useState } from 'react'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import DeleteQuestion from '../components/DeleteQuestion'
import EmptyState from '../components/EmptyState'
import LoadFailed from '../components/LoadFailed'
import Loading from '../components/Loading'
import ModalShell from '../components/modals/ModalShell'
import NoticeBar, { type Notice } from '../components/NoticeBar'
import Section from '../components/Section'
import { SelectedAtBottom, SelectedAtTop, type SelectedAction } from '../components/SelectedPhotos'
import { countLabel } from '../features/hub/utils'
import Cover from '../features/things/Cover'
import { refreshThings, subjectPhotosKey } from '../features/things/keys'
import NameForm from '../features/things/NameForm'
import PhotoTile, { LargePhoto, PHOTO_TILES } from '../features/things/PhotoTile'
import { CheckIcon, CloseIcon } from '../features/workspace/components/icons'
import {
  answerPhotos,
  changeSubject,
  fetchSubjectPhotos,
  fetchUnknownFaces,
  forgetSubject,
  nameThings,
  type ThingPhoto,
  type ThingPhotos,
} from '../shared/api/things'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import PeopleIcon from '../shared/icons/PeopleIcon'
import { t } from '../shared/i18n'

const UNKNOWN = 'unknown'

/**
 * All photos of a person, animal or thing, to correct what is wrong. As "unknown", the
 * faces that belong to nobody.
 */
export default function Person() {
  const { subjectId = UNKNOWN } = useParams()
  // Somebody else starts without anything selected.
  return <Photos key={subjectId} id={subjectId} />
}

function Photos({ id }: { id: string }) {
  const { compact } = useCompactLayout()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const unknown = id === UNKNOWN
  const [chosen, setSelected] = useState<Set<string>>(() => new Set())
  const [large, setLarge] = useState<ThingPhoto | null>(null)
  const [naming, setNaming] = useState<'all' | 'selected' | null>(null)
  const [forgetting, setForgetting] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  const query = useInfiniteQuery({
    queryKey: subjectPhotosKey(id),
    queryFn: ({ pageParam }) =>
      unknown ? fetchUnknownFaces(pageParam) : fetchSubjectPhotos(id, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last: ThingPhotos) => last.next_cursor,
    refetchOnWindowFocus: false,
  })
  const about = query.data?.pages[0]
  // The order can change between two pages.
  const photos = [
    ...new Map(
      query.data?.pages.flatMap((page) => page.photos).map((photo) => [photo.thing_id, photo])
    ).values(),
  ]
  const available = new Set(photos.map((photo) => photo.thing_id))
  const selected = new Set([...chosen].filter((id) => available.has(id)))
  const name = about?.subject?.name ?? null
  const isPerson = !about || about.kind === 'person'
  const title = unknown
    ? t('Unknown faces')
    : (name ?? (isPerson ? t('Who is this?') : t('Without a name')))
  const act = useMutation({
    mutationFn: (action: () => Promise<string | null>) => action(),
    onSuccess: async (message) => {
      setSelected(new Set())
      setNaming(null)
      await refreshThings(queryClient)
      if (message) setNotice({ message })
    },
    onError: (error) =>
      setNotice({
        message: t('Could not save this. {message}', { message: error.message }),
        failed: true,
      }),
  })
  const count = countLabel(selected.size)
  const refuse = async () => {
    const { others } = await answerPhotos(id, { different: [...selected] })
    return others
      ? t('{count} taken out, and {others} with similar faces.', {
          count,
          others: countLabel(others),
        })
      : t('{count} taken out.', { count })
  }
  const confirm = async () => {
    await answerPhotos(id, { same: [...selected] })
    return t('{count} confirmed.', { count })
  }
  const save = async (text: string) => {
    if (naming === 'selected') {
      await nameThings([...selected], text)
      return t('{count} now belong to {name}.', { count, name: text })
    }
    const now = await changeSubject(id, { name: text })
    // Another one had this name, and both are one now.
    if (now.id !== id) navigate(`/people/${now.id}`, { replace: true })
    return null
  }
  const toggle = (ids: string[], on: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous)
      ids.forEach((one) => (on ? next.add(one) : next.delete(one)))
      return next
    })
  const somebody: SelectedAction = {
    key: 'name',
    label: unknown ? t('Say who this is…') : t('This is somebody else…'),
    shortLabel: unknown ? t('Name') : t('Somebody else'),
    icon: <PeopleIcon className="h-5 w-5" />,
    onSelect: () => setNaming('selected'),
    main: unknown,
  }
  const actions: SelectedAction[] = unknown
    ? [somebody]
    : [
        {
          key: 'different',
          label: name
            ? t('Not {value}', { value: name })
            : isPerson
              ? t('Not this person')
              : t('Not {value}', { value: t('the same') }),
          shortLabel: t('Does not belong'),
          icon: <CloseIcon className="h-5 w-5" />,
          onSelect: () => act.mutate(refuse),
        },
        somebody,
        {
          key: 'same',
          label: name ? t('This is {name}', { name }) : t('Belongs here'),
          shortLabel: t('Belongs here'),
          icon: <CheckIcon className="h-5 w-5" />,
          onSelect: () => act.mutate(confirm),
          main: true,
        },
      ]
  const picked = {
    count: selected.size,
    actions,
    disabled: act.isPending,
    onClear: () => setSelected(new Set()),
  }
  const sections = unknown
    ? [{ title: t('Newest first'), hint: undefined, photos }]
    : [
        {
          title: t('Please check'),
          hint: t('Arciva thinks so. The least certain come first.'),
          photos: photos.filter(({ confirmed }) => !confirmed),
        },
        {
          title: t('Confirmed'),
          hint: undefined,
          photos: photos.filter(({ confirmed }) => confirmed),
        },
      ].filter((section) => section.photos.length)
  // The most certain one that is known so far.
  const cover = photos.find(({ confirmed }) => confirmed) ?? photos.at(-1)

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={title} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-5">
          <SelectedAtTop {...picked}>
            <div className="flex items-center gap-3">
              {unknown ? null : (
                <Cover
                  subject={{
                    kind: about?.kind ?? 'person',
                    cover_thing_id: cover?.thing_id ?? null,
                  }}
                  className="h-20 w-20 shrink-0"
                />
              )}
              <div className="min-w-0 flex-1">
                {compact ? null : <h1 className="truncate text-title">{title}</h1>}
                {about ? (
                  <p className="text-body text-text-muted">
                    {unknown || !about.confirmed
                      ? countLabel(about.total)
                      : t('{count}, {confirmed} of them confirmed', {
                          count: countLabel(about.total),
                          confirmed: about.confirmed,
                        })}
                  </p>
                ) : null}
              </div>
            </div>
          </SelectedAtTop>
          {query.error && !query.isFetchNextPageError ? (
            <LoadFailed onRetry={() => query.refetch()}>
              {t('Could not load the photos. {message}', { message: query.error.message })}
            </LoadFailed>
          ) : null}
          {!about && query.error ? null : !about ? (
            <Loading>{t('Loading photos…')}</Loading>
          ) : (
            <>
              {unknown ? (
                <p className="text-footnote text-text-muted">
                  {t(
                    'Clear faces that belong to nobody yet. Select those of one person and give a name.'
                  )}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={name ? 'btn btn--secondary' : 'btn btn--primary'}
                    disabled={act.isPending}
                    onClick={() => setNaming('all')}
                  >
                    {name ? t('Rename…') : t('Give a name…')}
                  </button>
                  <Link to="/library" state={{ subjects: [id] }} className="btn btn--secondary">
                    {t('Show in the library')}
                  </Link>
                  {cover ? (
                    <Link to={`/where-else/${cover.thing_id}`} className="btn btn--secondary">
                      {t('Where else?')}
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn--plain"
                    disabled={act.isPending}
                    onClick={() =>
                      act.mutate(async () => {
                        await changeSubject(id, { hidden: !about.hidden })
                        return null
                      })
                    }
                  >
                    {about.hidden ? t('Do not hide') : t('Hide')}
                  </button>
                  {forgetting ? null : (
                    <button
                      type="button"
                      className="btn btn--danger-plain"
                      disabled={act.isPending}
                      onClick={() => setForgetting(true)}
                    >
                      {t('Forget…')}
                    </button>
                  )}
                </div>
              )}
              {forgetting ? (
                <DeleteQuestion
                  deleteLabel={t('Forget {value}', { value: name ?? t('this group') })}
                  busy={act.isPending}
                  onDelete={() =>
                    act.mutate(async () => {
                      await forgetSubject(id)
                      navigate('/people', { replace: true })
                      return null
                    })
                  }
                  onKeep={() => setForgetting(false)}
                >
                  {t(
                    'The name and what belongs together will be deleted. The photos stay. This cannot be undone.'
                  )}
                </DeleteQuestion>
              ) : null}
              {photos.length ? null : (
                <div className="m-auto">
                  <EmptyState
                    icon={<PeopleIcon />}
                    title={unknown ? t('No unknown faces') : t('No photos')}
                    action={{ label: t('Back'), onSelect: () => navigate('/people') }}
                  >
                    {unknown
                      ? t('Every clear face that Arciva has found belongs to somebody.')
                      : t('Nobody is recognised in any photo under this name at the moment.')}
                  </EmptyState>
                </div>
              )}
              {photos.length
                ? sections.map((section) => {
                    const ids = section.photos.map((photo) => photo.thing_id)
                    const all = ids.every((one) => selected.has(one))
                    return (
                      <Section
                        page
                        key={section.title}
                        title={section.title}
                        hint={section.hint}
                        side={
                          <button
                            type="button"
                            disabled={act.isPending}
                            onClick={() => toggle(ids, !all)}
                            className="btn btn--plain btn--compact"
                          >
                            {all ? t('Select none') : t('Select all')}
                          </button>
                        }
                      >
                        <ul className={PHOTO_TILES}>
                          {section.photos.map((photo) => (
                            <PhotoTile
                              key={photo.thing_id}
                              photo={photo}
                              selected={selected.has(photo.thing_id)}
                              disabled={act.isPending}
                              onToggle={(on) => toggle([photo.thing_id], on)}
                              onOpen={() => setLarge(photo)}
                            />
                          ))}
                        </ul>
                      </Section>
                    )
                  })
                : null}
              {query.isFetchNextPageError ? (
                <LoadFailed onRetry={() => query.fetchNextPage()}>
                  {t('Could not load the photos. {message}', { message: query.error.message })}
                </LoadFailed>
              ) : query.isFetchingNextPage ? (
                <Loading>{t('Loading photos…')}</Loading>
              ) : query.hasNextPage ? (
                <button
                  type="button"
                  className="btn btn--secondary self-center"
                  onClick={() => query.fetchNextPage()}
                >
                  {t('Show more')}
                </button>
              ) : null}
            </>
          )}
        </div>
      </main>
      <SelectedAtBottom {...picked} />
      {compact && !selected.size ? <BottomNav /> : null}
      {large ? <LargePhoto asset={large.asset} onClose={() => setLarge(null)} /> : null}
      {naming ? (
        <ModalShell
          title={naming === 'selected' ? t('Who is in these photos?') : title}
          subtitle={naming === 'selected' ? count : undefined}
          onClose={() => setNaming(null)}
          done
        >
          <NameForm
            kind={about?.kind ?? 'person'}
            name={naming === 'selected' ? null : name}
            busy={act.isPending}
            onSave={(text) => act.mutate(() => save(text))}
          />
        </ModalShell>
      ) : null}
      {notice ? <NoticeBar notice={notice} onClose={closeNotice} /> : null}
    </div>
  )
}
