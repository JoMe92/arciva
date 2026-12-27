import { useCallback, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import NoticeBar from '../components/NoticeBar'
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
import CollageIcon from '../shared/icons/CollageIcon'
import { PlusIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'
import { countPages, countPhotos } from '../shared/countPhotos'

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
            <div className="p-6 text-center text-sm">
              <p role="alert">
                {t('Could not load the drafts. {message}', { message: query.error.message })}
              </p>
              <button type="button" onClick={() => query.refetch()} className="btn btn--plain">
                {t('Try again')}
              </button>
            </div>
          ) : !query.data ? (
            <p role="status" className="p-6 text-center text-sm">
              {t('Loading the drafts…')}
            </p>
          ) : !query.data.length ? (
            <div className="m-auto">
              <EmptyState
                icon={<CollageIcon />}
                title={t('No collages, books or films')}
                action={{
                  label: t('New collage, book or film'),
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
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {query.data.map((creation) => (
                <li
                  key={creation.id}
                  className="flex min-w-0 flex-col rounded-card border border-border bg-surface"
                >
                  <Link
                    to={`/creations/${creation.id}`}
                    className="flex flex-1 flex-col rounded-card hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span
                      className="flex aspect-square items-center justify-center p-4"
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
                    <span className="block px-3">
                      <span className="block truncate text-body font-semibold">
                        {creation.title}
                      </span>
                      <span className="field-hint block">{describe(creation)}</span>
                      {creation.project_title ? (
                        <span className="field-hint block truncate">
                          {t('Project: {title}', { title: creation.project_title })}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => remove.mutate(creation)}
                    aria-label={t('Delete {title}', { title: creation.title })}
                    className="btn btn--danger-plain btn--compact m-1 self-start"
                  >
                    {t('Delete')}
                  </button>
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
