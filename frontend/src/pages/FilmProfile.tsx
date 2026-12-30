import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import Loading from '../components/Loading'
import PageTitle from '../components/PageTitle'
import { ChartPairs, isComplete } from '../features/color/ChartPairs'
import { Extra } from '../features/color/Extra'
import { cssColor, PROFILES_KEY, qualityOf, TABLES_KEY } from '../features/color/colorValues'
import {
  changeColorProfile,
  fetchColorProfiles,
  fitFilm,
  lookupTableOfFilm,
  type ChartPair,
  type ColorProfile,
  type FilmDocument,
  type FilmFit,
} from '../shared/api/colorProfiles'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { rich, t } from '../shared/i18n'
import { fixed } from '../shared/language'
import LoadFailed from '../components/LoadFailed'

const cardClasses = 'rounded-card border border-border bg-surface p-4'

function Result({ fit }: { fit: FilmFit }) {
  const quality = qualityOf(fit.average)
  return (
    <div className="space-y-3">
      <p className={`message ${quality.good ? 'message--success' : 'message--warning'}`}>
        {quality.good
          ? fit.color
            ? t('{text} On average {average}, and {before} with the standard profile.', {
                text: quality.text,
                average: fixed(fit.average, 1),
                before: fixed(fit.before, 1),
              })
            : t(
                '{text} On average {average}, and {before} with the standard profile. The film is black and white.',
                {
                  text: quality.text,
                  average: fixed(fit.average, 1),
                  before: fixed(fit.before, 1),
                }
              )
          : fit.color
            ? t(
                'The profile only comes near the film. Check that all photos show the same light, and that no edits are part of the scans. On average {average}, and {before} with the standard profile.',
                { average: fixed(fit.average, 1), before: fixed(fit.before, 1) }
              )
            : t(
                'The profile only comes near the film. Check that all photos show the same light, and that no edits are part of the scans. On average {average}, and {before} with the standard profile. The film is black and white.',
                { average: fixed(fit.average, 1), before: fixed(fit.before, 1) }
              )}
      </p>
      <div className="flex flex-wrap gap-3">
        {fit.wanted.map((patches, chart) => (
          <ul
            key={chart}
            aria-label={t('Exposure {value}: the film above, the profile below', {
              value: chart + 1,
            })}
            className="grid w-full max-w-60 grid-cols-6 gap-1 rounded-tile bg-photo-backdrop p-1.5"
          >
            {patches.map((wanted, patch) => (
              <li
                key={patch}
                aria-hidden="true"
                className="aspect-square overflow-hidden rounded-sm"
              >
                <span className="block h-1/2" style={{ background: cssColor(wanted) }} />
                <span
                  className="block h-1/2"
                  style={{ background: cssColor(fit.shown[chart][patch]) }}
                />
              </li>
            ))}
          </ul>
        ))}
      </div>
      <p className="field-hint">
        {t('Top half: the film. Bottom half: the photo with this profile.')}
      </p>
      {fit.wanted.length < 3 ? (
        <p className="field-hint">
          {t(
            'One exposure shows only a part of the film. With five, from three stops under to two stops over, shadows and highlights fit as well.'
          )}
        </p>
      ) : null}
    </div>
  )
}

