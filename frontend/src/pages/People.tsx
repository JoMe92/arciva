import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import PageTitle from '../components/PageTitle'
import EmptyState from '../components/EmptyState'
import SettingsDialog from '../components/modals/SettingsDialog'
import ModalShell from '../components/modals/ModalShell'
import { countLabel } from '../features/hub/utils'
import { refreshThings, SUBJECTS_KEY } from '../features/things/keys'
import NameForm from '../features/things/NameForm'
import { useRecognition } from '../features/things/useRecognition'
import {
  changeSubject,
  fetchSubjects,
  forgetSubject,
  thingPicture,
  type Subject,
} from '../shared/api/things'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import PeopleIcon from '../shared/icons/PeopleIcon'
import { t } from '../shared/i18n'

const titleOf = ({ name, kind }: Subject) =>
  name ?? (kind === 'person' ? t('Who is this?') : t('Without a name'))

/** Everybody and everything that is in several photos, to name, hide and look for. */
export default function People() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const recognition = useRecognition(true).data
  const query = useQuery({ queryKey: SUBJECTS_KEY, queryFn: fetchSubjects })
  const [open, setOpen] = useState<Subject | null>(null)
  const [hiddenToo, setHiddenToo] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const all = query.data ?? []
  const visible = all.filter((subject) => hiddenToo || !subject.hidden)
  const sections = [
    { title: t('People'), subjects: visible.filter((s) => s.kind === 'person' && s.name) },
    { title: t('Who is this?'), subjects: visible.filter((s) => s.kind === 'person' && !s.name) },
    { title: t('Animals and things'), subjects: visible.filter((s) => s.kind !== 'person') },
  ].filter(({ subjects }) => subjects.length)
  const off = recognition && !recognition.things && !recognition.people

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('People and things')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-6">
          <PageTitle>{t('People and things')}</PageTitle>
          {query.error ? (
            <div role="alert" className="m-auto flex flex-col items-center gap-3 text-body">
              {t('Could not load people and things. {message}', { message: query.error.message })}
              <button
                type="button"
                onClick={() => void query.refetch()}
                className="btn btn--secondary"
              >
                {t('Try again')}
              </button>
            </div>
          ) : query.isLoading ? (
            <p role="status" className="m-auto text-body text-text-muted">
              {t('Loading…')}
            </p>
          ) : sections.length ? (
            sections.map(({ title, subjects }) => (
              <section key={title} aria-label={title} className="space-y-3">
                <h2 className="text-title2">{title}</h2>
                <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                  {subjects.map((subject) => (
                    <li key={subject.id}>
                      <button
                        type="button"
                        onClick={() => setOpen(subject)}
                        aria-label={`${titleOf(subject)}, ${countLabel(subject.asset_count)}`}
                        className={`group flex w-full flex-col items-center gap-1 rounded-item p-1 hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${subject.hidden ? 'opacity-60' : ''}`}
                      >
                        <Cover subject={subject} className="aspect-square w-full max-w-28" />
                        <span className="w-full truncate text-center text-body font-semibold">
                          {titleOf(subject)}
                        </span>
                        <span className="text-caption text-text-muted">
                          {countLabel(subject.asset_count)}
                          {subject.hidden ? t(', hidden') : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <div className="m-auto">
              <EmptyState
                icon={<PeopleIcon />}
                title={off ? t('Find people and things') : t('Nobody and nothing yet')}
                action={
                  off
                    ? { label: t('Open the settings'), onSelect: () => setSettingsOpen(true) }
                    : { label: t('To the library'), onSelect: () => navigate('/library') }
                }
              >
                {off
                  ? t(
                      'Arciva can find out what is in your photos, and in which others it is. This happens on your server only.'
                    )
                  : t(
                      'Open a photo, choose Info, and give somebody or something a name. People who are in several photos appear here by themselves.'
                    )}
              </EmptyState>
            </div>
          )}
          {all.some((subject) => subject.hidden) ? (
            <button
              type="button"
              aria-pressed={hiddenToo}
              onClick={() => setHiddenToo(!hiddenToo)}
              className="chip self-start"
            >
              {t('Show hidden')}
            </button>
          ) : null}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
      {open ? <SubjectDialog subject={open} onClose={() => setOpen(null)} /> : null}
      {settingsOpen ? <SettingsDialog section="ai" onClose={() => setSettingsOpen(false)} /> : null}
    </div>
  )
}

function Cover({ subject, className }: { subject: Subject; className: string }) {
  const shape = subject.kind === 'person' ? 'rounded-full' : 'rounded-card'
  return subject.cover_thing_id ? (
    <img
      src={thingPicture(subject.cover_thing_id)}
      alt=""
      loading="lazy"
      className={`${className} ${shape} border border-border object-cover`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${className} ${shape} flex items-center justify-center bg-surface-muted text-text-muted`}
    >
      <PeopleIcon className="h-8 w-8" />
    </span>
  )
}

function SubjectDialog({ subject, onClose }: { subject: Subject; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [forgetting, setForgetting] = useState(false)
  const act = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: () => {
      onClose()
      return refreshThings(queryClient)
    },
  })
  return (
    <ModalShell
      title={titleOf(subject)}
      subtitle={countLabel(subject.asset_count)}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <Cover subject={subject} className="h-32 w-32 shrink-0 self-center sm:self-start" />
        <div className="min-w-0 flex-1 space-y-4">
          <NameForm
            kind={subject.kind}
            name={subject.name}
            busy={act.isPending}
            onSave={(name) => act.mutate(() => changeSubject(subject.id, { name }))}
          />
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Link to="/library" state={{ subjects: [subject.id] }} className="btn btn--secondary">
              {t('Show in the library')}
            </Link>
            {subject.cover_thing_id ? (
              <Link to={`/where-else/${subject.cover_thing_id}`} className="btn btn--secondary">
                {t('Where else?')}
              </Link>
            ) : null}
            <button
              type="button"
              className="btn btn--plain"
              disabled={act.isPending}
              onClick={() =>
                act.mutate(() => changeSubject(subject.id, { hidden: !subject.hidden }))
              }
            >
              {subject.hidden ? t('Do not hide') : t('Hide')}
            </button>
            {forgetting ? null : (
              <button
                type="button"
                className="btn btn--danger-plain"
                onClick={() => setForgetting(true)}
              >
                {t('Forget…')}
              </button>
            )}
          </div>
          {forgetting ? (
            <div role="alert" className="message message--warning space-y-2">
              <p>
                {t(
                  'The name and what belongs together will be deleted. The photos stay. This cannot be undone.'
                )}
              </p>
              <button
                type="button"
                className="btn btn--danger btn--compact"
                disabled={act.isPending}
                onClick={() => act.mutate(() => forgetSubject(subject.id))}
              >
                {t('Forget {value}', { value: subject.name ?? t('this group') })}
              </button>
            </div>
          ) : null}
          {act.error ? (
            <p role="alert" className="field-error">
              {act.error.message}
            </p>
          ) : null}
        </div>
      </div>
    </ModalShell>
  )
}
