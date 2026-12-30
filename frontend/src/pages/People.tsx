import Section from '../components/Section'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import PageTitle from '../components/PageTitle'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import SettingsDialog from '../components/modals/SettingsDialog'
import { countLabel } from '../features/hub/utils'
import HiddenEntries from '../features/things/HiddenEntries'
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

const captionOf = ({ asset_count, hidden }: Subject) =>
  countLabel(asset_count) + (hidden ? t(', hidden') : '')

/** Everybody and everything that is in several photos, to name, hide and look for. */
export default function People() {
  const { compact } = useCompactLayout()
  const recognition = useRecognition(true).data
  const query = useQuery({ queryKey: SUBJECTS_KEY, queryFn: fetchSubjects })
  const [hiddenToo, setHiddenToo] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const all = query.data ?? []
  const hasHidden = all.some((subject) => subject.hidden)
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
            <LoadFailed onRetry={query.refetch} busy={query.isFetching}>
              {t('Could not load people and things. {message}', { message: query.error.message })}
            </LoadFailed>
          ) : null}
          {hasHidden ? (
            <HiddenEntries shown={hiddenToo} empty={!visible.length} onChange={setHiddenToo} />
          ) : null}
          {query.isPending ? (
            <Loading>{t('Loading people and things…')}</Loading>
          ) : all.length ? (
            sections.map(({ title, subjects }) => (
              <Section page key={title} title={title}>
                <ul className="grid grid-cols-3 gap-3 large-letters:grid-cols-1 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                  {subjects.map((subject) => (
                    <li key={subject.id} className="min-w-0">
                      <Link
                        to={`/people/${subject.id}`}
                        aria-label={`${titleOf(subject)}, ${captionOf(subject)}`}
                        className="group flex w-full flex-col items-center gap-1 rounded-item p-1 hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        <Cover
                          subject={subject}
                          className={`aspect-square w-full max-w-28 ${subject.hidden ? 'opacity-60' : ''}`}
                        />
                        <span className="line-clamp-2 w-full text-center text-body font-semibold wrap-anywhere">
                          {titleOf(subject)}
                        </span>
                        <span className="text-center text-caption text-text-muted wrap-anywhere">
                          {captionOf(subject)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            ))
          ) : query.error ? null : (
            <div className="m-auto">
              <EmptyState
                icon={<PeopleIcon />}
                title={off ? t('Find people and things') : t('Nobody and nothing yet')}
                action={
                  off
                    ? { label: t('Open the settings'), onSelect: () => setSettingsOpen(true) }
                    : undefined
                }
                extra={
                  off ? undefined : (
                    <Link to="/library" className="btn btn--primary">
                      {t('To the library')}
                    </Link>
                  )
                }
              >
                {off
                  ? t(
                      'Arciva can find other photos of the same people and things. This happens on your server or on computers its owner has connected as helpers.'
                    )
                  : t(
                      'Open a photo, choose Info, and give somebody or something a name. People who are in several photos appear here by themselves.'
                    )}
              </EmptyState>
            </div>
          )}
          {recognition?.people ? (
            <Link to="/people/unknown" className="btn btn--secondary self-start">
              {t('Unknown faces')}
            </Link>
          ) : null}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
      {settingsOpen ? <SettingsDialog section="ai" onClose={() => setSettingsOpen(false)} /> : null}
    </div>
  )
}