/** Makes the profile of a film, step by step. Everything is saved at once. */
export default function FilmProfile() {
  const { id } = useParams()
  const { compact } = useCompactLayout()
  const { data, error, refetch } = useQuery({ queryKey: PROFILES_KEY, queryFn: fetchColorProfiles })
  const profile = data?.find((entry) => entry.id === id && entry.kind === 'film')
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={profile?.name ?? t('Film profile')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page page--reading flex min-h-full flex-col gap-4">
          <Link to="/color-profiles" className="btn btn--plain -ml-3 self-start">
            {t('‹ Color profiles')}
          </Link>
          {profile?.film ? (
            <Editor key={profile.id} profile={profile} film={profile.film} />
          ) : error ? (
            <LoadFailed onRetry={refetch}>
              {t('Could not load the profile. {message}', { message: error.message })}
            </LoadFailed>
          ) : data ? (
            <p role="status" className="p-6 text-center text-body">
              {t('This profile does not exist.')}
            </p>
          ) : (
            <Loading>{t('Loading the profile…')}</Loading>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}

function Editor({ profile, film }: { profile: ColorProfile; film: FilmDocument }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { charts, source } = film
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  // What the user sees counts at once. The server gets one version after the other.
  const latest = useRef(film)
  const queue = useRef(Promise.resolve())
  const save = (change: Partial<FilmDocument>) => {
    const next = { ...latest.current, ...change }
    latest.current = next
    setSaving(true)
    queryClient.setQueryData<ColorProfile[]>(PROFILES_KEY, (all) =>
      all?.map((entry) => (entry.id === profile.id ? { ...entry, film: next } : entry))
    )
    queue.current = queue.current.then(async () => {
      // A newer version is already waiting.
      if (latest.current !== next) return
      try {
        await changeColorProfile(profile.id, { film: next })
        setSaveError(null)
      } catch (reason) {
        setSaveError(reason instanceof Error ? reason.message : t('The server does not answer.'))
      } finally {
        if (latest.current === next) setSaving(false)
      }
    })
  }

  const complete = charts.filter(isComplete)
  const fit = useQuery({
    queryKey: ['film-fit', profile.id, complete, source],
    queryFn: () => fitFilm(complete, source),
    enabled: complete.length > 0,
    staleTime: Infinity,
    retry: false,
  })
  // The result belongs to the profile as soon as there is one.
  const saveRef = useRef(save)
  useEffect(() => {
    saveRef.current = save
  })
  const { data } = fit
  const hasLook = Boolean(film.look)
  useEffect(() => {
    if (!data || hasLook) return
    const { look, exposure, color, average, worst, before } = data
    saveRef.current({ look, exposure, color, average, worst, before })
  }, [data, hasLook])

  const changeCharts = (next: ChartPair[]) => save({ charts: next, look: null })

  const table = useMutation({
    mutationFn: async () => {
      // The table is made of what the server has.
      await queue.current
      return lookupTableOfFilm(profile.id, profile.name)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: TABLES_KEY })
      navigate('/color-profiles', { state: { added: profile.name } })
    },
  })

  return (
    <>
      <PageTitle
        hint={[film.film, film.light].filter(Boolean).join(' · ') || t('Profile of a film')}
      >
        {profile.name}
      </PageTitle>
      <section className={cardClasses} aria-labelledby="film-photos">
        <h2 id="film-photos" className="text-headline">
          {t('1. Photos of the chart')}
        </h2>
        <p className="mb-3 mt-1 text-body text-text-muted">
          {source === 'raw'
            ? t(
                'Take the same ColorChecker in the same light with your digital camera (RAW) and on film. Import both, and choose them here.'
              )
            : t(
                'Choose two finished pictures of the same ColorChecker: how it is, and how it should become.'
              )}
        </p>
        <div className="mb-4">
          <Extra title={t('Tips for a good profile')}>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                {t('Even light, no reflections. The chart fills about a quarter of the picture.')}
              </li>
              <li>
                {t(
                  'Five exposures on film: −3, −1.5, 0, +1 and +2 stops. The RAW photo with a usual exposure can be the same for all of them.'
                )}
              </li>
              <li>
                {t('Scan all pictures with the same settings, without automatic corrections.')}
              </li>
              <li>
                {t(
                  'Develop a scan of a negative first: in a project, under Edit, Develop, Film development. Other edits of the photos are not used.'
                )}
              </li>
            </ul>
          </Extra>
        </div>
        <ChartPairs
          pairs={charts}
          source={source}
          // Compared with the one in the middle, which usually was exposed as measured.
          exposures={data?.exposures.map((stops) => stops - data.exposure) ?? []}
          onChange={changeCharts}
        />
        {saving ? (
          <p role="status" className="field-hint">
            {t('Saving…')}
          </p>
        ) : saveError ? (
          <div role="alert" className="message message--danger mt-4">
            <p>{t('Could not save the profile. {saveError}', { saveError })}</p>
            <button type="button" onClick={() => save({})} className="btn btn--secondary mt-2">
              {t('Try again')}
            </button>
          </div>
        ) : null}
      </section>
      <section className={cardClasses} aria-labelledby="film-result" aria-busy={fit.isFetching}>
        <h2 id="film-result" className="mb-3 text-headline">
          {t('2. Result')}
        </h2>
        {!complete.length ? (
          <p className="text-body text-text-muted">
            {t('The profile is calculated as soon as one exposure has both photos.')}
          </p>
        ) : fit.isError ? (
          <LoadFailed onRetry={fit.refetch}>{fit.error.message}</LoadFailed>
        ) : data ? (
          <Result fit={data} />
        ) : (
          <p role="status" className="text-body">
            {t('Calculating the profile…')}
          </p>
        )}
      </section>
      {hasLook ? (
        <section className={cardClasses} aria-labelledby="film-use">
          <h2 id="film-use" className="text-headline">
            {t('3. Use it')}
          </h2>
          <ul className="my-3 list-disc space-y-1 pl-5 text-body">
            {source === 'raw' ? (
              <li>
                {rich(
                  '<0>RAW photos:</0> open one in a project and choose “{name}” in Edit, Develop, Camera profile.',
                  [<strong />],
                  { name: profile.name }
                )}
              </li>
            ) : null}
            <li>
              {rich(
                '<0>All photos:</0> make a lookup table, and choose it in Edit, Looks, Lookup Table.',
                [<strong />]
              )}
            </li>
          </ul>
          <button
            type="button"
            disabled={table.isPending || saving || saveError !== null}
            onClick={() => table.mutate()}
            className="btn btn--primary"
          >
            {table.isPending ? t('Making the table…') : t('Make a lookup table')}
          </button>
          {table.isError ? (
            <p role="alert" className="field-error">
              {table.error.message}
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  )
}
