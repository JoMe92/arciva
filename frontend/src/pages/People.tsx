import Section from '../components/Section'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import PageTitle from '../components/PageTitle'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import SettingsDialog from '../components/modals/SettingsDialog'
import { countLabel } from '../features/hub/utils'
import Cover from '../features/things/Cover'
import { SUBJECTS_KEY } from '../features/things/keys'
import SamePerson from '../features/things/SamePerson'
import { useRecognition } from '../features/things/useRecognition'
import { fetchSubjects, type Subject } from '../shared/api/things'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import PeopleIcon from '../shared/icons/PeopleIcon'
import { t } from '../shared/i18n'
import LoadFailed from '../components/LoadFailed'

const titleOf = ({ name, kind }: Subject) =>
  name ?? (kind === 'person' ? t('Who is this?') : t('Without a name'))

/** Everybody and everything that is in several photos, to name, hide and look for. */
export default function People() {
  const { compact } = useCompactLayout()
  const navigate = useNavigate()
  const recognition = useRecognition(true).data
  const query = useQuery({ queryKey: SUBJECTS_KEY, queryFn: fetchSubjects })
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
          {recognition?.people ? <SamePerson /> : null}
          {query.error ? (
            <LoadFailed onRetry={() => query.refetch()}>
              {t('Could not load people and things. {message}', { message: query.error.message })}
            </LoadFailed>
          ) : query.isPending ? (
            <Loading>{t('Loading people and things…')}</Loading>
          ) : sections.length ? (
            sections.map(({ title, subjects }) => (
              <Section page key={title} title={title}>
                <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                  {subjects.map((subject) => (
                    <li key={subject.id}>
                      <Link
                        to={`/people/${subject.id}`}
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
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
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
          <div className="flex flex-wrap items-center gap-2">
            {recognition?.people ? (
              <Link to="/people/unknown" className="btn btn--secondary">
                {t('Unknown faces')}
              </Link>
            ) : null}
            {all.some((subject) => subject.hidden) ? (
              <button
                type="button"
                aria-pressed={hiddenToo}
                onClick={() => setHiddenToo(!hiddenToo)}
                className="chip"
              >
                {t('Show hidden')}
              </button>
            ) : null}
          </div>
        </div>
      </main>
      {compact ? <BottomNav /> : null}
      {settingsOpen ? <SettingsDialog section="ai" onClose={() => setSettingsOpen(false)} /> : null}
    </div>
  )
}
