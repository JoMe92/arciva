import { useCallback, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import NoticeBar from '../components/NoticeBar'
import { MoreIcon, OverflowMenu } from '../components/OverflowMenu'
import PageTitle from '../components/PageTitle'
import { useNarrowPage } from '../features/agent/agentSize'
import { sizeLabel } from '../features/creations/document'
import NewCreationDialog from '../features/creations/NewCreationDialog'
import { KINDS } from '../features/creations/ProjectDrafts'
import PageView from '../features/creations/PageView'
import {
  fetchCreations,
  restoreCreation,
  trashCreation,
  type CreationSummary,
} from '../shared/api/creations'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import TrashIcon from '../shared/icons/TrashIcon'
import CollageIcon from '../shared/icons/CollageIcon'
import { PlusIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'
import { countPages, countPhotos } from '../shared/countPhotos'
import LoadFailed from '../components/LoadFailed'

function describe({ kind, size, page_count, photo_count }: CreationSummary): string {
  return [
    KINDS[kind],
    sizeLabel(size),
    page_count > 1 ? countPages(page_count) : null,
    countPhotos(photo_count),
  ]
    .filter(Boolean)
    .join(' · ')
}

type Notice = { message: string; failed?: boolean; undo?: () => void }

/** All collages, books and films of the user. */
export default function Creations() {
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  const query = useQuery({ queryKey: ['creations'], queryFn: () => fetchCreations() })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['creations'] })
  const restore = useMutation({
    mutationFn: restoreCreation,
    onError: (error) =>
      setNotice({
        message: t('Could not restore the draft. {message}', { message: error.message }),
        failed: true,
      }),
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: ({ id }: CreationSummary) => trashCreation(id),
    onSuccess: (_, { id, title }) =>
      setNotice({
        message: t('“{name}” deleted.', { name: title }),
        undo: () => restore.mutate(id),
      }),
    onError: (error) =>
      setNotice({
        message: t('Could not delete the draft. {message}', { message: error.message }),
        failed: true,
      }),
    onSettled: refresh,
  })

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Collages, books and films')}>
        {query.data?.length ? (
          <button
            type="button"
            onClick={() => setCreating(true)}
            aria-label={t('New collage, book or film')}
            title={t('New collage, book or film')}
            className={compact || narrow ? 'icon-button' : 'btn btn--primary btn--compact'}
          >
            <PlusIcon className={compact || narrow ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
            {compact || narrow ? null : t('New')}
          </button>
        ) : null}
      </AppHeader>
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-3">
          <PageTitle>{t('Collages, books and films')}</PageTitle>
          {query.error ? (
            <LoadFailed onRetry={() => query.refetch()}>
              {t('Could not load the drafts. {message}', { message: query.error.message })}
            </LoadFailed>
          ) : !query.data ? (
            <Loading>{t('Loading the drafts…')}</Loading>
          ) : !query.data.length ? (
            <div className="m-auto">
              <EmptyState
                icon={<CollageIcon />}
                title={t('No collages, books or films')}
                action={{
                  label: t('New collage, book or film…'),
                  onSelect: () => setCreating(true),
                }}
                secondAction={{ label: t('To the projects'), onSelect: () => navigate('/') }}
              >
                {t(
                  'Pages with several photos and text, photo books for printing, and films. Start one in a project with its photos, or here with an empty page.'
                )}
              </EmptyState>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 large-letters:grid-cols-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] lg:gap-5">
              {query.data.map((creation) => (
                <li
                  key={creation.id}
                  className="relative flex min-w-0 flex-col rounded-card border border-border bg-surface"
                >
                  <Link
                    to={`/creations/${creation.id}`}
                    className="flex flex-1 flex-col rounded-card hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span
                      className="flex aspect-square items-center justify-center p-4 large-letters:aspect-[3/2] large-letters:p-2"
                      style={{ containerType: 'size' }}
                    >
                      <span
                        className="block shadow-md"
                        style={{
                          width: `min(100cqw, 100cqh * ${creation.size.width / creation.size.height})`,
                        }}
                      >
                        <PageView
                          size={creation.size}
                          page={creation.first_page}
                          pictures={creation.thumbs}
                        />
                      </span>
                    </span>
                    <span className="block py-2.5 pl-3">
                      <span className="line-clamp-2 wrap-anywhere pr-3 text-body font-semibold">
                        {creation.title}
                      </span>
                      <span className="block min-h-[44px] wrap-anywhere pr-[44px]">
                        <span className="field-hint block">{describe(creation)}</span>
                        {creation.project_title ? (
                          <span className="field-hint line-clamp-2">
                            {t('Project: {title}', { title: creation.project_title })}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </Link>
                  <div className="absolute bottom-1.5 right-0">
                    <OverflowMenu
                      label={t('Actions for {title}', { title: creation.title })}
                      items={[
                        {
                          key: 'open',
                          label: t('Open'),
                          onSelect: () => navigate(`/creations/${creation.id}`),
                        },
                        {
                          key: 'delete',
                          separated: true,
                          // Without "…": it can be undone, so there is no question.
                          label: t('Delete'),
                          icon: <TrashIcon className="h-5 w-5" />,
                          onSelect: () => remove.mutate(creation),
                        },
                      ]}
                      // Without a border: it would touch the one of the tile.
                      trigger={{
                        className: 'icon-button icon-button--plain size-[44px]',
                        content: <MoreIcon className="size-5 max-h-[24px] max-w-[24px]" aria-hidden="true" />,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
      {creating ? (
        <NewCreationDialog
          photos={[]}
          projectId={null}
          title=""
          onClose={() => setCreating(false)}
        />
      ) : null}
      {notice ? <NoticeBar notice={notice} onUndo={notice.undo} onClose={closeNotice} /> : null}
    </div>
  )
}
